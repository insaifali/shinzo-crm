import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    exclude: ["tests/integration/**", "**/node_modules/**"],
    coverage: {
      provider: "v8",
      include: ["src/core/**", "src/lib/**", "src/server/**"],
      exclude: ["src/generated/**", "**/*.test.ts"],
    },
  },
});
