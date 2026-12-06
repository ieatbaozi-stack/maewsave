import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockConsumeRateLimit = vi.fn();
const mockConsumeInviteCodeAtomically = vi.fn();
const mockGetDb = vi.fn(() => ({}));

vi.mock("@/db", () => ({
  getDb: () => mockGetDb(),
}));

vi.mock("@/services/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/services/invitations", () => ({
  consumeInviteCodeAtomically: (...args: unknown[]) => mockConsumeInviteCodeAtomically(...args),
  isInviteCodeCurrentlyValid: vi.fn(),
  isSuperAdmin: vi.fn(),
}));

import * as schema from "@/db/schema";
import { getAuth, resetAuthCache } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";
import { resetServerEnvCache } from "@/lib/env";

const TEST_ENV: Record<string, string> = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/maewsave_test",
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  BETTER_AUTH_URL: "https://app.example.test",
  GOOGLE_CLIENT_ID: "test-google-client-id",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  EMAIL_TRANSPORT: "log",
  WEBAUTHN_RP_ID: "app.example.test",
  WEBAUTHN_ORIGIN: "https://app.example.test",
};

describe("Better Auth passkey integration", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(process.env, TEST_ENV);
    resetServerEnvCache();
    resetAuthCache();
    mockConsumeRateLimit.mockResolvedValue({
      allowed: true,
      count: 1,
      retryAfterSec: 600,
      resetAt: new Date(Date.now() + 600_000),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
    resetServerEnvCache();
    resetAuthCache();
  });

  it("wires passkey plugin, drizzle schema, disabled paths, and disables in-memory rate limit", async () => {
    expect(schema.passkey).toBeDefined();

    const auth = getAuth();
    const ctx = await auth.$context;

    expect(ctx.options.rateLimit?.enabled).toBe(false);
    expect(ctx.options.disabledPaths).toContain("/sign-up/email");
    expect(ctx.options.disabledPaths).toContain("/sign-in/email");
    expect(auth.options.plugins.some((plugin) => plugin.id === "passkey")).toBe(true);
    expect(auth.options.plugins.some((plugin) => plugin.id === "invite-otp")).toBe(true);

    const passkeyPlugin = auth.options.plugins.find((plugin) => plugin.id === "passkey");
    expect(passkeyPlugin && "options" in passkeyPlugin ? passkeyPlugin.options : null).toMatchObject({
      rpName: "maewsave",
      rpID: "app.example.test",
      origin: ["https://app.example.test"],
      registration: { requireSession: true },
    });
  });

  it("enforces DB-backed rate limits on /passkey/* routes with 429 and X-Retry-After", async () => {
    const auth = getAuth();

    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      count: 21,
      retryAfterSec: 420,
      resetAt: new Date(Date.now() + 420_000),
    });

    const response = await auth.handler(
      new Request("https://app.example.test/api/auth/passkey/generate-authenticate-options", {
        method: "GET",
        headers: {
          "x-real-ip": "198.51.100.10",
        },
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("X-Retry-After")).toBe("420");
    expect(response.headers.get("Retry-After")).toBe("420");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(mockConsumeRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        key: expect.stringMatching(/^passkey:auth:ip:/),
        max: 20,
        windowSec: 600,
      }),
    );
  });

  it("enforces registration and mutation rate-limit scopes and rejects unauthenticated protected passkey routes", async () => {
    const auth = getAuth();

    const listRes = await auth.handler(
      new Request("https://app.example.test/api/auth/passkey/list-user-passkeys", {
        method: "GET",
        headers: { "x-real-ip": "198.51.100.11" },
      }),
    );
    expect(listRes.status).toBe(401);
    expect(mockConsumeRateLimit).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        key: expect.stringMatching(/^passkey:mut:ip:/),
      }),
    );

    const regGetRes = await auth.handler(
      new Request("https://app.example.test/api/auth/passkey/generate-register-options", {
        method: "GET",
        headers: { "x-real-ip": "198.51.100.12" },
      }),
    );
    expect(regGetRes.status).toBe(401);
    expect(mockConsumeRateLimit).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        key: expect.stringMatching(/^passkey:reg:ip:/),
      }),
    );

    const regPostRes = await auth.handler(
      new Request("https://app.example.test/api/auth/passkey/generate-register-options", {
        method: "POST",
        headers: {
          "x-real-ip": "198.51.100.12",
          origin: "https://app.example.test",
        },
      }),
    );
    expect(regPostRes.status).not.toBe(200);
    expect(regPostRes.ok).toBe(false);
  });

  it("rejects untrusted Origin on state-changing auth and passkey POST requests", async () => {
    vi.stubEnv("NODE_ENV", "development");
    resetServerEnvCache();
    resetAuthCache();
    const auth = getAuth();

    const otpCsrfRes = await auth.handler(
      new Request("https://app.example.test/api/auth/otp/request", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://untrusted.example",
          "x-real-ip": "198.51.100.13",
        },
        body: JSON.stringify({ email: "probe@example.com" }),
      }),
    );
    expect(otpCsrfRes.status).toBe(403);

    const passkeyCsrfRes = await auth.handler(
      new Request("https://app.example.test/api/auth/passkey/verify-authentication", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://untrusted.example",
          cookie: "better-auth-passkey=probe-cookie",
          "x-real-ip": "198.51.100.13",
        },
        body: JSON.stringify({ response: {} }),
      }),
    );

    expect(passkeyCsrfRes.ok).toBe(false);
    expect(passkeyCsrfRes.status).toBe(403);
  });

  it("preserves Invite-Only user.create.before hook alongside passkey plugin", async () => {
    const auth = getAuth();
    const createBefore = auth.options.databaseHooks?.user?.create?.before;
    expect(typeof createBefore).toBe("function");

    mockConsumeInviteCodeAtomically.mockResolvedValueOnce(null);

    await expect(
      createBefore?.(
        {
          id: "u-new",
          email: "newuser@example.com",
          emailVerified: true,
          name: "New User",
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        null,
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      body: { code: "INVITE_REQUIRED" },
    });
  });

  it("exposes passkey client actions and hooks on authClient", () => {
    expect(typeof authClient.signIn.passkey).toBe("function");
    expect(typeof authClient.passkey.addPasskey).toBe("function");
    expect(typeof authClient.passkey.deletePasskey).toBe("function");
    expect(typeof authClient.passkey.updatePasskey).toBe("function");
    expect(typeof authClient.useListPasskeys).toBe("function");
  });
});
