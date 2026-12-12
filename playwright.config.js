import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "test",
  testMatch: /(?:vercel-)?browser\.spec\.js/,
  workers: 1,
  use: {
    baseURL: process.env.YAHTZEE_TEST_URL || "http://127.0.0.1:4020",
    headless: true,
    launchOptions: process.env.YAHTZEE_CHROMIUM_PATH
      ? { executablePath: process.env.YAHTZEE_CHROMIUM_PATH }
      : {},
  },
  reporter: "list",
});
