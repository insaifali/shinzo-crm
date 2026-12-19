import { defineConfig } from "prisma/config";
import { testDatabase } from "./database";

// Test branches need the same migrations as development, but never the demo seed.
export default defineConfig({
  schema: "../../prisma/schema.prisma",
  migrations: { path: "../../prisma/migrations" },
  datasource: { url: testDatabase() },
});
