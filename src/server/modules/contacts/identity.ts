import "server-only";
import { automaticTask } from "../tasks/events";
import { randomUUID } from "node:crypto";
import type { CountryCode } from "libphonenumber-js";
import {
  normalizeEmail,
  normalizePhone,
  resolveIdentity,
  type NormalizedIdentity,
} from "@/core/identity";
import { invalid } from "@/server/errors";
import { scope, type Tx, type Ctx } from "./access";
export function normalize(
  data: { email?: string; phone?: string; channel?: "PHONE" | "SMS" | "WHATSAPP" },
  country: string,
) {
  const values: NormalizedIdentity[] = [];
  if (data.email) {
    const value = normalizeEmail(data.email);
    if (!value) throw invalid("EMAIL", "Enter a valid email.");
    values.push({ channel: "EMAIL", value });
  }
  if (data.phone) {
    const value = normalizePhone(data.phone, country as CountryCode);
    if (!value) throw invalid("PHONE", "Check the phone number and country code.");
    values.push({ channel: data.channel ?? "PHONE", value });
  }
  return values;
}
export async function matcher(tx: Tx, ctx: Ctx, values: NormalizedIdentity[]) {
  const rows = await tx.contactIdentity.findMany({
    where: {
      normalizedIdentifier: { in: values.map((v) => v.value) },
      channel: { in: ["EMAIL", "PHONE", "SMS", "WHATSAPP"] },
    },
    select: { normalizedIdentifier: true, channel: true, verified: true, contactId: true },
  });
  const visible = new Set(
    (
      await tx.contact.findMany({
        where: { ...scope(ctx), archivedAt: null, id: { in: rows.map((r) => r.contactId) } },
        select: { id: true },
      })
    ).map((r) => r.id),
  );
  const known = rows.map((r) => ({
    ...r,
    channel: r.channel as NormalizedIdentity["channel"],
    value: r.normalizedIdentifier,
  }));
  return (incoming: NormalizedIdentity[]) => {
    const result = resolveIdentity(incoming, known);
    if (result.kind === "MATCH")
      return { ...result, open: visible.has(result.contactId) ? result.contactId : undefined };
    if (result.kind === "NEW" && known.some((k) => incoming.some((v) => v.value === k.value)))
      return { kind: "RESERVED" as const };
    return result;
  };
}
export function identities(
  organizationId: string,
  contactId: string,
  values: NormalizedIdentity[],
  primary = true,
) {
  return values.map((v) => ({
    organizationId,
    contactId,
    channel: v.channel,
    normalizedIdentifier: v.value,
    verified: true,
    isPrimary: primary,
  }));
}
export async function record(
  tx: Tx,
  ctx: Ctx,
  action: string,
  targetId: string,
  metadata: Record<string, string | number> = {},
) {
  const organizationId = ctx.organizationId;
  const targetType = action.split(".")[0]!;
  const correlationId = randomUUID();
  await tx.auditLog.create({
    data: {
      organizationId,
      actorType: "USER",
      actorId: ctx.membershipId,
      action,
      targetId,
      targetType,
      metadata,
      correlationId,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId,
      eventType: action,
      aggregateType: targetType,
      aggregateId: targetId,
      payload: metadata,
      correlationId,
    },
  });
}
export async function queue(tx: Tx, ctx: Ctx, candidateIds: string[], identifier: string) {
  const organizationId = ctx.organizationId;
  if (
    await tx.identityConflict.findFirst({
      where: { status: "OPEN", candidateIds: { equals: candidateIds } },
    })
  )
    return;
  const { id } = await tx.identityConflict.create({
    data: {
      organizationId,
      identifier,
      candidateIds,
      reason: "Different contacts share the submitted identifiers",
    },
  });
  await automaticTask(tx, organizationId, {
    title: "Review conflicting contact identities",
    createdById: ctx.membershipId,
    occurrenceKey: "identity:" + id,
  });
  await record(tx, ctx, "identity_conflict.created", id);
}
