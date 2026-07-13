import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure"
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "chromium-mobile", use: { ...devices["Pixel 7"] } }
  ],
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${port}`,
    env: {
      APP_ORIGIN: baseURL,
      AUDIENCE_RUNTIME_MODE: "fixture",
      GATELM_APPLICATION_ID: "12272f8a-1202-42b9-9df4-51355f38444e",
      GATELM_CONTROL_PLANE_BASE_URL: "https://control.example.test",
      GATELM_CONTROL_PLANE_SESSION_TOKEN: "test-only-control-plane-session-token",
      GATELM_GATEWAY_API_KEY: "test-only-gateway-api-key",
      GATELM_GATEWAY_BASE_URL: "https://gateway.example.test",
      GATELM_GATEWAY_MODEL: "auto",
      GATELM_RATE_LIMIT_PER_MINUTE: "20",
      PRESENTER_SECRET: "test-only-presenter-secret-at-least-32-characters",
      REDIS_BACKEND: "tcp",
      REDIS_URL: "redis://redis.example.test:6379"
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    url: baseURL
  }
});
