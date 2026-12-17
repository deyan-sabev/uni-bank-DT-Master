const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 40000,
  expect: { timeout: 10000 },
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1366, height: 900 },
  },
});
