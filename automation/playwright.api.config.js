// Playwright config for black-box API tests against Supabase.
// No browser is launched; tests use fetch against the live REST API.
const { defineConfig } = require("@playwright/test");

const resultsFile =
  process.env.PLAYWRIGHT_JSON_OUTPUT || "test-results/api-results.json";

module.exports = defineConfig({
  testDir: "./tests/api",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [["list"], ["json", { outputFile: resultsFile }]],
  use: {
    trace: "off",
  },
});
