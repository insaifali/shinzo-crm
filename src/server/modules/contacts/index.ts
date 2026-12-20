import "server-only";
import { changed } from "../tasks/events";
import { tenantDb } from "@/server/db";
import { requireCapability } from "@/server/auth/context";
import { conflict, notFound } from "@/server/errors";
import type { Command } from "@/lib/validation/people";
import { business, person, options, type Ctx } from "./access";
import { identities, matcher, normalize, queue, record } from "./identity";
import { merge } from "./merge";
import { csvImport } from "./import";

export async function execute(ctx: Ctx, input: Command) {
  requireCapability(ctx, "contacts.read");
  requireCapability(
    ctx,
    input.op === "merge" || input.op === "separate" ? "contacts.merge" : "contacts.write",
  );
  const organizationId = ctx.organizationId;
  const ownerId = ctx.membershipId;
  return tenantDb(organizationId).$transaction(async (tx) => {
    if (input.op === "separate") {
      const item = await tx.identityConflict.findFirst({
        where: { id: input.id, status: "OPEN", candidateIds: { equals: input.candidates } },
      });
      if (!item) throw notFound();
      for (const id of item.candidateIds) await person(tx, ctx, id, "contacts.merge");
      await tx.identityConflict.update({
        where: { id: item.id },
        data: {
          status: "RESOLVED_KEPT_SEPARATE",
          resolvedAt: new Date(),
          resolvedById: ctx.membershipId,
        },
      });
      await tx.task.updateMany({
        where: { occurrenceKey: "identity:" + item.id, status: "OPEN" },
        data: { status: "DONE", completedAt: new Date() },
      });
      await record(tx, ctx, "identity_conflict.kept_separate", item.id);
      return { message: "Contacts kept separate.", href: "/contacts/merge" };
    }
    if (input.op === "merge") return merge(tx, ctx, input);
    if (input.op === "preview" || input.op === "import" || input.op === "headers")
      return csvImport(tx, ctx, input);
    if (input.op === "company" || input.op === "editCompany" || input.op === "archiveCompany") {
      const id = input.op === "company" ? input.requestId : input.id;
      if (input.op === "company") {
        await tx.company.create({
          data: { id, organizationId, ownerId, name: input.name, domain: input.domain },
        });
      } else {
        const row = await business(tx, ctx, id, "contacts.write");
        if (row.updatedAt.toISOString() !== input.stamp) throw conflict();
        await tx.company.update({
          where: { id, updatedAt: row.updatedAt },
          data:
            input.op === "archiveCompany"
              ? { archivedAt: new Date() }
              : { name: input.name, domain: input.domain ?? null },
        });
      }
      await record(
        tx,
        ctx,
        "company." +
          { company: "created", editCompany: "updated", archiveCompany: "archived" }[input.op],
        id,
      );
      return {
        message: "Saved",
        href: input.op === "archiveCompany" ? "/companies" : "/companies/" + id,
      };
    }
    if ((input.op === "create" || input.op === "edit") && input.companyId)
      await business(tx, ctx, input.companyId);
    let previous: string | undefined;
    if (input.op !== "create") {
      const row = await person(tx, ctx, input.id, "contacts.write");
      previous = row.lifecycleState;
      if (row.version !== input.version) throw conflict();
    }
    if (input.op === "create" || input.op === "identity") {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { countryCode: true },
      });
      let incoming = normalize(input, org.countryCode);
      const match = (await matcher(tx, ctx, incoming))(incoming);
      if (match.kind === "AMBIGUOUS") {
        await queue(tx, ctx, match.contactIds, incoming[0]!.value);
        return { message: "Conflicting identities queued for review. No contact changed." };
      }
      if (match.kind === "RESERVED")
        throw conflict("An unverified identity needs administrator review.");
      if (match.kind === "MATCH" && (input.op === "create" || match.contactId !== input.id)) {
        if (!match.open) throw notFound();
        return { message: "An existing contact matches. No changes made.", open: match.open };
      }
      if (input.op === "identity") {
        const own = await tx.contactIdentity.findMany({ where: { contactId: input.id } });
        incoming = incoming.filter(
          (v) =>
            !own.some(
              (o) => o.verified && o.channel === v.channel && o.normalizedIdentifier === v.value,
            ),
        );
        if (!incoming.length) return { message: "Already on this contact." };
      }
      let id: string;
      if (input.op === "create") {
        const { firstName, lastName, companyId, jobTitle, preferredChannel } = input;
        id = (
          await tx.contact.create({
            data: {
              organizationId,
              ownerId,
              firstName,
              lastName,
              companyId,
              jobTitle,
              preferredChannel,
            },
          })
        ).id;
      } else {
        id = input.id;
        await tx.contact.update({
          where: { id, version: input.version },
          data: { version: { increment: 1 } },
        });
      }
      await tx.contactIdentity.createMany({
        data: identities(organizationId, id, incoming, input.op === "create"),
      });
      await record(
        tx,
        ctx,
        input.op === "create" ? "contact.created" : "contact.identity_added",
        id,
      );
      return { message: "Saved", href: "/contacts/" + id };
    }
    const { id, version } = input;
    const changes =
      input.op === "archive"
        ? { archivedAt: new Date(), lifecycleState: "ARCHIVED" as const }
        : input.op === "edit"
          ? {
              firstName: input.firstName,
              lastName: input.lastName ?? null,
              jobTitle: input.jobTitle ?? null,
              preferredChannel: input.preferredChannel ?? null,
              companyId: input.companyId ?? null,
              lifecycleState: input.lifecycleState,
            }
          : {};
    await tx.contact.update({
      where: { id, version },
      data: { ...changes, version: { increment: 1 } },
    });
    if (changes.lifecycleState && previous !== changes.lifecycleState)
      await changed(
        tx,
        ctx,
        "contact",
        id,
        "Lifecycle changed from " + previous + " to " + changes.lifecycleState,
      );
    if (input.op === "consent") {
      const { channel, purpose, status, source } = input;
      const key = { contactId: id, channel, purpose };
      await tx.consentPreference.upsert({
        where: { contactId_channel_purpose: key },
        create: { organizationId, ...key, status, source },
        update: { status, source },
      });
      await record(tx, ctx, "contact.consent", id, { channel, purpose, status });
    } else
      await record(tx, ctx, input.op === "archive" ? "contact.archived" : "contact.updated", id);
    return { message: "Saved", href: input.op === "archive" ? "/contacts" : "/contacts/" + id };
  }, options);
}
