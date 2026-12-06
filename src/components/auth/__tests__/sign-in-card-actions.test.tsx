import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import {
  isPasskeySignInBlocked,
  runPasskeySignIn,
  SignInCardActions,
} from "../sign-in-card-actions";

describe("SignInCardActions Passkey CTA", () => {
  it("renders the Passkey / Face ID CTA in EN and TH with DESIGN.md tokens and >=44px tap target", () => {
    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <SignInCardActions />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain(enMessages.auth.continueWithPasskey);
    expect(enHtml).toContain("min-h-12");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <SignInCardActions />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.auth.continueWithPasskey);

    const source = readFileSync(
      resolve(__dirname, "../sign-in-card-actions.tsx"),
      "utf8",
    );
    expect(source).not.toContain('type="number"');
    expect(source).not.toContain("backdrop-blur");
    expect(source).not.toMatch(/\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
  });

  it("navigates to / on successful passkey sign-in", async () => {
    const navigate = vi.fn();
    const result = await runPasskeySignIn({
      isSupported: () => true,
      signInPasskey: vi.fn().mockResolvedValue({
        data: { session: { id: "s1" }, user: { id: "u1" } },
        error: null,
      }),
      navigate,
    });

    expect(result).toEqual({ ok: true });
    expect(navigate).toHaveBeenCalledWith("/");
  });

  it("returns localized unsupported error when WebAuthn is unavailable", async () => {
    const navigate = vi.fn();
    const signInPasskey = vi.fn();

    const result = await runPasskeySignIn({
      isSupported: () => false,
      signInPasskey,
      navigate,
    });

    expect(result).toEqual({
      ok: false,
      errorState: { key: "passkeyUnsupportedError" },
    });
    expect(signInPasskey).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("handles WebAuthn cancellation without leaking account existence", async () => {
    const navigate = vi.fn();

    const aborted = await runPasskeySignIn({
      isSupported: () => true,
      signInPasskey: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "ERROR_CEREMONY_ABORTED", status: 400 },
      }),
      navigate,
    });
    expect(aborted).toEqual({
      ok: false,
      errorState: { key: "passkeyCancelledError" },
    });

    const thrownCancel = await runPasskeySignIn({
      isSupported: () => true,
      signInPasskey: vi.fn().mockRejectedValue(
        Object.assign(new Error("User cancelled"), { name: "NotAllowedError" }),
      ),
      navigate,
    });
    expect(thrownCancel).toEqual({
      ok: false,
      errorState: { key: "passkeyCancelledError" },
    });
  });

  it("maps 429 rate-limit and auth failures cleanly", async () => {
    const navigate = vi.fn();

    const rateLimited = await runPasskeySignIn({
      isSupported: () => true,
      signInPasskey: vi.fn().mockResolvedValue({
        data: null,
        error: { status: 429, code: "RATE_LIMITED", retryAfterSec: 120 },
      }),
      navigate,
    });
    expect(rateLimited).toEqual({
      ok: false,
      errorState: { key: "rateLimitedError", seconds: 120 },
    });

    const failed = await runPasskeySignIn({
      isSupported: () => true,
      signInPasskey: vi.fn().mockResolvedValue({
        data: null,
        error: { status: 401, code: "AUTHENTICATION_FAILED" },
      }),
      navigate,
    });
    expect(failed).toEqual({
      ok: false,
      errorState: { key: "passkeyFailedError" },
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("blocks Passkey sign-in while OTP request or verification is in flight", () => {
    const idleState = {
      isCheckingInvite: false,
      isGooglePending: false,
      isPasskeyPending: false,
      isRequestingOtp: false,
      isVerifyingOtp: false,
    };

    expect(isPasskeySignInBlocked(idleState)).toBe(false);
    expect(isPasskeySignInBlocked({ ...idleState, isRequestingOtp: true })).toBe(true);
    expect(isPasskeySignInBlocked({ ...idleState, isVerifyingOtp: true })).toBe(true);
    expect(isPasskeySignInBlocked({ ...idleState, isCheckingInvite: true })).toBe(true);
    expect(isPasskeySignInBlocked({ ...idleState, isGooglePending: true })).toBe(true);
    expect(isPasskeySignInBlocked({ ...idleState, isPasskeyPending: true })).toBe(true);

    const source = readFileSync(
      resolve(__dirname, "../sign-in-card-actions.tsx"),
      "utf8",
    );
    expect(source).toContain("isRequestingOtp");
    expect(source).toContain("isVerifyingOtp");
    expect(source).toContain("disabled={isPasskeyDisabled}");
    expect(source).toContain("if (isPasskeyDisabled)");
  });
});
