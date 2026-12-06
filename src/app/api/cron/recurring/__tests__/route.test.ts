import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetServerEnv = vi.fn();
const mockProcessDailyRecurringCron = vi.fn();

vi.mock("@/db", () => ({
  getDb: () => ({}),
}));

vi.mock("@/lib/env", () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

vi.mock("@/services/recurring", () => ({
  processDailyRecurringCron: (...args: unknown[]) =>
    mockProcessDailyRecurringCron(...args),
}));

import { GET } from "@/app/api/cron/recurring/route";

const TEST_CRON_TOKEN = "abcdefghij".repeat(4);

describe("GET /api/cron/recurring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerEnv.mockReturnValue({ CRON_SECRET: TEST_CRON_TOKEN });
  });

  it("returns 401 when Authorization Bearer secret is missing, unset, or wrong", async () => {
    const noAuth = await GET(new Request("https://app.example.test/api/cron/recurring"));
    expect(noAuth.status).toBe(401);
    expect(noAuth.headers.get("Cache-Control")).toBe("no-store, private");

    const wrongAuth = await GET(
      new Request("https://app.example.test/api/cron/recurring", {
        headers: { Authorization: "Bearer wrong-token" },
      }),
    );
    expect(wrongAuth.status).toBe(401);

    mockGetServerEnv.mockReturnValueOnce({ CRON_SECRET: undefined });
    const unsetSecret = await GET(
      new Request("https://app.example.test/api/cron/recurring", {
        headers: { Authorization: `Bearer ${TEST_CRON_TOKEN}` },
      }),
    );
    expect(unsetSecret.status).toBe(401);
    expect(mockProcessDailyRecurringCron).not.toHaveBeenCalled();
  });

  it("executes daily recurring cron and returns summary with no-store header", async () => {
    const summary = {
      todayIso: "2026-12-06",
      autoChargeDueFound: 2,
      autoChargeCreated: 2,
      autoChargeSkipped: 0,
      manualRemindersMatched: 1,
      manualRemindersSent: 1,
      manualRemindersSkipped: 0,
      pushNotificationsDelivered: 1,
      pushSubscriptionsRemoved: 0,
      pushConfigured: true,
    };
    mockProcessDailyRecurringCron.mockResolvedValueOnce(summary);

    const res = await GET(
      new Request("https://app.example.test/api/cron/recurring", {
        headers: { Authorization: `Bearer ${TEST_CRON_TOKEN}` },
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
    await expect(res.json()).resolves.toEqual({
      ok: true,
      summary,
    });
  });

  it("returns 500 INTERNAL_ERROR with no-store header when cron execution throws", async () => {
    mockProcessDailyRecurringCron.mockRejectedValueOnce(new Error("db failure"));

    const res = await GET(
      new Request("https://app.example.test/api/cron/recurring", {
        headers: { Authorization: `Bearer ${TEST_CRON_TOKEN}` },
      }),
    );

    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("no-store, private");
    await expect(res.json()).resolves.toEqual({ error: "INTERNAL_ERROR" });
  });
});
