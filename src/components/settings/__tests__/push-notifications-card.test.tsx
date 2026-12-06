import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import {
  classifyPushClientCapability,
  extractPushSubscriptionPayload,
  PushNotificationsCard,
  urlBase64ToUint8Array,
} from "../push-notifications-card";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("PushNotificationsCard", () => {
  describe("classifyPushClientCapability", () => {
    it("requires Add to Home Screen on iOS Safari outside standalone mode", () => {
      expect(
        classifyPushClientCapability({
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
          platform: "iPhone",
          maxTouchPoints: 5,
          navigatorStandalone: false,
          matchMediaStandalone: false,
          hasServiceWorker: false,
          hasPushManager: false,
          hasNotification: false,
        }),
      ).toBe("ios-browser-install-required");

      expect(
        classifyPushClientCapability({
          userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
          platform: "MacIntel",
          maxTouchPoints: 5,
          navigatorStandalone: false,
          matchMediaStandalone: false,
          hasServiceWorker: true,
          hasPushManager: false,
          hasNotification: false,
        }),
      ).toBe("ios-browser-install-required");
    });

    it("returns supported on iOS standalone PWA and desktop browsers with Web Push APIs", () => {
      expect(
        classifyPushClientCapability({
          userAgent:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
          platform: "iPhone",
          maxTouchPoints: 5,
          navigatorStandalone: true,
          matchMediaStandalone: false,
          hasServiceWorker: true,
          hasPushManager: true,
          hasNotification: true,
        }),
      ).toBe("supported");
    });

    it("returns unsupported when browser lacks Web Push APIs on non-iOS", () => {
      expect(
        classifyPushClientCapability({
          userAgent: "Mozilla/5.0 (Linux; Android 14)",
          platform: "Linux armv8l",
          maxTouchPoints: 5,
          navigatorStandalone: false,
          matchMediaStandalone: false,
          hasServiceWorker: true,
          hasPushManager: false,
          hasNotification: true,
        }),
      ).toBe("unsupported");
    });
  });

  describe("urlBase64ToUint8Array and extractPushSubscriptionPayload", () => {
    it("converts base64url VAPID public keys into Uint8Array", () => {
      vi.stubGlobal("window", {
        atob: (input: string) => Buffer.from(input, "base64").toString("binary"),
      });

      const bytes = urlBase64ToUint8Array("SGVsbG8td29ybGQ");
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(Buffer.from(bytes).toString("utf8")).toBe("Hello-world");

      vi.unstubAllGlobals();
    });

    it("extracts valid subscription payload and rejects incomplete keys", () => {
      expect(
        extractPushSubscriptionPayload({
          endpoint: "https://web.push.apple.com/Q123",
          toJSON: () => ({
            endpoint: "https://web.push.apple.com/Q123",
            keys: { p256dh: "p256dh-key-value", auth: "auth-key-value" },
          }),
        }),
      ).toEqual({
        endpoint: "https://web.push.apple.com/Q123",
        keys: { p256dh: "p256dh-key-value", auth: "auth-key-value" },
      });

      expect(
        extractPushSubscriptionPayload({
          endpoint: "https://web.push.apple.com/Q123",
          toJSON: () => ({
            endpoint: "https://web.push.apple.com/Q123",
            keys: { p256dh: "", auth: "auth-key-value" },
          }),
        }),
      ).toBeNull();
    });
  });

  describe("SSR hydration safety", () => {
    it("renders deterministic checking state on server without touching window/navigator", () => {
      const html = renderToString(
        <NextIntlClientProvider
          locale="en"
          timeZone="Asia/Bangkok"
          messages={enMessages}
        >
          <PushNotificationsCard
            initialPushStatus={{
              configured: true,
              vapidPublicKey: "BPublicKey123",
              subscriptionCount: 1,
              hasSubscription: true,
            }}
          />
        </NextIntlClientProvider>,
      );

      expect(html).toContain("iPhone &amp; Web Push");
      expect(html).toContain(enMessages.settings.pushStatusChecking);
    });
  });
});
