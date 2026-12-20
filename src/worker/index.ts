import { schedule } from "./schedule";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { setTimeout as pause } from "node:timers/promises";
import { readPlatformSetting } from "@/server/settings";
import { rawDb } from "@/server/db";
import { MAX_ATTEMPTS, actionKey } from "@/core/automation";
import { backoff, dispatch, executeJob } from "./engine";

async function publish(queue: Queue) {
  // Cross-tenant worker bootstrap only. The processor reloads each event through tenantDb.
  return rawDb().$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string; organizationId: string }[]
      >`SELECT id,"organizationId" FROM outbox_events WHERE "publishedAt" IS NULL ORDER BY "createdAt",id LIMIT 25 FOR UPDATE SKIP LOCKED`;
      if (!rows.length) return false;
      await queue.addBulk(
        rows.map((r) => ({
          name: "event",
          data: { org: r.organizationId, eventId: r.id },
          opts: { jobId: r.id },
        })),
      );
      await tx.outboxEvent.updateMany({
        where: { id: { in: rows.map((r) => r.id) }, publishedAt: null },
        data: { publishedAt: new Date(), attempts: { increment: 1 } },
      });
      return rows.length === 25;
    },
    { timeout: 30000, maxWait: 15000 },
  );
}
async function main() {
  const url = await readPlatformSetting("redis.url");
  if (!url) {
    console.warn(
      "Background jobs paused. Save a rediss:// URL in Settings → Platform → Background jobs, then restart the worker.",
    );
    return;
  }
  const config = new URL(url);
  if (config.protocol !== "rediss:" || config.search || !config.hostname.endsWith(".upstash.io"))
    throw new Error("Invalid Upstash endpoint");
  if (process.argv.includes("--check")) {
    process.stdout.write("Redis endpoint configured. No jobs started.\n");
    return;
  }
  const connection = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 10000 });
  const consumer = connection.duplicate({ maxRetriesPerRequest: null });
  const warn = () =>
    console.error("Background jobs unavailable. Check Redis and database connectivity.");
  connection.on("error", warn);
  consumer.on("error", warn);
  const queue = new Queue("shinzo", {
    connection,
    defaultJobOptions: {
      attempts: MAX_ATTEMPTS,
      backoff: { type: "shinzo" },
      removeOnComplete: 1000,
      removeOnFail: 1000,
    },
  });
  queue.on("error", warn);
  const worker = new Worker(
    "shinzo",
    async (j) => {
      try {
        if (j.name === "event")
          await dispatch(j.data, async (data, delay) => {
            await queue.add("rule", data, {
              delay,
              jobId: actionKey(data.ruleId, data.version, j.data.eventId, 0),
            });
          });
        else if (j.name === "rule") await executeJob(j.data, j.attemptsMade + 1);
      } catch {
        throw new Error("Background job failed");
      }
    },
    { connection: consumer, settings: { backoffStrategy: backoff } },
  );
  worker.on("error", warn);
  worker.on("failed", () => console.warn("Job failed. Check automation run history."));
  let stopping = false;
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      stopping = true;
    });
  await worker.waitUntilReady();
  process.stdout.write("Shinzo background worker ready.\n");
  let nextScan = 0;
  while (!stopping) {
    if (Date.now() >= nextScan) {
      nextScan = Date.now() + 900000;
      try {
        await schedule(new Date());
      } catch {
        console.warn("Calendar scan failed. Retrying in 15 minutes.");
      }
    }
    try {
      if (await publish(queue)) continue;
    } catch {
      warn();
    }
    await pause(5000);
  }
  await worker.close();
  await queue.close();
  connection.disconnect();
  consumer.disconnect();
}
// Worker lifecycle owns the database pool.
main()
  .then(() => rawDb().$disconnect())
  .catch(() => {
    console.error(
      "Worker startup failed. Check database access and the encrypted Upstash Redis setting.",
    );
    process.exit(1);
  });
