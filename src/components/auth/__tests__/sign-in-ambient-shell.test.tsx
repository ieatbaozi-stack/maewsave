import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import {
  getSignInCardMotion,
  SignInAmbientShell,
} from "../sign-in-ambient-shell";
import { SignInCardActions } from "../sign-in-card-actions";

describe("src/components/auth/sign-in-ambient-shell", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getSignInCardMotion", () => {
    it("uses opacity-only animations without y or transform properties when reducedMotion is false", () => {
      const motion = getSignInCardMotion(false);

      expect(motion.card.initial).toEqual({ opacity: 0 });
      expect(motion.card.animate).toEqual({ opacity: 1 });
      expect(motion.mark.initial).toEqual({ opacity: 0 });
      expect(motion.mark.animate).toEqual({ opacity: 1 });
      expect(motion.preferences.initial).toEqual({ opacity: 0 });
      expect(motion.preferences.animate).toEqual({ opacity: 1 });

      expect("y" in motion.card.initial).toBe(false);
      expect("y" in motion.preferences.initial).toBe(false);
      expect("scale" in motion.mark.initial).toBe(false);
    });

    it("resolves instantaneously with full opacity when reducedMotion is true", () => {
      const motion = getSignInCardMotion(true);

      expect(motion.card).toEqual({
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      });
      expect(motion.mark).toEqual({
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      });
      expect(motion.preferences).toEqual({
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      });
    });
  });

  describe("SSR layout & viewport stability", () => {
    it("renders min-h-svh, decoupled fixed ambient wrapper, my-auto card stack, and no overflow-hidden or min-h-dvh on <main>", () => {
      const html = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <SignInAmbientShell
            brandMark={<span>Cat</span>}
            brandName="maewsave"
            signInTitle="Welcome"
            signInDescription="Sign in"
            actions={<SignInCardActions />}
            preferences={<div>Preferences</div>}
          />
        </NextIntlClientProvider>,
      );

      expect(html).toContain("min-h-svh");
      expect(html).toContain("my-auto");
      expect(html).toContain("pointer-events-none fixed inset-0 -z-10 overflow-hidden");
      expect(html).not.toContain("min-h-dvh");

      const mainTagMatch = html.match(/<main[^>]*>/);
      expect(mainTagMatch).not.toBeNull();
      expect(mainTagMatch?.[0]).toContain("min-h-svh");
      expect(mainTagMatch?.[0]).not.toContain("overflow-hidden");
      expect(mainTagMatch?.[0]).not.toContain("justify-center");

      const cardSectionMatch = html.match(/<section[^>]*>/);
      expect(cardSectionMatch).not.toBeNull();
      expect(cardSectionMatch?.[0]).not.toContain("translate");
      expect(cardSectionMatch?.[0]).not.toContain("transform:");

      expect(html).toContain('id="signin-email"');
      expect(html).toContain('type="email"');
      expect(html).toContain("text-base");
      expect(html).not.toContain('type="number"');
    });

    it("is SSR-deterministic regardless of matchMedia reduced-motion state", () => {
      const renderTree = () =>
        renderToString(
          <NextIntlClientProvider
            locale="en"
            timeZone="Asia/Bangkok"
            messages={enMessages}
          >
            <SignInAmbientShell
              brandMark={<span>Cat</span>}
              brandName="maewsave"
              signInTitle="Welcome"
              signInDescription="Sign in"
              actions={<SignInCardActions />}
              preferences={<div>Preferences</div>}
            />
          </NextIntlClientProvider>,
        );

      const defaultHtml = renderTree();

      vi.stubGlobal("window", {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        matchMedia: vi.fn(() => ({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });

      expect(renderTree()).toBe(defaultHtml);
    });
  });
});
