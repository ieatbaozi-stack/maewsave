import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import {
  mapQuickParseErrorCode,
  QUICK_INPUT_IMAGE_ACCEPT,
  QuickInputBar,
  resolveQuickParseError,
  sanitizeDiagnosticDetail,
} from "../quick-input-bar";

describe("QuickInputBar", () => {
  describe("mapQuickParseErrorCode", () => {
    it("maps AI configuration, provider, rate limit, parse, payload, and file validation errors", () => {
      expect(mapQuickParseErrorCode(503, "AI_NOT_CONFIGURED")).toBe(
        "quickInputAiNotConfigured",
      );
      expect(mapQuickParseErrorCode(503, null)).toBe(
        "quickInputAiNotConfigured",
      );
      expect(mapQuickParseErrorCode(502, "AI_PROVIDER_ERROR")).toBe(
        "quickInputAiProviderError",
      );
      expect(mapQuickParseErrorCode(502, null)).toBe(
        "quickInputAiProviderError",
      );
      expect(mapQuickParseErrorCode(500, "AI_PROVIDER_ERROR")).toBe(
        "quickInputAiProviderError",
      );
      expect(mapQuickParseErrorCode(429, "RATE_LIMITED")).toBe(
        "quickInputRateLimited",
      );
      expect(mapQuickParseErrorCode(422, "AI_PARSE_FAILED")).toBe(
        "quickInputParseFailed",
      );
      expect(mapQuickParseErrorCode(413, "PAYLOAD_TOO_LARGE")).toBe(
        "quickInputFileTooLarge",
      );
      expect(mapQuickParseErrorCode(400, "INVALID_FILE_TYPE")).toBe(
        "quickInputUnsupportedFile",
      );
      expect(mapQuickParseErrorCode(400, "EMPTY_FILE")).toBe(
        "quickInputUnsupportedFile",
      );
      expect(mapQuickParseErrorCode(400, "VALIDATION_ERROR")).toBe(
        "quickInputGenericError",
      );
      expect(mapQuickParseErrorCode(500, "INTERNAL_ERROR")).toBe(
        "quickInputGenericError",
      );
    });
  });

  describe("sanitizeDiagnosticDetail & resolveQuickParseError", () => {
    it("accepts safe uppercase diagnostic tags and rejects arbitrary or unsafe strings", () => {
      expect(sanitizeDiagnosticDetail("UPSTREAM_403_PERMISSION_DENIED")).toBe(
        "UPSTREAM_403_PERMISSION_DENIED",
      );
      expect(sanitizeDiagnosticDetail("UPSTREAM_400_INVALID_ARGUMENT")).toBe(
        "UPSTREAM_400_INVALID_ARGUMENT",
      );
      expect(sanitizeDiagnosticDetail("A".repeat(64))).toBe("A".repeat(64));

      expect(sanitizeDiagnosticDetail("<script>")).toBeNull();
      expect(sanitizeDiagnosticDetail("secret key")).toBeNull();
      expect(sanitizeDiagnosticDetail("UPSTREAM 400")).toBeNull();
      expect(sanitizeDiagnosticDetail("upstream_403")).toBeNull();
      expect(sanitizeDiagnosticDetail("UPSTREAM-403")).toBeNull();
      expect(sanitizeDiagnosticDetail("")).toBeNull();
      expect(sanitizeDiagnosticDetail("A".repeat(65))).toBeNull();
      expect(sanitizeDiagnosticDetail(null)).toBeNull();
      expect(sanitizeDiagnosticDetail(undefined)).toBeNull();
      expect(sanitizeDiagnosticDetail(403)).toBeNull();
      expect(sanitizeDiagnosticDetail({ code: "UPSTREAM_403" })).toBeNull();
    });

    it("resolves /api/ai/parse error payloads with sanitized non-PII detail only for provider or generic errors", () => {
      expect(
        resolveQuickParseError(502, {
          error: "AI_PROVIDER_ERROR",
          detail: "UPSTREAM_400_INVALID_ARGUMENT",
        }),
      ).toEqual({
        errorKey: "quickInputAiProviderError",
        errorDetail: "UPSTREAM_400_INVALID_ARGUMENT",
      });

      expect(
        resolveQuickParseError(500, {
          error: "INTERNAL_ERROR",
          detail: "UPSTREAM_500_INTERNAL",
        }),
      ).toEqual({
        errorKey: "quickInputGenericError",
        errorDetail: "UPSTREAM_500_INTERNAL",
      });

      expect(
        resolveQuickParseError(502, {
          error: "AI_PROVIDER_ERROR",
          detail: "<script>alert(1)</script>",
        }),
      ).toEqual({
        errorKey: "quickInputAiProviderError",
        errorDetail: null,
      });

      expect(
        resolveQuickParseError(429, {
          error: "RATE_LIMITED",
          detail: "UPSTREAM_429_RESOURCE_EXHAUSTED",
        }),
      ).toEqual({
        errorKey: "quickInputRateLimited",
        errorDetail: null,
      });
    });
  });

  describe("UI rendering, file picker accept, and DESIGN.md invariants", () => {
    it("renders iOS-compatible slip accept attribute and solid semantic tokens in EN and TH", () => {
      const enHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar onParsedDraft={vi.fn()} onManualFallback={vi.fn()} />
        </NextIntlClientProvider>,
      );

      expect(enHtml).toContain(`accept="${QUICK_INPUT_IMAGE_ACCEPT}"`);
      expect(enHtml).toContain(
        'accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"',
      );
      expect(enHtml).toContain(enMessages.ledger.quickInputLabel);
      expect(enHtml).toContain("bg-surface");
      expect(enHtml).toContain("bg-elevated");
      expect(enHtml).toContain("text-base");
      expect(enHtml).toContain("min-h-11");
      expect(enHtml).toContain("h-12 min-h-12");
      expect(enHtml).toContain("h-12 w-12");
      expect(enHtml).toContain("h-7 w-7");
      expect(enHtml).toContain("hover:border-brand-accent");

      const thHtml = renderToString(
        <NextIntlClientProvider
          locale="th"
          timeZone="Asia/Bangkok"
          messages={thMessages}
        >
          <QuickInputBar onParsedDraft={vi.fn()} onManualFallback={vi.fn()} />
        </NextIntlClientProvider>,
      );

      expect(thHtml).toContain(thMessages.ledger.quickInputLabel);
      expect(thHtml).toContain(thMessages.ledger.quickInputSubmit);

      const source = readFileSync(
        resolve(__dirname, "../quick-input-bar.tsx"),
        "utf8",
      );
      expect(source).not.toContain("backdrop-blur");
      expect(source).not.toMatch(
        /\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
      );
      expect(source).not.toMatch(
        /\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
      );
    });

    it("renders actionable TH and EN alert banners for unsupported file and AI provider errors", () => {
      const enUnsupportedHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar
            initialErrorKey="quickInputUnsupportedFile"
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );

      expect(enUnsupportedHtml).toContain('role="alert"');
      expect(enUnsupportedHtml).toContain(
        enMessages.ledger.quickInputUnsupportedFile,
      );
      expect(enUnsupportedHtml).toContain(
        enMessages.ledger.quickInputManualFallback,
      );
      expect(enUnsupportedHtml).toContain("border-status-expense");
      expect(enUnsupportedHtml).toContain("text-status-expense");
      expect(enUnsupportedHtml).toContain("bg-elevated");

      const thProviderErrorHtml = renderToString(
        <NextIntlClientProvider
          locale="th"
          timeZone="Asia/Bangkok"
          messages={thMessages}
        >
          <QuickInputBar
            initialErrorKey="quickInputAiProviderError"
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );

      expect(thProviderErrorHtml).toContain('role="alert"');
      expect(thProviderErrorHtml).toContain(
        thMessages.ledger.quickInputAiProviderError,
      );
      expect(thProviderErrorHtml).toContain(
        thMessages.ledger.quickInputManualFallback,
      );
    });

    it("renders sanitized ({detail}) when /api/ai/parse returns 502 AI_PROVIDER_ERROR with detail and ignores unsafe or non-provider details", () => {
      const resolved502 = resolveQuickParseError(502, {
        error: "AI_PROVIDER_ERROR",
        detail: "UPSTREAM_400_INVALID_ARGUMENT",
      });

      const enHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar
            initialErrorKey={resolved502.errorKey}
            initialErrorDetail={resolved502.errorDetail}
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );

      expect(enHtml).toContain('role="alert"');
      expect(enHtml).toContain(
        `${enMessages.ledger.quickInputAiProviderError} (UPSTREAM_400_INVALID_ARGUMENT)`,
      );

      const thHtml = renderToString(
        <NextIntlClientProvider
          locale="th"
          timeZone="Asia/Bangkok"
          messages={thMessages}
        >
          <QuickInputBar
            initialErrorKey={resolved502.errorKey}
            initialErrorDetail={resolved502.errorDetail}
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );

      expect(thHtml).toContain(
        `${thMessages.ledger.quickInputAiProviderError} (UPSTREAM_400_INVALID_ARGUMENT)`,
      );

      const genericHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar
            initialErrorKey="quickInputGenericError"
            initialErrorDetail="UPSTREAM_500_UNKNOWN"
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );
      expect(genericHtml).toContain(
        `${enMessages.ledger.quickInputGenericError} (UPSTREAM_500_UNKNOWN)`,
      );

      const unsafeHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar
            initialErrorKey="quickInputAiProviderError"
            initialErrorDetail="<script>alert(1)</script>"
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );
      expect(unsafeHtml).toContain(enMessages.ledger.quickInputAiProviderError);
      expect(unsafeHtml).not.toContain("<script>");
      expect(unsafeHtml).not.toContain("()");

      const rateLimitHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <QuickInputBar
            initialErrorKey="quickInputRateLimited"
            initialErrorDetail="UPSTREAM_429_RESOURCE_EXHAUSTED"
            onParsedDraft={vi.fn()}
            onManualFallback={vi.fn()}
          />
        </NextIntlClientProvider>,
      );
      expect(rateLimitHtml).toContain(enMessages.ledger.quickInputRateLimited);
      expect(rateLimitHtml).not.toContain("UPSTREAM_429_RESOURCE_EXHAUSTED");
    });
  });
});
