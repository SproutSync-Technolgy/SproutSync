import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  expect: { timeout: 15000 },
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    channel: process.platform === "win32" ? "msedge" : undefined,
    trace: "retain-on-failure",
  },
  webServer: [
    { cwd: ".", port: 4173 },
    { cwd: "../admin", port: 4175 },
  ].map(({cwd, port}) => ({
    cwd,
    command: `node ../../node_modules/vite/bin/vite.js ${process.env.SPROUTSYNC_TEST_BUILD === "1" ? "preview" : ""} --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 90000,
  })),
});
