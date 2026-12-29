import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3197";

// Workers load the configuration again, so pass the test credentials to them via the environment.
if (process.env.TEST_WORKER_INDEX === undefined) {
  const directory = mkdtempSync(join(tmpdir(), "gm-rental-e2e-"));
  process.env.GM_E2E_PASSWORD = randomBytes(32).toString("hex");
  process.env.GM_E2E_DB = join(directory, "test.db");
  process.once("exit", () => rmSync(directory, { recursive: true, force: true }));
}
if (!process.env.GM_E2E_DB || !process.env.GM_E2E_PASSWORD) {
  throw new Error("Missing isolated test environment");
}

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL,
    channel: "chrome",
    serviceWorkers: "block",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3197",
    url: baseURL,
    reuseExistingServer: false,
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      VERCEL: "",
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
      GM_WHATSAPP_TOKEN: "",
      GM_WHATSAPP_TEMPLATE_ENQUIRY: "",
      GM_LOCAL_DB: process.env.GM_E2E_DB,
      GM_LOCAL_ADMIN_PASSWORD: process.env.GM_E2E_PASSWORD,
    },
  },
});
