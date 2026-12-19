import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_ROLES } from "@/core/permissions";
import type { AccountAction, MemberAction } from "@/lib/validation/accounts";
import type { User } from "@/generated/prisma/client";
import { rawDb, tenantDb } from "../db";
import { conflict, forbidden, notFound, invalid } from "../errors";
import {
  requireCapability,
  requireRecordAccess,
  requireContext,
  verifiedProfile,
  type RequestContext,
} from "./context";

type Tx = Parameters<Parameters<ReturnType<typeof tenantDb>["$transaction"]>[0]>[0];
const options = { isolationLevel: "Serializable" as const, timeout: 30000, maxWait: 10000 };
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function record(
  tx: Tx,
  organizationId: string,
  actorId: string,
  action: string,
  targetId: string,
) {
  const correlationId = randomUUID();
  const targetType = action.split(".")[0]!;
  await tx.auditLog.create({
    data: {
      organizationId,
      actorType: "USER",
      actorId,
      action,
      targetType,
      targetId,
      correlationId,
    },
  });
  await tx.outboxEvent.create({
    data: {
      organizationId,
      eventType: action,
      aggregateType: targetType,
      aggregateId: targetId,
      correlationId,
      payload: {},
    },
  });
}

async function offer(
  tx: Tx,
  organizationId: string,
  actorId: string,
  email: string,
  roleKey: string,
) {
  const token = randomBytes(32).toString("hex");
  const data = {
    tokenHash: digest(token),
    expiresAt: new Date(Date.now() + 72 * 3600000),
    roleKey,
    usedAt: null,
  };
  const invitation = await tx.memberInvitation.upsert({
    where: { organizationId_email: { organizationId, email } },
    create: { organizationId, email, ...data },
    update: data,
  });
  await record(tx, organizationId, actorId, "invitation.created", invitation.id);
  return { email, token };
}

async function join(tx: Tx, organizationId: string, userId: string, roleId: string) {
  const member = await tx.membership.create({
    data: { organizationId, userId, status: "ACTIVE", joinedAt: new Date() },
  });
  await tx.membershipRole.create({ data: { membershipId: member.id, roleId } });
  return member.id;
}

async function createCompany(user: User, input: Extract<AccountAction, { action: "create" }>) {
  const organizationId = randomUUID();
  const slug = "org-" + digest(user.id + input.requestId);
  const logoPng = input.logo ? Buffer.from(input.logo, "base64") : undefined;
  if (
    logoPng &&
    (logoPng.length < 24 ||
      logoPng.length > 65536 ||
      logoPng.readUInt32BE(16) > 512 ||
      logoPng.readUInt32BE(20) > 512)
  )
    throw invalid("LOGO", "Choose a small PNG logo.");
  // Scope all new records to a fresh server-generated organization ID.
  return tenantDb(organizationId).$transaction(async (tx) => {
    const account = await tx.user.findUnique({
      where: { id: user.id, status: "ACTIVE" },
      select: {
        isPlatformAdmin: true,
        memberships: { where: { status: "ACTIVE", organization: { status: "ACTIVE" } }, take: 1 },
      },
    });
    if (!account || ((account.memberships.length || input.ownerEmail) && !account.isPlatformAdmin))
      throw forbidden();
    const externalOwner =
      input.ownerEmail && input.ownerEmail !== user.email ? input.ownerEmail : null;
    if (await tx.organization.findUnique({ where: { slug } }))
      throw conflict("This request was already processed.");
    await tx.organization.create({
      data: {
        id: organizationId,
        slug,
        name: input.name,
        timezone: input.timezone,
        defaultCurrency: input.currency,
        countryCode: input.country,
        logoPng,
      },
    });
    const roles = DEFAULT_ROLES.map((def) => ({
      id: randomUUID(),
      organizationId,
      key: def.key,
      name: def.name,
      isSystem: true,
    }));
    await tx.role.createMany({ data: roles });
    await tx.rolePermission.createMany({
      data: DEFAULT_ROLES.flatMap((def, i) =>
        def.grants.map((grant) => ({ roleId: roles[i]!.id, ...grant })),
      ),
    });
    await tx.team.create({ data: { organizationId, name: "Sales" } });
    const sources = [
      ["website", "Website form"],
      ["whatsapp", "WhatsApp"],
      ["email", "Email"],
      ["facebook", "Facebook / Instagram"],
      ["phone", "Phone call"],
      ["referral", "Referral"],
      ["manual", "Entered manually"],
    ] as const;
    await tx.leadSource.createMany({
      data: sources.map(([key, name]) => ({ organizationId, key, name })),
    });
    const pipeline = await tx.pipeline.create({
      data: { organizationId, name: "Sales", isDefault: true },
    });
    const stages = [
      ["Discovery", "OPEN", 10],
      ["Requirements confirmed", "OPEN", 25],
      ["Quotation prepared", "OPEN", 40],
      ["Quotation sent", "OPEN", 50],
      ["Negotiation", "OPEN", 70],
      ["Closed won", "WON", 100],
      ["Closed lost", "LOST", 0],
    ] as const;
    await tx.pipelineStage.createMany({
      data: stages.map(([name, stageType, probability], i) => ({
        name,
        stageType,
        probability,
        sortOrder: i + 1,
        organizationId,
        pipelineId: pipeline.id,
      })),
    });
    await record(tx, organizationId, user.id, "organization.created", organizationId);
    // A platform operator provisioning another owner must never gain routine access.
    if (externalOwner)
      return { invitation: await offer(tx, organizationId, user.id, externalOwner, "admin") };
    const memberId = await join(
      tx,
      organizationId,
      user.id,
      roles.find((r) => r.key === "admin")!.id,
    );
    await record(tx, organizationId, user.id, "membership.joined", memberId);
    return { organizationId };
  }, options);
}

