import { defineConfig, devices } from "@playwright/test";

/** À lancer avec `npm run test:e2e` : construit l'application, démarre les émulateurs, puis les parcours. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 3,
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4173", locale: "fr-FR", timezoneId: "Europe/Paris", actionTimeout: 15_000 },
  webServer: { command: "npx vite preview --outDir dist-e2e --host 127.0.0.1 --port 4173 --strictPort", url: "http://127.0.0.1:4173", reuseExistingServer: true },
  projects: [
    { name: "ordinateur", testIgnore: /mobile/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "telephone", testMatch: /mobile/, use: { ...devices["iPhone 15"], defaultBrowserType: "chromium" } },
  ],
});
