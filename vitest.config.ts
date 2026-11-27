import { defineConfig } from "vitest/config";
import path from "node:path";
import os from "node:os";

// banco de testes no PostgreSQL local (usuário do sistema operacional, sem senha)
const TEST_DB = process.env.TEST_DATABASE_URL || `postgresql://${os.userInfo().username}@localhost:5432/jett_test`;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/stubs/server-only.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    pool: "forks",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    globalSetup: ["tests/global-setup.ts"],
    env: { DATABASE_URL: TEST_DB, DIRECT_URL: TEST_DB, SESSION_SECRET: "test-secret-test-secret-test-secret-123456", APP_TIMEZONE: "America/Sao_Paulo" },
  },
});
