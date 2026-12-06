import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";

if (existsSync(".env.local")) {
  dotenv.config({ path: ".env.local", quiet: true });
}

const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL?.trim();
const baseURL =
  externalBaseUrl && externalBaseUrl.length > 0
    ? externalBaseUrl
    : "http://localhost:3098";

const runtimeAuthSecret =
  process.env.BETTER_AUTH_SECRET?.trim() ||
  crypto.randomBytes(32).toString("hex");
process.env.BETTER_AUTH_SECRET = runtimeAuthSecret;

function collectStringEnv(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

const iphone15 = devices["iPhone 15"];

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "iphone-15-chromium",
      use: {
        ...iphone15,
        browserName: "chromium",
        defaultBrowserType: "chromium",
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: "npm run start -- -p 3098",
        url: "http://localhost:3098/sign-in",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          ...collectStringEnv(),
          NODE_ENV: "test",
          BETTER_AUTH_SECRET: runtimeAuthSecret,
          BETTER_AUTH_URL: "http://localhost:3098",
          WEBAUTHN_RP_ID: "localhost",
          WEBAUTHN_ORIGIN: "http://localhost:3098",
        },
      },
});
