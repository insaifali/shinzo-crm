import { automationRuleSchema, type AutomationRuleInput } from "@/lib/validation/automation";
import { evaluateConditions, readPath, type Condition } from "@/core/automation";

export function matches(conditions: Condition[], facts: unknown) {
  return (
    conditions.every((c) => readPath(facts, c.field) !== undefined) &&
    evaluateConditions(conditions, facts)
  );
}
export function parseRule({
  name,
  enabled,
  trigger,
  conditions,
  actions,
}: {
  name: string;
  enabled: boolean;
  trigger: string;
  conditions: unknown;
  actions: unknown;
}) {
  return automationRuleSchema.safeParse({ name, enabled, trigger, conditions, actions });
}
type Action = AutomationRuleInput["actions"][number];
const notify = (
  title: string,
  recipient: "team.manager_id" | "lead.owner_id" = "team.manager_id",
) => ({ type: "notify", recipient, title }) as const;
const task = (title: string) =>
  ({
    type: "create_task",
    assignee: "deal.owner_id",
    title,
    priority: "high",
    dueInBusinessDays: 0,
  }) as const;
function template(
  name: string,
  trigger: AutomationRuleInput["trigger"],
  checks: Record<string, boolean | string>,
  ...actions: Action[]
) {
  return automationRuleSchema.parse({
    name,
    trigger,
    conditions: Object.entries(checks).map(([field, value]) => ({
      field,
      operator: "equals",
      value,
    })),
    actions,
  });
}
// Website capture, verified payments and report delivery stay with their domain modules.
export const templates = [
  template(
    "Route a captured inquiry",
    "inquiry.received",
    { "lead.status": "new" },
    { type: "assign_by_routing" },
  ),
  template(
    "Route a new lead and its response task",
    "lead.created",
    { "lead.status": "new" },
    { type: "assign_by_routing" },
  ),
  template(
    "Reopen on customer reply",
    "message.received",
    { "conversation.assigned": true },
    { type: "reopen_conversation" },
    notify("A customer replied", "lead.owner_id"),
  ),
  template(
    "Alert on untouched lead",
    "lead.untouched",
    { "lead.status": "new", "lead.overdue": true },
    notify("Response overdue", "lead.owner_id"),
    notify("An inquiry needs attention"),
  ),
  template(
    "Follow up on unanswered quotation",
    "quote.follow_up_due",
    { "deal.status": "open", "quote.response_received": false },
    task("Follow up on quotation"),
  ),
  template(
    "Require approval after revision",
    "quote.updated",
    { "quote.revised": true },
    { type: "require_new_approval" },
  ),
  template(
    "Draft invoice and start onboarding",
    "deal.won",
    { "deal.status": "won", "deal.billable": true },
    { type: "create_draft_invoice" },
    task("Start customer onboarding"),
  ),
  template(
    "Review verified payment balance",
    "payment.verified",
    { "payment.verified": true },
    notify("Check the updated invoice balance"),
  ),
  template(
    "Prepare contract renewal",
    "contract.nearing_expiry",
    { "contract.due": true },
    task("Review contract renewal"),
  ),
  template(
    "Review reassignment queue",
    "membership.deactivated",
    { "membership.deactivated": true },
    notify("Employee deactivated. Review unassigned work."),
  ),
  template(
    "Month-end reporting reminder",
    "schedule.month_end",
    {},
    notify("Prepare the monthly report"),
  ),
  template(
    "Connector needs authorization",
    "integration.auth_failed",
    { "integration.disconnected": true },
    notify("Reconnect a company integration"),
  ),
];
