import "server-only";
import type { Capability } from "@/core/permissions";
import { requireCapability, requireRecordAccess, type RequestContext } from "@/server/auth/context";
import { tenantDb } from "@/server/db";
import { notFound } from "@/server/errors";
export type Ctx = RequestContext;
export type Tx = Parameters<Parameters<ReturnType<typeof tenantDb>["$transaction"]>[0]>[0];
export const options = { maxWait: 15000, timeout: 30000, isolationLevel: "Serializable" as const };
export function scope(ctx: Ctx, cap: Capability = "contacts.read") {
  requireCapability(ctx, cap);
  const grant = ctx.grants.get(cap);
  if (grant === "organization") return {};
  const mine = { ownerId: ctx.membershipId };
  return grant === "team" && ctx.teamId
    ? { OR: [mine, { owner: { organizationId: ctx.organizationId, teamId: ctx.teamId } }] }
    : mine;
}
export const ownership = {
  owner: { select: { teamId: true, user: { select: { displayName: true } } } },
};
export function guard(
  ctx: Ctx,
  row: { ownerId: string | null; owner: { teamId: string | null } | null } | null,
  cap: Capability,
) {
  if (!row) throw notFound();
  requireRecordAccess(ctx, cap, { ownerId: row.ownerId, ownerTeamId: row.owner?.teamId ?? null });
}
export async function person(db: Tx, ctx: Ctx, id: string, cap: Capability = "contacts.read") {
  const row = await db.contact.findFirst({
    where: { id, archivedAt: null, mergedIntoId: null },
    include: ownership,
  });
  if (!row) throw notFound();
  guard(ctx, row, "contacts.read");
  guard(ctx, row, cap);
  return row;
}
export async function business(db: Tx, ctx: Ctx, id: string, cap: Capability = "contacts.read") {
  const row = await db.company.findFirst({ where: { id, archivedAt: null }, include: ownership });
  if (!row) throw notFound();
  guard(ctx, row, "contacts.read");
  guard(ctx, row, cap);
  return row;
}