export async function accountChange(user: User, input: AccountAction) {
  if (input.action === "create") return createCompany(user, input);
  if (input.action === "switch") {
    const organizationId = input.organizationId;
    await tenantDb(organizationId).$transaction(async (tx) => {
      const member = await tx.membership.findFirst({
        where: { userId: user.id, status: "ACTIVE", organization: { status: "ACTIVE" } },
      });
      if (!member) throw notFound();
      await record(tx, organizationId, user.id, "organization.selected", organizationId);
    }, options);
    return { organizationId };
  }
  const { email } = await verifiedProfile(user.authProviderId);
  const tokenHash = digest(input.token);
  // rawDb: resolve the invite to a tenant before the recipient has a membership.
  const invite = await rawDb().memberInvitation.findUnique({
    where: { tokenHash, email, usedAt: null, organization: { status: "ACTIVE" } },
  });
  if (!invite) throw notFound();
  const { organizationId } = invite;
  return tenantDb(organizationId).$transaction(async (tx) => {
    const claimed = await tx.memberInvitation.updateMany({
      where: {
        tokenHash,
        email,
        usedAt: null,
        expiresAt: { gt: new Date() },
        organization: { status: "ACTIVE" },
      },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) throw notFound();
    const role = await tx.role.findFirst({ where: { key: invite.roleKey } });
    if (!role) throw notFound();
    if (await tx.membership.findFirst({ where: { userId: user.id } }))
      throw conflict("This account already has a membership.");
    const memberId = await join(tx, organizationId, user.id, role.id);
    await record(tx, organizationId, user.id, "membership.joined", memberId);
    return { organizationId };
  }, options);
}

export async function membersContext() {
  const ctx = await requireContext();
  requireCapability(ctx, "members.manage");
  return ctx;
}

export async function changeMember(ctx: RequestContext, input: MemberAction) {
  requireCapability(ctx, "members.manage");
  const { organizationId, userId } = ctx;
  return tenantDb(organizationId).$transaction(async (tx) => {
    // Recheck authority inside the write transaction, including concurrent revocation.
    const actor = await tx.membership.findFirst({
      where: {
        id: ctx.membershipId,
        userId,
        status: "ACTIVE",
        user: { status: "ACTIVE" },
        organization: { status: "ACTIVE" },
        roles: {
          some: {
            role: {
              organizationId,
              permissions: { some: { capability: "members.manage", scope: "organization" } },
            },
          },
        },
      },
    });
    if (!actor) throw forbidden();
    if (input.action === "invite") {
      const role = await tx.role.findUnique({ where: { id: input.roleId } });
      if (!role) throw notFound();
      if (await tx.membership.findFirst({ where: { user: { email: input.email } } }))
        throw conflict("This person already has a membership.");
      return { invitation: await offer(tx, organizationId, userId, input.email, role.key) };
    }
    const target = await tx.membership.findUnique({
      where: { id: input.membershipId, status: "ACTIVE" },
    });
    if (!target) throw notFound();
    requireRecordAccess(ctx, "members.manage", { ownerId: target.id, ownerTeamId: target.teamId });
    if (target.id === actor.id)
      throw conflict("Ask another administrator to change your membership.");
    if (input.action === "assign") {
      const roles = await tx.role.findMany({ where: { id: { in: input.roleIds } } });
      if (roles.length !== input.roleIds.length) throw notFound();
      if (input.teamId && !(await tx.team.findUnique({ where: { id: input.teamId } })))
        throw notFound();
      await tx.membership.update({ where: { id: target.id }, data: { teamId: input.teamId } });
      await tx.membershipRole.deleteMany({ where: { membershipId: target.id } });
      await tx.membershipRole.createMany({
        data: roles.map((role) => ({ membershipId: target.id, roleId: role.id })),
      });
    } else {
      await tx.membership.update({
        where: { id: target.id },
        data: { status: "DEACTIVATED", available: false },
      });
      // Null assignments feed the reassignment queue. Closed and historical records retain ownership.
      const ownerId = target.id;
      await tx.lead.updateMany({
        where: { ownerId, status: { in: ["NEW", "CONTACTED", "QUALIFIED"] } },
        data: { ownerId: null, version: { increment: 1 } },
      });
      await tx.deal.updateMany({
        where: { ownerId, outcome: "OPEN" },
        data: { ownerId: null, version: { increment: 1 } },
      });
      await tx.task.updateMany({
        where: { assigneeId: ownerId, status: "OPEN" },
        data: { assigneeId: null },
      });
      await tx.conversation.updateMany({
        where: { assignedUserId: ownerId, status: { not: "RESOLVED" } },
        data: { assignedUserId: null },
      });
      await tx.contact.updateMany({
        where: { ownerId, archivedAt: null },
        data: { ownerId: null, version: { increment: 1 } },
      });
      await tx.company.updateMany({
        where: { ownerId, archivedAt: null },
        data: { ownerId: null },
      });
    }
    await record(
      tx,
      organizationId,
      userId,
      input.action === "assign" ? "membership.updated" : "membership.deactivated",
      target.id,
    );
    return {};
  }, options);
}
