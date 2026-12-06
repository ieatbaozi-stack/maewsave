import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const ROOT = resolve(__dirname, "../../..");

interface RegisteredListeners {
  [eventName: string]: ((event: unknown) => void)[];
}

function loadServiceWorkerHarness() {
  const swCode = readFileSync(resolve(ROOT, "public/sw.js"), "utf8");
  const listeners: RegisteredListeners = {};
  const showNotification = vi.fn(async () => undefined);
  const matchAll = vi.fn(async () => [] as unknown[]);
  const openWindow = vi.fn(async () => undefined);
  const skipWaiting = vi.fn();
  const claim = vi.fn(async () => undefined);

  const selfMock = {
    location: { origin: "https://maewsave.example.test" },
    registration: { showNotification },
    clients: { matchAll, openWindow, claim },
    skipWaiting,
    addEventListener: (name: string, fn: (event: unknown) => void) => {
      listeners[name] ??= [];
      listeners[name].push(fn);
    },
  };

  runInNewContext(swCode, {
    self: selfMock,
    URL,
  });

  return {
    listeners,
    showNotification,
    matchAll,
    openWindow,
    skipWaiting,
    claim,
  };
}

describe("public/sw.js", () => {
  it("registers push and notificationclick handlers cleanly", () => {
    const harness = loadServiceWorkerHarness();
    expect(harness.listeners.push?.length).toBe(1);
    expect(harness.listeners.notificationclick?.length).toBe(1);
  });

  it("displays notification with safe relative url and rejects external urls on push", async () => {
    const harness = loadServiceWorkerHarness();
    const pushHandler = harness.listeners.push?.[0];
    expect(pushHandler).toBeDefined();

    let waitPromise: Promise<unknown> | undefined;
    pushHandler?.({
      data: {
        json: () => ({
          title: "maewsave · Bill due today",
          body: "Internet · ฿599.00",
          url: "https://evil.example.test/phish",
          tag: "bill-1",
        }),
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });

    await waitPromise;
    expect(harness.showNotification).toHaveBeenCalledWith(
      "maewsave · Bill due today",
      {
        body: "Internet · ฿599.00",
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: "bill-1",
        data: { url: "/bills" },
      },
    );
  });

  it("falls back cleanly when push data JSON is malformed", async () => {
    const harness = loadServiceWorkerHarness();
    const pushHandler = harness.listeners.push?.[0];

    let waitPromise: Promise<unknown> | undefined;
    pushHandler?.({
      data: {
        json: () => {
          throw new SyntaxError("Unexpected token");
        },
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });

    await waitPromise;
    expect(harness.showNotification).toHaveBeenCalledWith("maewsave", {
      body: "You have an upcoming bill reminder.",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "maewsave-bill",
      data: { url: "/bills" },
    });
  });

  it("focuses existing same-origin client or opens /bills on notificationclick", async () => {
    const harness = loadServiceWorkerHarness();
    const clickHandler = harness.listeners.notificationclick?.[0];
    const close = vi.fn();

    const focus = vi.fn(async () => undefined);
    const navigate = vi.fn(async () => undefined);
    harness.matchAll.mockResolvedValueOnce([
      {
        url: "https://maewsave.example.test/",
        focus,
        navigate,
      },
    ]);

    let waitPromise: Promise<unknown> | undefined;
    clickHandler?.({
      notification: {
        close,
        data: { url: "/bills" },
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });

    await waitPromise;
    expect(close).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/bills");
    expect(focus).toHaveBeenCalledTimes(1);
    expect(harness.openWindow).not.toHaveBeenCalled();

    // When no clients are open, falls back to openWindow with sanitized path
    harness.matchAll.mockResolvedValueOnce([]);
    let secondPromise: Promise<unknown> | undefined;
    clickHandler?.({
      notification: {
        close,
        data: { url: "//evil.example/steal" },
      },
      waitUntil: (p: Promise<unknown>) => {
        secondPromise = p;
      },
    });

    await secondPromise;
    expect(harness.openWindow).toHaveBeenCalledWith("/bills");
  });

  it("ignores prefix-spoofed origins and malformed client URLs on notificationclick", async () => {
    const harness = loadServiceWorkerHarness();
    const clickHandler = harness.listeners.notificationclick?.[0];
    const close = vi.fn();
    const spoofedFocus = vi.fn(async () => undefined);
    const spoofedNavigate = vi.fn(async () => undefined);

    harness.matchAll.mockResolvedValueOnce([
      {
        url: "https://maewsave.example.test.evil.example/",
        focus: spoofedFocus,
        navigate: spoofedNavigate,
      },
      {
        url: "not-a-valid-url",
        focus: spoofedFocus,
        navigate: spoofedNavigate,
      },
    ]);

    let waitPromise: Promise<unknown> | undefined;
    clickHandler?.({
      notification: {
        close,
        data: { url: "/bills" },
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });

    await waitPromise;
    expect(spoofedNavigate).not.toHaveBeenCalled();
    expect(spoofedFocus).not.toHaveBeenCalled();
    expect(harness.openWindow).toHaveBeenCalledWith("/bills");
  });
});
