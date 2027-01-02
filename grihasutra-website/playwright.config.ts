import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 120000,
  use: {
    baseURL: "http://localhost:3210",
    channel: process.env.PW_CHANNEL || "chrome",
    reducedMotion: "reduce",
  },
  webServer: {
    command: "npm run start -- -p 3210",
    url: "http://localhost:3210",
    reuseExistingServer: true,
    timeout: 90000,
  },
});
