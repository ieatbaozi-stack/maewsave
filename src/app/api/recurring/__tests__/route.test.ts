import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/auth-guard";
import { FinanceServiceError } from "@/services/wallets";

const mockRequireSession = vi.fn();
const mockConsumeRateLimit = vi.fn();
const mockListRecurringRules = vi.fn();
const mockGetBillsOverview = vi.fn();
const mockCreateRecurringRule = vi.fn();
const mockUpdateRecurringRule = vi.fn();
const mockDeleteRecurringRule = vi.fn();
const mockMarkRecurringBillPaid = vi.fn();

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

vi.mock("@/services/recurring", () => ({
  listRecurringRules: (...args: unknown[]) => mockListRecurringRules(...args),
  getBillsOverview: (...args: unknown[]) => mockGetBillsOverview(...args),
  createRecurringRule: (...args: unknown[]) => mockCreateRecurringRule(...args),
  updateRecurringRule: (...args: unknown[]) => mockUpdateRecurringRule(...args),
  deleteRecurringRule: (...args: unknown[]) => mockDeleteRecurringRule(...args),
  markRecurringBillPaid: (...args: unknown[]) => mockMarkRecurringBillPaid(...args),
}));

import { GET, POST } from "../route";
import { DELETE, PATCH } from "../[id]/route";
import { POST as MARK_PAID } from "../[id]/mark-paid/route";

const WALLET_A = "11111111-1111-4111-8111-111111111111";
const RULE_ID = "55555555-5555-4555-8555-555555555555";

const AUTH_SESSION = {
  userId: "user-1",
  email: "owner@example.com",
  name: "Owner",
  image: null,
};

describe("/api/recurring routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSec: 0 });
  });

  it("blocks unauthenticated requests with 401", async () => {
    mockRequireSession.mockRejectedValueOnce(new UnauthorizedError());
    const res = await GET(new Request("http://localhost:3000/api/recurring"));
    expect(res.status).toBe(401);
  });

  it("serves GET ?overview=1 and rejects invalid ?overview param with 400", async () => {
    mockRequireSession.mockResolvedValue(AUTH_SESSION);
    mockGetBillsOverview.mockResolvedValueOnce({
      referenceDateIso: "2026-12-06",
      rules: [],
      upcomingManualBills: [],
      wallets: [],
      categories: [],
    });

    const bad = await GET(
      new Request("http://localhost:3000/api/recurring?overview=yes"),
    );
    expect(bad.status).toBe(400);

    const ok = await GET(
      new Request("http://localhost:3000/api/recurring?overview=1"),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store, private");
    expect(mockGetBillsOverview).toHaveBeenCalledWith({}, "user-1");
  });

  it("enforces CSRF and Zod validation on POST /api/recurring", async () => {
    mockRequireSession.mockResolvedValue(AUTH_SESSION);

    const csrfRes = await POST(
      new Request("http://localhost:3000/api/recurring", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example.test",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(csrfRes.status).toBe(403);

    const badPayload = await POST(
      new Request("http://localhost:3000/api/recurring", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          title: "Bad Rule",
          amountSatang: 100.5,
          walletId: WALLET_A,
          frequency: "MONTHLY",
          billingDay: 10,
          actionType: "AUTO_CHARGE",
        }),
      }),
    );
    expect(badPayload.status).toBe(400);

    mockCreateRecurringRule.mockResolvedValueOnce({
      id: RULE_ID,
      title: "Streaming Sub",
      amountSatang: 39_900,
      walletId: WALLET_A,
      categoryId: null,
      frequency: "MONTHLY",
      billingDay: 10,
      billingMonth: null,
      actionType: "AUTO_CHARGE",
      nextRunDate: "2026-12-10",
      lastRemindedDate: null,
      isActive: true,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    });

    const created = await POST(
      new Request("http://localhost:3000/api/recurring", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          title: "Streaming Sub",
          amountSatang: 39_900,
          walletId: WALLET_A,
          frequency: "MONTHLY",
          billingDay: 10,
          actionType: "AUTO_CHARGE",
        }),
      }),
    );
    expect(created.status).toBe(201);
  });

  it("handles PATCH, DELETE, and POST /mark-paid including 409 CONFLICT", async () => {
    mockRequireSession.mockResolvedValue(AUTH_SESSION);

    const badUuid = await PATCH(
      new Request("http://localhost:3000/api/recurring/not-a-uuid", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ amountSatang: 45_000 }),
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(badUuid.status).toBe(400);

    mockDeleteRecurringRule.mockRejectedValueOnce(
      new FinanceServiceError("NOT_FOUND", "Not found", 404),
    );
    const del404 = await DELETE(
      new Request(`http://localhost:3000/api/recurring/${RULE_ID}`, {
        method: "DELETE",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ id: RULE_ID }) },
    );
    expect(del404.status).toBe(404);

    // 1-tap mark-paid with empty body succeeds
    mockMarkRecurringBillPaid.mockResolvedValueOnce({
      rule: { id: RULE_ID, nextRunDate: "2027-01-06" },
      transaction: { id: "tx-1", amountSatang: 39_900 },
    });
    const paidOk = await MARK_PAID(
      new Request(`http://localhost:3000/api/recurring/${RULE_ID}/mark-paid`, {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ id: RULE_ID }) },
    );
    expect(paidOk.status).toBe(200);

    // Duplicate/concurrent or stale expectedNextRunDate mark-paid maps 409 CONFLICT
    mockMarkRecurringBillPaid.mockRejectedValueOnce(
      new FinanceServiceError("CONFLICT", "Already processed", 409),
    );
    const paidConflict = await MARK_PAID(
      new Request(`http://localhost:3000/api/recurring/${RULE_ID}/mark-paid`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          expectedNextRunDate: "2026-12-06",
          paidDate: "2026-12-06",
        }),
      }),
      { params: Promise.resolve({ id: RULE_ID }) },
    );
    expect(paidConflict.status).toBe(409);
    expect(mockMarkRecurringBillPaid).toHaveBeenLastCalledWith(
      {},
      "user-1",
      RULE_ID,
      expect.objectContaining({
        expectedNextRunDate: "2026-12-06",
        paidDate: "2026-12-06",
      }),
    );

    const invalidExpectedDate = await MARK_PAID(
      new Request(`http://localhost:3000/api/recurring/${RULE_ID}/mark-paid`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ expectedNextRunDate: "2026-02-29" }),
      }),
      { params: Promise.resolve({ id: RULE_ID }) },
    );
    expect(invalidExpectedDate.status).toBe(400);
  });
});
