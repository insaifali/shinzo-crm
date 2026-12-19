/**
 * Automation rule validation. Only allow-listed triggers and actions can be saved,
 * so a misconfigured rule can never call something arbitrary (spec §8).
 */
import { z } from "zod";
import { OPERATORS } from "@/core/automation";
import { requiredText } from "./common";

export const TRIGGERS = [
  "inquiry.received",
  "lead.created",
  "lead.untouched",
  "message.received",
  "quote.sent",
  "quote.follow_up_due",
  "quote.updated",
  "deal.won",
  "payment.verified",
  "contract.nearing_expiry",
  "membership.deactivated",
  "schedule.month_end",
  "integration.auth_failed",
] as const;

const FIELD_PATH = /^[a-z][a-z_]*(\.[a-z][a-z_]*){0,3}$/;
const primitive = z.union([z.string().max(200), z.number().finite(), z.boolean(), z.null()]);

export const conditionSchema = z
  .object({
    field: z.string().max(200).regex(FIELD_PATH, { message: "Invalid field path" }),
    operator: z.enum(OPERATORS),
    value: z.union([primitive, z.array(primitive).max(50)]).optional(),
  })
  .strict();

const assignee = z.union([
  z.literal("deal.owner_id"),
  z.literal("lead.owner_id"),
  z.literal("team.manager_id"),
]);

export const actionSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("create_task"),
      assignee,
      title: requiredText(200),
      priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
      dueInBusinessDays: z.number().int().min(0).max(60).default(0),
    })
    .strict(),
  z.object({ type: z.literal("notify"), recipient: assignee, title: requiredText(200) }).strict(),
  z.object({ type: z.literal("assign_by_routing") }).strict(),
  z.object({ type: z.literal("require_new_approval") }).strict(),
  z.object({ type: z.literal("create_draft_invoice") }).strict(),
  z.object({ type: z.literal("reopen_conversation") }).strict(),
]);

export const automationRuleSchema = z
  .object({
    name: requiredText(150),
    enabled: z.boolean().default(false),
    trigger: z.enum(TRIGGERS),
    conditions: z.array(conditionSchema).max(20),
    actions: z.array(actionSchema).min(1).max(10),
  })
  .strict();

export type AutomationRuleInput = z.infer<typeof automationRuleSchema>;
