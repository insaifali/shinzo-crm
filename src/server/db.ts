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
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaConstructor?: typeof PrismaClient;
};

export function rawDb(): PrismaClient {
  // Hot reload keeps globalThis alive even when Prisma regenerates a new schema.
  const cached = globalForPrisma.prisma;
  if (cached && globalForPrisma.prismaConstructor === PrismaClient) return cached;
  if (cached) void cached.$disconnect();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local (see Phase 1 in docs/PROMPTS.md).",
    );
  }
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    // Prisma diagnostics can contain webhook keys and user input. Use sanitized service errors.
    log: [],
  });
  globalForPrisma.prisma = client;
  globalForPrisma.prismaConstructor = PrismaClient;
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
