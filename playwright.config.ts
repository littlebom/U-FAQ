import { defineConfig } from "@playwright/test";

const PORT = 3011;

/** One environment for the E2E web server and worker: the throwaway database, Redis db 14, Mailpit. Never the dev data. */
export const E2E_ENV: Record<string, string> = {
  DATABASE_URL: process.env.UFAQ_TEST_DATABASE_URL ?? "postgresql://ufaq:ufaq@localhost:5432/ufaq_test",
  REDIS_URL: "redis://127.0.0.1:6380/14",
  APP_URL: `http://localhost:${PORT}`,
  BETTER_AUTH_SECRET: "e2e-only-secret-0123456789abcdef0123456",
  ENTRA_TENANT_ID: "",
  ENTRA_CLIENT_ID: "",
  ENTRA_CLIENT_SECRET: "",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1026",
  SMTP_USER: "",
  SMTP_PASS: "",
  MAIL_FROM: "U-FAQ E2E <e2e@localhost>",
  AI_PROVIDER: "fake",
  NEXT_DIST_DIR: ".next-e2e",
  UPLOAD_DIR: ".local-services/uploads-e2e",
};

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: E2E_ENV,
  },
});
