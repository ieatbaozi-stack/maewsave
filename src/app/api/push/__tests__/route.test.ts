import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/auth-guard";
import { FinanceServiceError } from "@/services/wallets";

const mockRequireSession = vi.fn();
const mockConsumeRateLimit = vi.fn();
const mockGetPushStatus = vi.fn();
const mockUpsertPushSubscription = vi.fn();
const mockDeletePushSubscription = vi.fn();
const mockSendTestPushToUser = vi.fn();

vi.mock("@/db", () => ({
  getDb: () => ({}),
}));

vi.mock("@/lib/env", () => ({
  getServerEnv: () => ({
    BETTER_AUTH_URL: "http://localhost:3000",
  }),
}));

vi.mock("@/services/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => mockConsumeRateLimit(...args),
}));

vi.mock("@/lib/auth-guard", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth-guard")>(
    "@/lib/auth-guard",
  );
  return {
    ...actual,
    requireAuthorizedSession: (...args: unknown[]) => mockRequireSession(...args),
  };
});

vi.mock("@/services/push", () => ({
  getPushStatus: (...args: unknown[]) => mockGetPushStatus(...args),
  upsertPushSubscription: (...args: unknown[]) => mockUpsertPushSubscription(...args),
  deletePushSubscription: (...args: unknown[]) => mockDeletePushSubscription(...args),
  sendTestPushToUser: (...args: unknown[]) => mockSendTestPushToUser(...args),
}));

import { DELETE, GET, POST } from "../subscribe/route";
import { POST as TEST_PUSH } from "../test/route";

const AUTH_SESSION = {
  userId: "user-1",
  email: "owner@example.com",
  name: "Owner",
  image: null,
};

const VALID_SUB = {
  endpoint: "https://web.push.apple.com/Q/DeviceToken123",
  keys: {
    p256dh: Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 0x42)]).toString(
      "base64url",
    ),
    auth: Buffer.alloc(16, 0x41).toString("base64url"),
  },
};

describe("/api/push routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSec: 0 });
  });

  it("blocks unauthenticated GET /api/push/subscribe with 401 and returns status when authenticated", async () => {
    mockRequireSession.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await GET(new Request("http://localhost:3000/api/push/subscribe"));
    expect(unauth.status).toBe(401);

    mockRequireSession.mockResolvedValue(AUTH_SESSION);
    mockGetPushStatus.mockResolvedValueOnce({
      configured: true,
      vapidPublicKey: "BPublicKey",
      subscriptionCount: 1,
      hasSubscription: true,
    });

    const ok = await GET(new Request("http://localhost:3000/api/push/subscribe"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store, private");
    await expect(ok.json()).resolves.toEqual({
      status: {
        configured: true,
        vapidPublicKey: "BPublicKey",
        subscriptionCount: 1,
        hasSubscription: true,
      },
    });
  });

  it("rejects SSRF push endpoints and cross-origin mutations, and saves/deletes valid subscriptions", async () => {
    mockRequireSession.mockResolvedValue(AUTH_SESSION);

    const csrfRes = await POST(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example.test",
        },
        body: JSON.stringify(VALID_SUB),
      }),
    );
    expect(csrfRes.status).toBe(403);

    const ssrfRes = await POST(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          ...VALID_SUB,
          endpoint: "https://169.254.169.254/latest/meta-data",
        }),
      }),
    );
    expect(ssrfRes.status).toBe(400);
    expect(mockUpsertPushSubscription).not.toHaveBeenCalled();

    const badDomainRes = await POST(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          ...VALID_SUB,
          endpoint: "https://example.com/push",
        }),
      }),
    );
    expect(badDomainRes.status).toBe(400);

    const badKeyRes = await POST(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          ...VALID_SUB,
          keys: {
            p256dh: Buffer.concat([Buffer.from([0x02]), Buffer.alloc(64, 1)]).toString(
              "base64url",
            ),
            auth: VALID_SUB.keys.auth,
          },
        }),
      }),
    );
    expect(badKeyRes.status).toBe(400);

    mockUpsertPushSubscription.mockResolvedValueOnce({
      id: "sub-1",
      createdAt: "2026-12-06T00:00:00.000Z",
    });
    const savedRes = await POST(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(VALID_SUB),
      }),
    );
    expect(savedRes.status).toBe(201);

    mockDeletePushSubscription.mockResolvedValueOnce({ deleted: true });
    const delRes = await DELETE(
      new Request("http://localhost:3000/api/push/subscribe", {
        method: "DELETE",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ endpoint: VALID_SUB.endpoint }),
      }),
    );
    expect(delRes.status).toBe(200);
  });

  it("enforces rate limit and error mapping on POST /api/push/test", async () => {
    mockRequireSession.mockResolvedValue(AUTH_SESSION);

    mockSendTestPushToUser.mockRejectedValueOnce(
      new FinanceServiceError("PUSH_NOT_CONFIGURED", "Not configured", 503),
    );
    const unconfigured = await TEST_PUSH(
      new Request("http://localhost:3000/api/push/test", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(unconfigured.status).toBe(503);

    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      retryAfterSec: 120,
    });
    const limited = await TEST_PUSH(
      new Request("http://localhost:3000/api/push/test", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("x-retry-after")).toBe("120");

    mockSendTestPushToUser.mockResolvedValueOnce({
      configured: true,
      attempted: 1,
      sent: 1,
      removed: 0,
      failed: 0,
    });
    const ok = await TEST_PUSH(
      new Request("http://localhost:3000/api/push/test", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(ok.status).toBe(200);
  });
});
