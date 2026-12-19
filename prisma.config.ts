// Prisma CLI configuration (migrations, seed, studio).
// The app itself connects through src/server/db.ts using DATABASE_URL (pooled).
// Migrations use DIRECT_DATABASE_URL (unpooled) because poolers break migrations.
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Empty until Phase 1. `prisma generate` works without it; migrate/seed need it.
    url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL || "",
  },
});
