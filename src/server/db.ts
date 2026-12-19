import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { scopeArgs, TENANT_MODELS } from "./tenant-scope";

/**
 * Database access.
 *  - Feature code uses tenantDb(ctx.organizationId) — queries are forced into the active organization.
 *  - rawDb() is ONLY for tenancy bootstrap (finding a user's memberships), webhooks resolving their
 *    integration, and background jobs that then switch to tenantDb(). Every rawDb() use needs a comment.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export function rawDb(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local (see Phase 1 in docs/PROMPTS.md).",
    );
  }
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
  globalForPrisma.prisma = client;
  return client;
}

export function tenantDb(organizationId: string) {
  return rawDb().$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          return query(
            scopeArgs(
              model,
              operation,
              args as Record<string, unknown>,
              organizationId,
            ) as typeof args,
          );
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof tenantDb>;
