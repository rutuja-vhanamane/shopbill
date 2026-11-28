import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["tests/globalSetup.ts"],
    env: {
      NODE_ENV: "test",
      // tests run against a SEPARATE database and refuse to touch anything not ending in _test
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://shopbill:shopbill@localhost:5432/shopbill_test",
    },
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
