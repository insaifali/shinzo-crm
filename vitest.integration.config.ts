import { defineConfig } from "vitest/config";
import base from "./vitest.config";

export default defineConfig({
  resolve: base.resolve,
  test: {
    include: ["tests/integration/**/*.test.ts"],
    hookTimeout: 60_000,
    // Remote database round trips can vary with network latency.
    testTimeout: 60_000,
    fileParallelism: false,
  },
});
