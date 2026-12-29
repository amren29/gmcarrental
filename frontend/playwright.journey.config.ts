import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

// Give the entire journey a fresh, empty ledger and a separate lookup allowance.
export default defineConfig({ ...config, testDir: "./tests/qc", timeout: 105_000 });
