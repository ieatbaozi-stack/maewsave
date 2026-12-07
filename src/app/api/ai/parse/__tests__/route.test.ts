import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/lib/auth-guard";
import { FinanceServiceError } from "@/services/wallets";

const mockRequireSession = vi.fn();
const mockConsumeRateLimit = vi.fn();
const mockParseQuickInputWithAi = vi.fn();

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

vi.mock("@/services/ai-parser", () => ({
  parseQuickInputWithAi: (...args: unknown[]) =>
    mockParseQuickInputWithAi(...args),
}));

import { maxDuration, POST } from "../route";

const WALLET_A = "11111111-1111-4111-8111-111111111111";

describe("/api/ai/parse", () => {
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

  it("blocks unauthenticated requests with 401 and cross-origin requests with 403", async () => {
    mockRequireSession.mockRejectedValueOnce(new UnauthorizedError());
    const unauth = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const csrf = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example.test",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(csrf.status).toBe(403);
  });

  it("enforces DB rate limiting (429 + X-Retry-After) and maps 503 AI_NOT_CONFIGURED", async () => {
    mockConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      retryAfterSec: 22,
    });
    const limited = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get("x-retry-after")).toBe("22");

    mockParseQuickInputWithAi.mockRejectedValueOnce(
      new FinanceServiceError(
        "AI_NOT_CONFIGURED",
        "Gemini API is not configured",
        503,
      ),
    );
    const unconfigured = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(unconfigured.status).toBe(503);
    expect(await unconfigured.json()).toEqual({ error: "AI_NOT_CONFIGURED" });
  });

  it("parses JSON text input with no-store headers", async () => {
    mockParseQuickInputWithAi.mockResolvedValueOnce({
      type: "EXPENSE",
      amountSatang: 6_550,
      walletId: WALLET_A,
      toWalletId: null,
      categoryId: null,
      merchant: "Coffee House",
      note: null,
      transactionDate: "2026-11-25",
      source: "AI_TEXT",
    });

    const res = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 65.50" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, private");
    const body = (await res.json()) as { draft: { amountSatang: number } };
    expect(body.draft.amountSatang).toBe(6_550);
  });

  it("validates slip Magic Bytes and rejects spoofed SVG uploads and >4MB payloads", async () => {
    const svgForm = new FormData();
    svgForm.append(
      "file",
      new File(['<svg onload="alert(1)"></svg>'], "slip.png", {
        type: "image/png",
      }),
    );
    const badFileRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: svgForm,
      }),
    );
    expect(badFileRes.status).toBe(400);
    expect(mockParseQuickInputWithAi).not.toHaveBeenCalled();

    const oversizedRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          origin: "http://localhost:3000",
          "content-length": "4600000",
          "content-type": "multipart/form-data; boundary=x",
        },
        body: "",
      }),
    );
    expect(oversizedRes.status).toBe(413);

    mockParseQuickInputWithAi.mockResolvedValueOnce({
      type: "EXPENSE",
      amountSatang: 12_000,
      walletId: WALLET_A,
      toWalletId: null,
      categoryId: null,
      merchant: "Merchant A",
      note: null,
      transactionDate: "2026-11-25",
      source: "AI_SLIP",
    });

    const pngBytes = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    const validForm = new FormData();
    validForm.append("file", new File([pngBytes], "slip.png", { type: "image/png" }));
    validForm.append("text", "lunch");

    const okSlipRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: validForm,
      }),
    );
    expect(okSlipRes.status).toBe(200);
    expect(mockParseQuickInputWithAi).toHaveBeenCalledWith(
      {},
      "user-1",
      expect.objectContaining({
        text: "lunch",
        image: expect.objectContaining({ mimeType: "image/png" }),
      }),
    );
  });

  it("exports maxDuration = 60, accepts WebP/HEIC/HEIF/JFIF slips, and maps upstream 429 RATE_LIMITED with Retry-After headers", async () => {
    expect(maxDuration).toBe(60);

    const webpBytes = new TextEncoder().encode("RIFF\x24\x00\x00\x00WEBPVP8 ");
    const heicBytes = new Uint8Array(24);
    new DataView(heicBytes.buffer).setUint32(0, 24, false);
    heicBytes.set(new TextEncoder().encode("ftypheic"), 4);
    heicBytes.set(new TextEncoder().encode("mif1heic"), 16);
    const jfifBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const cases = [
      {
        name: "slip.webp",
        type: "image/webp",
        bytes: webpBytes,
        expectedMime: "image/webp",
      },
      {
        name: "IMG_1001.heic",
        type: "image/heic",
        bytes: heicBytes,
        expectedMime: "image/heic",
      },
      {
        name: "IMG_1002.heif",
        type: "image/heif",
        bytes: heicBytes,
        expectedMime: "image/heif",
      },
      {
        name: "slip.jfif",
        type: "image/jpeg",
        bytes: jfifBytes,
        expectedMime: "image/jpeg",
      },
    ] as const;

    for (const item of cases) {
      mockParseQuickInputWithAi.mockResolvedValueOnce({
        type: "EXPENSE",
        amountSatang: 9_900,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: null,
        merchant: "Shop",
        note: null,
        transactionDate: "2026-12-07",
        source: "AI_SLIP",
      });
      const form = new FormData();
      form.append("file", new File([item.bytes], item.name, { type: item.type }));
      const res = await POST(
        new Request("http://localhost:3000/api/ai/parse", {
          method: "POST",
          headers: { origin: "http://localhost:3000" },
          body: form,
        }),
      );
      expect(res.status).toBe(200);
      expect(mockParseQuickInputWithAi).toHaveBeenLastCalledWith(
        {},
        "user-1",
        expect.objectContaining({
          image: expect.objectContaining({ mimeType: item.expectedMime }),
        }),
      );
    }

    mockParseQuickInputWithAi.mockRejectedValueOnce(
      new FinanceServiceError(
        "RATE_LIMITED",
        "AI provider rate limit exceeded",
        429,
        { retryAfterSec: 60 },
      ),
    );
    const rateLimitedRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.headers.get("x-retry-after")).toBe("60");
    expect(rateLimitedRes.headers.get("retry-after")).toBe("60");
    expect(await rateLimitedRes.json()).toEqual({
      error: "RATE_LIMITED",
      retryAfterSec: 60,
    });

    mockParseQuickInputWithAi.mockRejectedValueOnce(
      new FinanceServiceError(
        "AI_PROVIDER_ERROR",
        "AI provider returned status 403",
        502,
        { diagnosticCode: "UPSTREAM_403_PERMISSION_DENIED" },
      ),
    );
    const providerErrRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(providerErrRes.status).toBe(502);
    expect(await providerErrRes.json()).toEqual({
      error: "AI_PROVIDER_ERROR",
      detail: "UPSTREAM_403_PERMISSION_DENIED",
    });

    // Unsafe diagnosticCode containing PII/invalid chars is stripped by FinanceServiceError
    mockParseQuickInputWithAi.mockRejectedValueOnce(
      new FinanceServiceError(
        "AI_PROVIDER_ERROR",
        "AI provider returned status 500",
        502,
        { diagnosticCode: "leaked secret key=123" },
      ),
    );
    const sanitizedErrRes = await POST(
      new Request("http://localhost:3000/api/ai/parse", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ text: "Coffee 50" }),
      }),
    );
    expect(sanitizedErrRes.status).toBe(502);
    expect(await sanitizedErrRes.json()).toEqual({
      error: "AI_PROVIDER_ERROR",
    });
  });
});
