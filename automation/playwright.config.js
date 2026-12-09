// Default Playwright config for hand-written UI tests against the demo app.
// API tests have their own config (playwright.api.config.js) and generated
// AI scripts run through playwright.generated.config.js via the runner, so
// both are excluded here to avoid accidental double-runs.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests",
  testIgnore: ["**/api/**", "**/generated/**"],

  fullyParallel: false,

  reporter: "list",

  use: {
    baseURL: process.env.DEMO_APP_URL || "http://localhost:5174",
  },
});
