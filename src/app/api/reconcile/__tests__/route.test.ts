import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/auth-guard";
import { FinanceServiceError } from "@/services/wallets";

const mockRequireSession = vi.fn();
const mockConsumeRateLimit = vi.fn();
const mockParseStatement = vi.fn();
const mockConfirmReconciliation = vi.fn();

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
    requireAuthorizedSession: (...args: unknown[]) =>
      mockRequireSession(...args),
  };
});

vi.mock("@/services/reconciliation", () => ({
  MAX_RECONCILE_FILES: 6,
  parseStatementForReconciliation: (...args: unknown[]) =>
    mockParseStatement(...args),
  confirmReconciliation: (...args: unknown[]) =>
    mockConfirmReconciliation(...args),
}));

import { POST as confirmPost } from "../confirm/route";
import { maxDuration as parseMaxDuration, POST as parsePost } from "../parse/route";

const WALLET_A = "11111111-1111-4111-8111-111111111111";
const WALLET_B = "22222222-2222-4222-8222-222222222222";
const TX_1 = "44444444-4444-4444-8444-444444444444";

describe("/api/reconcile routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConsumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSec: 0 });
    mockRequireSession.mockResolvedValue({
      userId: "user-1",
      email: "owner@example.com",
      name: "Owner",
      image: null,
    });
  });

  it("exports maxDuration = 60 on /api/reconcile/parse and enforces auth, CSRF, rate limit, and payload bounds", async () => {
    expect(parseMaxDuration).toBe(60);
    mockRequireSession.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
      }),
    );
    expect(unauth.status).toBe(401);

    const csrf = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
        headers: { origin: "https://evil.example.test" },
      }),
    );
    expect(csrf.status).toBe(403);

    const oversized = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-length": "4600000",
          "content-type": "multipart/form-data; boundary=abc",
        },
        body: "",
      }),
    );
    expect(oversized.status).toBe(413);
  });

  it("forwards multipart statement uploads and maps PDF 401 password codes cleanly", async () => {
    mockParseStatement.mockRejectedValueOnce(
      new FinanceServiceError("PDF_PASSWORD_REQUIRED", "Need password", 401),
    );

    const form = new FormData();
    form.append("walletId", WALLET_A);
    form.append(
      "files",
      new File([new TextEncoder().encode("%PDF-1.7\n")], "statement.pdf", {
        type: "application/pdf",
      }),
    );

    const lockedRes = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: form,
      }),
    );
    expect(lockedRes.status).toBe(401);
    expect(await lockedRes.json()).toEqual({ error: "PDF_PASSWORD_REQUIRED" });

    mockParseStatement.mockResolvedValueOnce({
      walletId: WALLET_A,
      fileType: "csv",
      totalExtractedCount: 1,
      dedupRemovedCount: 0,
      summary: { matchedCount: 1, possibleMatchCount: 0, newCount: 0 },
      items: [],
      usedAiFallback: false,
    });

    const csvForm = new FormData();
    csvForm.append("walletId", WALLET_A);
    csvForm.append(
      "files",
      new File(["Date,Description,Amount\n2026-11-25,Cafe,-65.50\n"], "s.csv", {
        type: "text/csv",
      }),
    );

    const okRes = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: csvForm,
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store, private");
    expect(mockParseStatement).toHaveBeenCalledTimes(2);

    mockParseStatement.mockRejectedValueOnce(
      new FinanceServiceError(
        "RATE_LIMITED",
        "AI provider rate limit exceeded",
        429,
        { retryAfterSec: 60 },
      ),
    );
    const heicBytes = new Uint8Array(24);
    new DataView(heicBytes.buffer).setUint32(0, 24, false);
    heicBytes.set(new TextEncoder().encode("ftypheic"), 4);
    const heicForm = new FormData();
    heicForm.append("walletId", WALLET_A);
    heicForm.append(
      "files",
      new File([heicBytes], "statement.heic", { type: "image/heic" }),
    );
    const rateLimitedRes = await parsePost(
      new Request("http://localhost:3000/api/reconcile/parse", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: heicForm,
      }),
    );
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.headers.get("x-retry-after")).toBe("60");
    expect(await rateLimitedRes.json()).toEqual({
      error: "RATE_LIMITED",
      retryAfterSec: 60,
    });
  });

  it("validates /api/reconcile/confirm payloads and returns confirm counts", async () => {
    const badRes = await confirmPost(
      new Request("http://localhost:3000/api/reconcile/confirm", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          walletId: WALLET_A,
          actions: [],
        }),
      }),
    );
    expect(badRes.status).toBe(400);

    mockConfirmReconciliation.mockResolvedValueOnce({
      linkedCount: 1,
      createdCount: 1,
      skippedCount: 0,
    });

    const okRes = await confirmPost(
      new Request("http://localhost:3000/api/reconcile/confirm", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          walletId: WALLET_A,
          actions: [
            { action: "LINK", candidateId: "c1", transactionId: TX_1 },
            {
              action: "CREATE",
              candidateId: "c2",
              type: "EXPENSE",
              amountSatang: 6_550,
              merchant: "Coffee House",
              transactionDate: "2026-11-25",
            },
          ],
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store, private");
    expect(await okRes.json()).toEqual({
      result: { linkedCount: 1, createdCount: 1, skippedCount: 0 },
    });
  });

  it("accepts inbound TRANSFER (fromWalletId) and rejects invalid transfer wallet combinations on /api/reconcile/confirm", async () => {
    mockConfirmReconciliation.mockResolvedValueOnce({
      linkedCount: 0,
      createdCount: 1,
      skippedCount: 0,
    });

    const inboundRes = await confirmPost(
      new Request("http://localhost:3000/api/reconcile/confirm", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          walletId: WALLET_A,
          actions: [
            {
              action: "CREATE",
              candidateId: "c-in",
              type: "TRANSFER",
              amountSatang: 500_000,
              fromWalletId: WALLET_B,
              toWalletId: null,
              merchant: "Payment received",
              transactionDate: "2026-11-25",
            },
          ],
        }),
      }),
    );

    expect(inboundRes.status).toBe(200);
    expect(mockConfirmReconciliation).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      expect.objectContaining({
        walletId: WALLET_A,
        actions: [
          expect.objectContaining({
            action: "CREATE",
            type: "TRANSFER",
            fromWalletId: WALLET_B,
            toWalletId: null,
          }),
        ],
      }),
    );

    for (const invalidAction of [
      {
        action: "CREATE",
        candidateId: "c-both",
        type: "TRANSFER",
        amountSatang: 500_000,
        fromWalletId: WALLET_B,
        toWalletId: WALLET_B,
        merchant: "Both set",
        transactionDate: "2026-11-25",
      },
      {
        action: "CREATE",
        candidateId: "c-neither",
        type: "TRANSFER",
        amountSatang: 500_000,
        fromWalletId: null,
        toWalletId: null,
        merchant: "Neither set",
        transactionDate: "2026-11-25",
      },
      {
        action: "CREATE",
        candidateId: "c-self",
        type: "TRANSFER",
        amountSatang: 500_000,
        fromWalletId: WALLET_A,
        toWalletId: null,
        merchant: "Self transfer",
        transactionDate: "2026-11-25",
      },
    ]) {
      const badRes = await confirmPost(
        new Request("http://localhost:3000/api/reconcile/confirm", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            walletId: WALLET_A,
            actions: [invalidAction],
          }),
        }),
      );
      expect(badRes.status).toBe(400);
    }
  });
});
