import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import {
  classifyPasskeyFailure,
  formatPasskeyCreatedDate,
  isPasskeyCancellationError,
  isWebAuthnAvailable,
  PasskeyManagerCard,
  runAddPasskey,
  runDeletePasskey,
  runListPasskeys,
} from "../passkey-manager-card";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("PasskeyManagerCard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("SSR rendering and design system invariants", () => {
    it("renders deterministic loading skeleton on SSR in EN and TH", () => {
      const enHtml = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <PasskeyManagerCard />
        </NextIntlClientProvider>,
      );

      expect(enHtml).toContain('id="passkey-settings"');
      expect(enHtml).toContain("Passkeys &amp; Face ID");
      expect(enHtml).toContain(enMessages.settings.passkeyLoadingLabel);
      expect(enHtml).toContain('aria-busy="true"');

      const thHtml = renderToString(
        <NextIntlClientProvider
          locale="th"
          timeZone="Asia/Bangkok"
          messages={thMessages}
        >
          <PasskeyManagerCard />
        </NextIntlClientProvider>,
      );

      expect(thHtml).toContain(thMessages.settings.passkeySection);
      expect(thHtml).toContain(thMessages.settings.passkeyLoadingLabel);
    });

    it("enforces DESIGN.md semantic tokens, 16px inputs, >=44px tap targets, tabular-nums, and zero backdrop-blur", () => {
      const source = readFileSync(
        resolve(__dirname, "../passkey-manager-card.tsx"),
        "utf8",
      );

      expect(source).not.toContain('type="number"');
      expect(source).not.toContain("backdrop-blur");
      expect(source).not.toMatch(/\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
      expect(source).toContain("bg-surface");
      expect(source).toContain("bg-elevated");
      expect(source).toContain("border-border-subtle");
      expect(source).toContain("text-base");
      expect(source).toContain("min-h-12");
      expect(source).toContain("min-h-11");
      expect(source).toContain("tabular-nums");
    });
  });

  describe("WebAuthn availability detection", () => {
    it("returns false when window or PublicKeyCredential is missing and true when defined", () => {
      expect(isWebAuthnAvailable()).toBe(false);

      vi.stubGlobal("window", {});
      expect(isWebAuthnAvailable()).toBe(false);

      vi.stubGlobal("window", { PublicKeyCredential: function PublicKeyCredential() {} });
      expect(isWebAuthnAvailable()).toBe(true);
    });
  });

  describe("formatPasskeyCreatedDate", () => {
    it("formats ISO dates and Date objects in Gregorian calendar", () => {
      expect(formatPasskeyCreatedDate(null, "en")).toBeNull();
      expect(formatPasskeyCreatedDate("not-a-date", "en")).toBeNull();

      const enFormatted = formatPasskeyCreatedDate("2026-12-07T02:00:00Z", "en");
      expect(enFormatted).toContain("2026");

      const thFormatted = formatPasskeyCreatedDate(new Date("2026-12-07T02:00:00Z"), "th");
      expect(thFormatted).toContain("2026");
    });
  });

  describe("error classification", () => {
    it("treats WebAuthn AbortError, NotAllowedError, and ERROR_CEREMONY_ABORTED as graceful cancellation notices", () => {
      expect(isPasskeyCancellationError({ name: "AbortError" })).toBe(true);
      expect(isPasskeyCancellationError({ name: "NotAllowedError" })).toBe(true);
      expect(isPasskeyCancellationError({ code: "ERROR_CEREMONY_ABORTED" })).toBe(true);
      expect(isPasskeyCancellationError({ code: "REGISTRATION_CANCELLED" })).toBe(true);

      expect(classifyPasskeyFailure({ name: "NotAllowedError" }, "register")).toEqual({
        kind: "notice",
        key: "passkeyCancelledNotice",
      });
    });

    it("maps 429 rate limits and already-registered errors accurately", () => {
      expect(classifyPasskeyFailure({ status: 429 }, "register")).toEqual({
        kind: "error",
        key: "passkeyRateLimitedError",
      });
      expect(classifyPasskeyFailure({ code: "RATE_LIMITED" }, "list")).toEqual({
        kind: "error",
        key: "passkeyRateLimitedError",
      });
      expect(
        classifyPasskeyFailure(
          { code: "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" },
          "register",
        ),
      ).toEqual({
        kind: "error",
        key: "passkeyAlreadyRegisteredError",
      });
    });
  });

  describe("async client wrappers", () => {
    it("lists passkeys cleanly and handles load errors", async () => {
      const okResult = await runListPasskeys({
        listUserPasskeys: vi.fn().mockResolvedValue({
          data: [
            {
              id: "pk-1",
              name: "Personal Phone",
              deviceType: "multiDevice",
              backedUp: true,
              createdAt: "2026-12-07T00:00:00Z",
            },
          ],
          error: null,
        }),
      });
      expect(okResult).toEqual({
        ok: true,
        passkeys: [
          {
            id: "pk-1",
            name: "Personal Phone",
            deviceType: "multiDevice",
            backedUp: true,
            createdAt: "2026-12-07T00:00:00Z",
          },
        ],
      });

      const errResult = await runListPasskeys({
        listUserPasskeys: vi.fn().mockResolvedValue({
          data: null,
          error: { status: 500, message: "Server error" },
        }),
      });
      expect(errResult).toEqual({ ok: false, errorKey: "passkeyLoadError" });
    });

    it("adds a passkey with trimmed alias and ignores empty alias", async () => {
      const addPasskey = vi.fn().mockResolvedValue({
        data: {
          id: "pk-2",
          name: "Work Laptop",
          deviceType: "singleDevice",
          backedUp: false,
        },
        error: null,
      });

      const withName = await runAddPasskey({ addPasskey }, "  Work Laptop  ");
      expect(addPasskey).toHaveBeenCalledWith({ name: "Work Laptop" });
      expect(withName.ok).toBe(true);

      await runAddPasskey({ addPasskey }, "   ");
      expect(addPasskey).toHaveBeenLastCalledWith(undefined);

      const cancelled = await runAddPasskey(
        {
          addPasskey: vi.fn().mockResolvedValue({
            data: null,
            error: { code: "ERROR_CEREMONY_ABORTED", status: 400 },
          }),
        },
        "Phone",
      );
      expect(cancelled).toEqual({
        ok: false,
        failure: { kind: "notice", key: "passkeyCancelledNotice" },
      });
    });

    it("deletes a passkey and maps rate-limit or failure errors", async () => {
      const deletePasskey = vi.fn().mockResolvedValue({
        data: { status: true },
        error: null,
      });
      expect(await runDeletePasskey({ deletePasskey }, "pk-1")).toEqual({ ok: true });
      expect(deletePasskey).toHaveBeenCalledWith({ id: "pk-1" });

      const rateLimited = await runDeletePasskey(
        {
          deletePasskey: vi.fn().mockResolvedValue({
            data: null,
            error: { status: 429 },
          }),
        },
        "pk-1",
      );
      expect(rateLimited).toEqual({ ok: false, errorKey: "passkeyRateLimitedError" });
    });
  });
});
