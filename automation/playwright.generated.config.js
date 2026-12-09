// Playwright config for AI-generated, human-approved test scripts.
// The runner writes approved scripts into ./tests/generated before invoking this.
const { defineConfig } = require("@playwright/test");

const resultsFile =
  process.env.PLAYWRIGHT_JSON_OUTPUT || "test-results/results.json";

module.exports = defineConfig({
  testDir: "./tests/generated",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [["json", { outputFile: resultsFile }]],
  outputDir: "test-results/artifacts",
  use: {
    baseURL: process.env.DEMO_APP_URL || "http://localhost:5174",
    headless: true,
    screenshot: "only-on-failure",
    trace: "off",
  },
});
