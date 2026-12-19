/**
 * Tenant isolation at the query layer (OWASP A01). Used by tenantDb() in ./db.ts.
 * Every operation on a tenant model gets `organizationId = <active org>` forced into it.
 *
 * Not covered automatically: nested writes (e.g. `contact.create({ data: { leads: { create: … } } })`)
 * and raw SQL. Rule: no nested creates across tenant models, no $queryRaw with user input.
 * Row-level security in Postgres is added as a second layer in the security-hardening phase.
 */

/** Prisma model names that carry organizationId. Keep in sync with prisma/schema.prisma. */
export const TENANT_MODELS: ReadonlySet<string> = new Set([
  "Membership",
  "MemberInvitation",
  "Role",
  "Team",
  "Company",
  "Contact",
  "ContactIdentity",
  "ConsentPreference",
  "IdentityConflict",
  "LeadSource",
  "Lead",
  "Pipeline",
  "PipelineStage",
  "Deal",
  "DealStageHistory",
  "RoutingRule",
  "Holiday",
  "Integration",
  "Conversation",
  "Message",
  "ConversationNote",
  "WebhookEvent",
  "Activity",
  "Task",
  "CalendarEvent",
  "TaxRate",
  "CatalogItem",
  "CatalogPrice",
  "ApprovalPolicy",
  "Quotation",
  "QuotationVersion",
  "QuotationItem",
  "Approval",
  "Invoice",
  "Payment",
  "Contract",
  "Document",
  "AutomationRule",
  "AutomationRun",
  "OutboxEvent",
  "Notification",
  "AuditLog",
  "DataSubjectRequest",
  "OrganizationSetting",
]);

const UNIQUE_WHERE_OPS = new Set(["findUnique", "findUniqueOrThrow", "update", "delete", "upsert"]);
const FILTER_OPS = new Set([
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "updateManyAndReturn",
  "deleteMany",
]);

export class TenantScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantScopeError";
  }
}

type Args = Record<string, unknown> | undefined;

function assertOrg(data: unknown, organizationId: string, op: string) {
  if (data && typeof data === "object" && "organizationId" in data) {
    const value = (data as Record<string, unknown>).organizationId;
    if (value !== undefined && value !== organizationId) {
      throw new TenantScopeError(`${op}: organizationId does not match the active organization`);
    }
  }
}

function withOrg(data: unknown, organizationId: string, op: string): Record<string, unknown> {
  assertOrg(data, organizationId, op);
  return { ...(data as Record<string, unknown>), organizationId };
}

/** Pure function: returns new args with the tenant filter applied. */
export function scopeArgs(
  model: string,
  operation: string,
  args: Args,
  organizationId: string,
): Args {
  if (!TENANT_MODELS.has(model)) return args;
  if (!organizationId) throw new TenantScopeError("No active organization");
  const a: Record<string, unknown> = { ...(args ?? {}) };

  if (UNIQUE_WHERE_OPS.has(operation)) {
    a.where = withOrg(a.where ?? {}, organizationId, operation);
  } else if (FILTER_OPS.has(operation)) {
    a.where = a.where ? { AND: [a.where, { organizationId }] } : { organizationId };
  }

  if (operation === "create") a.data = withOrg(a.data ?? {}, organizationId, operation);
  if (operation === "createMany" || operation === "createManyAndReturn") {
    const list = Array.isArray(a.data) ? a.data : [a.data];
    a.data = list.map((d) => withOrg(d, organizationId, operation));
  }
  if (operation === "upsert") {
    a.create = withOrg(a.create ?? {}, organizationId, operation);
    assertOrg(a.update, organizationId, operation);
  }
  if (operation === "update" || operation === "updateMany" || operation === "updateManyAndReturn") {
    assertOrg(a.data, organizationId, operation);
  }
  return a;
}
