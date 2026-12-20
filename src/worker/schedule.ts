import { randomUUID } from "node:crypto";
import { addDays, localDate } from "@/core/business-time";
import { rawDb } from "@/server/db";
import { locked } from "@/server/modules/leads/service";

// Polling more than once per day covers restarts and local date boundaries.
// The same organization lock used by routing serializes multiple worker replicas.
export async function schedule(now: Date) {
  // Worker bootstrap only. Read tenant IDs, then use the scoped transaction.
  const orgs = await rawDb().organization.findMany({
    where: {
      status: "ACTIVE",
      automationRules: {
        some: { enabled: true, trigger: { in: ["contract.nearing_expiry", "schedule.month_end"] } },
      },
    },
    select: { id: true, timezone: true },
  });
  for (const org of orgs) {
    const day = localDate(now, org.timezone);
    await locked(org.id, async (tx) => {
      const rules = await tx.automationRule.findMany({
        where: {
          enabled: true,
          trigger: { in: ["contract.nearing_expiry", "schedule.month_end"] },
        },
        select: { trigger: true },
      });
      const entries: {
        eventType: string;
        aggregateId: string;
        aggregateType: string;
        occurrence: string;
      }[] = [];
      if (
        rules.some((r) => r.trigger === "schedule.month_end") &&
        addDays(day, 1).endsWith("-01")
      ) {
        entries.push({
          eventType: "schedule.month_end",
          aggregateType: "organization",
          aggregateId: org.id,
          occurrence: day,
        });
      }
      if (rules.some((r) => r.trigger === "contract.nearing_expiry")) {
        const contracts = await tx.contract.findMany({
          where: { status: "ACTIVE", expiryDate: { gte: new Date(day) } },
          select: { id: true, expiryDate: true, renewalNoticeDays: true },
        });
        for (const c of contracts) {
          const expiry = c.expiryDate?.toISOString().slice(0, 10);
          if (expiry && expiry <= addDays(day, c.renewalNoticeDays))
            entries.push({
              eventType: "contract.nearing_expiry",
              aggregateType: "contract",
              aggregateId: c.id,
              occurrence: expiry,
            });
        }
      }
      if (!entries.length) return;
      const pending = entries.map(({ occurrence, ...entry }) => ({
        ...entry,
        organizationId: org.id,
        correlationId: randomUUID(),
        causationId: entry.eventType + ":" + entry.aggregateId + ":" + occurrence,
        payload: {},
      }));
      const previous = await tx.outboxEvent.findMany({
        where: { causationId: { in: pending.map((p) => p.causationId) } },
        select: { causationId: true },
      });
      const done = new Set(previous.map((p) => p.causationId));
      const data = pending.filter((p) => !done.has(p.causationId));
      if (data.length) await tx.outboxEvent.createMany({ data });
    });
  }
}
