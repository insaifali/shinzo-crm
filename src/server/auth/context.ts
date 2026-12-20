import { auth, currentUser } from "@clerk/nextjs/server";
import { email as emailSchema } from "@/lib/validation/common";
import "server-only";
import { cookies } from "next/headers";
import {
  type Capability,
  type Grants,
  type OwnedRecord,
  can,
  canAccessRecord,
  mergeGrants,
} from "@/core/permissions";
import { rawDb } from "../db";
import { AppError, forbidden, notFound, unauthenticated } from "../errors";

/**
 * The ONE way feature code learns who is calling (OWASP A01/A07).
 * Never trust organizationId, userId, roles or prices sent by the browser.
 */
export interface RequestContext {
  userId: string;
  membershipId: string;
  organizationId: string;
  teamId: string | null;
  grants: Grants;
  /** Shinzo platform operator (Settings → Platform, create company accounts) */
  isPlatformAdmin: boolean;
}

export const ACTIVE_ORG_COOKIE = "crm_active_org";

export async function getAuthSubject(): Promise<string | null> {
  return (await auth()).userId;
}

// Only the authenticated subject's verified primary address may claim an invitation.
export async function verifiedProfile(subject: string) {
  const profile = await currentUser();
  const primary = profile?.primaryEmailAddress;
  if (!profile || profile.id !== subject || primary?.verification?.status !== "verified")
    throw forbidden();
  const email = emailSchema.parse(primary.emailAddress);
  return { email, displayName: (profile.fullName?.trim() || email.split("@")[0]!).slice(0, 200) };
}

export async function requireUser() {
  const subject = await getAuthSubject();
  if (!subject) throw unauthenticated();
  // rawDb: sign-in bootstrap before the user has any company membership.
  const db = rawDb();
  let user = await db.user.findUnique({ where: { authProviderId: subject } });
  if (!user) {
    const profile = await verifiedProfile(subject);
    user = await db.user.upsert({
      where: { authProviderId: subject },
      create: { authProviderId: subject, ...profile },
      update: {},
    });
  }
  if (user.status !== "ACTIVE") throw unauthenticated();
  return user;
}

export async function companies(userId: string) {
  // rawDb: list only this signed-in user's active memberships for the company picker.
  return rawDb().membership.findMany({
    where: { userId, status: "ACTIVE", organization: { status: "ACTIVE" } },
    select: { organization: { select: { id: true, name: true, logoPng: true, logoUrl: true } } },
    orderBy: { joinedAt: "asc" },
  });
}

export async function requireContext(): Promise<RequestContext> {
  const subject = await getAuthSubject();
  if (!subject) throw unauthenticated();

  // rawDb: bootstrap lookup of the caller's own user + memberships (not tenant data).
  const user = await rawDb().user.findUnique({
    where: { authProviderId: subject },
    select: {
      id: true,
      status: true,
      isPlatformAdmin: true,
      memberships: {
        where: { status: "ACTIVE", organization: { status: "ACTIVE" } },
        select: {
          id: true,
          organizationId: true,
          teamId: true,
          roles: {
            select: {
              role: {
                select: {
                  organizationId: true,
                  permissions: { select: { capability: true, scope: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!user || user.status !== "ACTIVE") throw unauthenticated();
  const wanted = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  if (wanted && !user.memberships.some((m) => m.organizationId === wanted)) throw notFound();
  if (user.memberships.length === 0)
    throw new AppError(403, "NO_ORGANIZATION", "You are not a member of any organization yet.");

  // The cookie is only a hint for WHICH of the user's own organizations is active. It is verified here.
  const membership =
    user.memberships.find((m) => m.organizationId === wanted) ??
    (user.memberships.length === 1 ? user.memberships[0] : undefined);
  if (!membership)
    throw new AppError(409, "SELECT_ORGANIZATION", "Choose which organization to open.");

  return {
    userId: user.id,
    membershipId: membership.id,
    organizationId: membership.organizationId,
    teamId: membership.teamId,
    grants: mergeGrants(
      membership.roles.flatMap((r) =>
        r.role.organizationId === membership.organizationId ? r.role.permissions : [],
      ),
    ),
    isPlatformAdmin: user.isPlatformAdmin,
  };
}

export function requireCapability(ctx: RequestContext, capability: Capability): void {
  if (!can(ctx.grants, capability)) throw forbidden();
}

/** Record-level check. Returns 404 (not 403) so users can't probe which ids exist. */
export function requireRecordAccess(
  ctx: RequestContext,
  capability: Capability,
  record: OwnedRecord | null,
): void {
  if (!record) throw notFound();
  if (
    !canAccessRecord(
      ctx.grants,
      capability,
      { membershipId: ctx.membershipId, teamId: ctx.teamId },
      record,
    )
  ) {
    throw notFound();
  }
}

/** Platform settings and company-account creation. Never granted by a company role. */
export function requirePlatformAdmin(ctx: Pick<RequestContext, "isPlatformAdmin">): void {
  if (!ctx.isPlatformAdmin) throw notFound();
}
