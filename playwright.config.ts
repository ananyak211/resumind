import { defineConfig, devices } from "@playwright/test";

/**
 * PRD 19.1 "End-to-end" testing layer. Starts the real Next.js dev server (not a mock) so the
 * test exercises actual routes, actual Supabase auth redirects, and actual Inngest-triggered
 * jobs - see tests/e2e/core-loop.spec.ts's own comment for exactly which parts of this can and
 * can't run without a configured Supabase/Inngest/OpenRouter project.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
