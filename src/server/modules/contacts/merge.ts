import "server-only";
import type { Command } from "@/lib/validation/people";
import { conflict } from "@/server/errors";
import { person, type Ctx, type Tx } from "./access";
import { record } from "./identity";

export async function merge(tx: Tx, ctx: Ctx, input: Extract<Command, { op: "merge" }>) {
  const a = await person(tx, ctx, input.id, "contacts.merge");
  const b = await person(tx, ctx, input.other, "contacts.merge");
  if (a.version !== input.version || b.version !== input.otherVersion) throw conflict();
  const [keep, old] = input.keep === a.id ? [a, b] : [b, a];
  const organizationId = ctx.organizationId;
  const where = { organizationId, contactId: old.id };
  const data = { contactId: keep.id };
  const version = { increment: 1 };
  await tx.contact.update({ where: { id: keep.id, version: keep.version }, data: { version } });
  await tx.contact.update({
    where: { id: old.id, version: old.version },
    data: { version, archivedAt: new Date(), lifecycleState: "ARCHIVED", mergedIntoId: keep.id },
  });
  const moves = {
    identities: (
      await tx.contactIdentity.updateMany({ where, data: { ...data, isPrimary: false } })
    ).count,
    leads: (await tx.lead.updateMany({ where, data: { ...data, version } })).count,
    deals: (await tx.deal.updateMany({ where, data: { ...data, version } })).count,
    conversations: (await tx.conversation.updateMany({ where, data })).count,
    tasks: (await tx.task.updateMany({ where, data })).count,
    activities: (await tx.activity.updateMany({ where, data })).count,
    calendar: (await tx.calendarEvent.updateMany({ where, data })).count,
    requests: (await tx.dataSubjectRequest.updateMany({ where, data })).count,
  };
  // Preserve the more restrictive preference and retain the other row on the archived profile.
  const rank = { GRANTED: 0, UNKNOWN: 1, WITHDRAWN: 2 };
  const prefs = await tx.consentPreference.findMany({
    where: { contactId: { in: [keep.id, old.id] } },
  });
  for (const pref of prefs.filter((p) => p.contactId === old.id)) {
    const current = prefs.find(
      (p) => p.contactId === keep.id && p.channel === pref.channel && p.purpose === pref.purpose,
    );
    if (!current) await tx.consentPreference.update({ where: { id: pref.id }, data });
    else if (rank[pref.status] > rank[current.status]) {
      await tx.consentPreference.update({
        where: { id: current.id },
        data: { source: pref.source, status: pref.status },
      });
      await tx.consentPreference.update({
        where: { id: pref.id },
        data: { source: current.source, status: current.status },
      });
    }
  }
  for (const item of await tx.identityConflict.findMany({
    where: { status: "OPEN", candidateIds: { has: old.id } },
  })) {
    const ids = [...new Set(item.candidateIds.map((id) => (id === old.id ? keep.id : id)))].sort();
    if (ids.length === 1) {
      await tx.identityConflict.update({
        where: { id: item.id },
        data: { status: "RESOLVED_MERGED", resolvedAt: new Date(), resolvedById: ctx.membershipId },
      });
      await tx.task.updateMany({
        where: { occurrenceKey: "identity:" + item.id, status: "OPEN" },
        data: { status: "DONE", completedAt: new Date() },
      });
      await record(tx, ctx, "identity_conflict.resolved", item.id, { survivor: keep.id });
    } else
      await tx.identityConflict.update({ where: { id: item.id }, data: { candidateIds: ids } });
  }
  await record(tx, ctx, "contact.merged", old.id, { survivor: keep.id, ...moves });
  await record(tx, ctx, "contact.absorbed", keep.id, { previous: old.id });
  return { message: "Contacts merged.", href: "/contacts/" + keep.id };
}
