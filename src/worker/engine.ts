import { z } from "zod";
import { actionKey, canCascade, MAX_ATTEMPTS, retryDelayMs } from "@/core/automation";
import { tenantDb } from "@/server/db";
import { locked } from "@/server/modules/leads/service";
import { matches, parseRule } from "@/server/modules/automation/rules";
import { businessDate, state } from "./state";
import { Review, apply } from "./effects";

export const address = z.strictObject({ org: z.uuid(), eventId: z.uuid() });
export const job = address.extend({ ruleId: z.uuid(), version: z.number().int().positive() });
type Job = z.infer<typeof job>;
export function backoff(attempts: number) {
  const base = retryDelayMs(attempts - 1);
  return Math.min(3600000, base + Math.floor((Math.random() * base) / 5));
}
function triggers(type: string) {
  if (type === "lead.created") return [type, "lead.untouched"];
  if (type === "quote.sent") return [type, "quote.follow_up_due"];
  if (type === "conversation.inquiry") return ["inquiry.received", "message.received"];
  return [type];
}
export async function dispatch(raw: unknown, enqueue: (j: Job, delay: number) => Promise<void>) {
  const { org, eventId } = address.parse(raw);
  const db = tenantDb(org);
  const e = await db.outboxEvent.findFirst({ where: { id: eventId } });
  if (!e || !canCascade(e.depth)) return;
  if (e.eventType === "automation.retry") {
    const run = await db.automationRun.findFirst({
      where: { id: e.aggregateId, status: "PENDING" },
    });
    if (run)
      await enqueue({ org, eventId: run.eventId, ruleId: run.ruleId, version: run.ruleVersion }, 0);
    return;
  }
  const rules = await db.automationRule.findMany({
    where: {
      trigger: { in: triggers(e.eventType) },
      enabled: true,
      updatedAt: { lte: e.createdAt },
    },
  });
  for (const rule of rules) {
    let due: Date | null = null;
    if (rule.trigger === "lead.untouched" && e.eventType === "lead.created") {
      due =
        (
          await db.task.findFirst({
            where: {
              leadId: e.aggregateId,
              occurrenceKey: "respond:" + e.aggregateId,
              status: "OPEN",
            },
          })
        )?.dueAt ?? null;
      if (!due) continue;
    }
    if (rule.trigger === "quote.follow_up_due" && e.eventType === "quote.sent")
      due = await businessDate(db, org, e.createdAt);
    await enqueue(
      { org, eventId, ruleId: rule.id, version: rule.version },
      Math.max(0, (due?.getTime() ?? 0) - Date.now()),
    );
  }
}

export async function executeJob(raw: unknown, attempt = 1) {
  const { org, ruleId, eventId, version } = job.parse(raw);
  const db = tenantDb(org);
  const event = await db.outboxEvent.findFirst({ where: { id: eventId } });
  if (!event || !canCascade(event.depth)) return;
  for (let i = 0; i < 10; i++) {
    const key = actionKey(ruleId, version, eventId, i);
    const data = {
      organizationId: org,
      ruleId,
      ruleVersion: version,
      eventId,
      actionKey: key,
      correlationId: event.correlationId,
      depth: event.depth,
    };
    try {
      const more = await locked(org, async (tx) => {
        const row = await tx.automationRule.findFirst({
          where: {
            id: ruleId,
            version,
            enabled: true,
            trigger: { in: triggers(event.eventType) },
            updatedAt: { lte: event.createdAt },
          },
        });
        if (!row) return false;
        const parsed = parseRule(row);
        if (!parsed.success) throw new Review("INVALID_RULE");
        const rule = parsed.data,
          a = rule.actions[i];
        if (!a) return false;
        const run = await tx.automationRun.findFirst({ where: { actionKey: key } });
        if (run?.status === "NEEDS_REVIEW") return false;
        if (run?.status === "SUCCEEDED" || run?.status === "SKIPPED")
          return i + 1 < rule.actions.length;
        const snapshot = await state(tx, event, rule.trigger);
        const matched = snapshot && matches(rule.conditions, snapshot.facts);
        const executed = matched && (await apply(tx, event, snapshot, a, key));
        const result = {
          status: executed ? ("SUCCEEDED" as const) : ("SKIPPED" as const),
          finishedAt: new Date(),
          errorCode: null,
        };
        await tx.automationRun.upsert({
          where: { actionKey: key },
          create: { ...data, ...result },
          update: result,
        });
        return i + 1 < rule.actions.length;
      });
      if (!more) return;
    } catch (error) {
      const permanent = error instanceof Review;
      const review = permanent || attempt >= MAX_ATTEMPTS;
      const failure = {
        status: review ? ("NEEDS_REVIEW" as const) : ("FAILED" as const),
        errorCode: permanent ? error.message : "TRANSIENT",
        retryCount: attempt,
        finishedAt: new Date(),
      };
      await db.$transaction(async (tx) => {
        await tx.automationRun.createMany({
          data: [{ ...data, ...failure }],
          skipDuplicates: true,
        });
        await tx.automationRun.updateMany({
          where: { actionKey: key, status: { in: ["FAILED", "PENDING"] } },
          data: failure,
        });
      });
      if (!review) throw new Error("Retry automation action");
      return;
    }
  }
}
