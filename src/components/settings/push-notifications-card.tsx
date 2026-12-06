"use client";

import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCircle2,
  Send,
  Smartphone,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { PushStatus } from "@/services/push";

export interface PushClientEnvironment {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  navigatorStandalone: boolean;
  matchMediaStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

export type PushClientCapability =
  | "supported"
  | "ios-browser-install-required"
  | "unsupported";

export interface SerializedPushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

export function classifyPushClientCapability(
  env: PushClientEnvironment,
): PushClientCapability {
  const isIos =
    /iPad|iPhone|iPod/.test(env.userAgent) ||
    (env.platform === "MacIntel" && env.maxTouchPoints > 1);
  const isStandalone = env.navigatorStandalone || env.matchMediaStandalone;

  if (isIos && !isStandalone) {
    return "ios-browser-install-required";
  }

  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) {
    return "unsupported";
  }

  return "supported";
}

function readBrowserPushEnvironment(): PushClientEnvironment {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent ?? "",
    platform: nav.platform ?? "",
    maxTouchPoints: typeof nav.maxTouchPoints === "number" ? nav.maxTouchPoints : 0,
    navigatorStandalone: nav.standalone === true,
    matchMediaStandalone:
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches,
    hasServiceWorker: "serviceWorker" in nav,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
  };
}

export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function extractPushSubscriptionPayload(subscription: {
  endpoint: string;
  toJSON(): PushSubscriptionJSON;
}): SerializedPushSubscriptionPayload | null {
  const json = subscription.toJSON();
  const endpoint = (json.endpoint ?? subscription.endpoint ?? "").trim();
  const p256dh = json.keys?.p256dh?.trim() ?? "";
  const auth = json.keys?.auth?.trim() ?? "";

  if (!endpoint || !p256dh || !auth) {
    return null;
  }

  return {
    endpoint,
    keys: {
      p256dh,
      auth,
    },
  };
}

interface PushNotificationsCardProps {
  initialPushStatus: PushStatus;
}

export function PushNotificationsCard({
  initialPushStatus,
}: PushNotificationsCardProps) {
  const router = useRouter();
  const t = useTranslations("settings");
  const isHydrated = useIsHydrated();

  const [pushStatus, setPushStatus] = useState<PushStatus>(initialPushStatus);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<
    NotificationPermission | "unknown"
  >("unknown");
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clientCapability: PushClientCapability | null = isHydrated
    ? classifyPushClientCapability(readBrowserPushEnvironment())
    : null;

  useEffect(() => {
    if (!isHydrated || clientCapability !== "supported") {
      return;
    }

    let cancelled = false;

    async function syncLocalSubscription() {
      try {
        const perm = Notification.permission;
        const reg =
          (await navigator.serviceWorker.getRegistration("/sw.js")) ??
          (await navigator.serviceWorker.getRegistration());
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (!cancelled) {
          setPermissionState(perm);
          setLocalEndpoint(sub?.endpoint ?? null);
        }
      } catch {
        if (!cancelled) {
          setPermissionState("unknown");
        }
      }
    }

    void syncLocalSubscription();
    return () => {
      cancelled = true;
    };
  }, [isHydrated, clientCapability]);

  async function refreshServerPushStatus() {
    try {
      const res = await fetch("/api/push/subscribe");
      if (res.ok) {
        const data = (await res.json()) as { status: PushStatus };
        setPushStatus(data.status);
      }
    } catch {
      // Non-fatal status sync failure
    }
  }

  async function handleEnablePush() {
    if (isSubscribing || !pushStatus.configured || !pushStatus.vapidPublicKey) {
      return;
    }

    setIsSubscribing(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const permission = await Notification.requestPermission();
      setPermissionState(permission);
      if (permission !== "granted") {
        return;
      }

      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(
            pushStatus.vapidPublicKey,
          ),
        }));

      const payload = extractPushSubscriptionPayload(subscription);
      if (!payload) {
        setErrorMessage(t("pushActionError"));
        return;
      }

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        setErrorMessage(t("pushActionError"));
        return;
      }

      setLocalEndpoint(payload.endpoint);
      await refreshServerPushStatus();
      router.refresh();
    } catch {
      setErrorMessage(t("pushActionError"));
    } finally {
      setIsSubscribing(false);
    }
  }

  async function handleDisablePush() {
    if (isUnsubscribing || !localEndpoint) {
      return;
    }

    setIsUnsubscribing(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const reg =
        (await navigator.serviceWorker.getRegistration("/sw.js")) ??
        (await navigator.serviceWorker.getRegistration());
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const endpointToDelete = sub?.endpoint ?? localEndpoint;

      if (sub) {
        await sub.unsubscribe().catch(() => false);
      }

      const res = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: endpointToDelete }),
      });

      if (!res.ok) {
        setErrorMessage(t("pushActionError"));
        return;
      }

      setLocalEndpoint(null);
      await refreshServerPushStatus();
      router.refresh();
    } catch {
      setErrorMessage(t("pushActionError"));
    } finally {
      setIsUnsubscribing(false);
    }
  }

  async function handleSendTest() {
    if (isSendingTest) {
      return;
    }

    setIsSendingTest(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const res = await fetch("/api/push/test", {
        method: "POST",
      });

      if (!res.ok) {
        setErrorMessage(t("pushActionError"));
        return;
      }

      const data = (await res.json()) as {
        result: { sent: number; attempted: number };
      };
      if (data.result.sent > 0) {
        setFeedbackMessage(
          t("pushTestSentSuccess", {
            sent: data.result.sent,
            attempted: data.result.attempted,
          }),
        );
      } else {
        setErrorMessage(t("pushTestNoDeliveries"));
      }
      await refreshServerPushStatus();
    } catch {
      setErrorMessage(t("pushActionError"));
    } finally {
      setIsSendingTest(false);
    }
  }

  const hasAnySubscription =
    localEndpoint !== null || pushStatus.hasSubscription;

  return (
    <section className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4">
      <div className="space-y-1">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
          {t("pushSection")}
        </h2>
        <p className="text-[14px] text-text-secondary">
          {t("pushDescription")}
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-status-expense bg-elevated px-3 py-3 text-[13px] text-status-expense"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {feedbackMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 rounded-xl border border-border-subtle bg-elevated px-3 py-3 text-[13px] text-status-income"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {!isHydrated || clientCapability === null ? (
        <div className="rounded-xl bg-elevated px-4 py-3 text-[13px] text-text-secondary">
          {t("pushStatusChecking")}
        </div>
      ) : !pushStatus.configured ? (
        <div className="rounded-xl bg-elevated px-4 py-3 text-[13px] text-text-secondary">
          {t("pushStatusUnconfigured")}
        </div>
      ) : clientCapability === "ios-browser-install-required" ? (
        <div className="flex items-start gap-3 rounded-xl border border-border-subtle bg-elevated p-3 text-[13px] text-text-primary">
          <Smartphone
            className="mt-0.5 h-5 w-5 shrink-0 text-brand-accent"
            aria-hidden="true"
          />
          <span>{t("pushStatusIosInstall")}</span>
        </div>
      ) : clientCapability === "unsupported" ? (
        <div className="flex items-start gap-3 rounded-xl bg-elevated p-3 text-[13px] text-text-secondary">
          <BellOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("pushStatusUnsupported")}</span>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1 rounded-xl bg-elevated px-4 py-3">
            <div className="flex items-center gap-2 text-[14px] font-medium text-text-primary">
              {localEndpoint ? (
                <Bell
                  className="h-4 w-4 shrink-0 text-status-income"
                  aria-hidden="true"
                />
              ) : (
                <BellOff
                  className="h-4 w-4 shrink-0 text-text-secondary"
                  aria-hidden="true"
                />
              )}
              <span>
                {localEndpoint
                  ? t("pushStatusEnabledDevice")
                  : t("pushStatusNotEnabledDevice")}
              </span>
            </div>
            <p className="text-[12px] tabular-nums text-text-secondary">
              {t("pushRegisteredDevices", {
                count: pushStatus.subscriptionCount,
              })}
            </p>
          </div>

          {permissionState === "denied" && (
            <div className="rounded-xl border border-status-warning bg-elevated px-3 py-3 text-[13px] text-status-warning">
              {t("pushStatusPermissionDenied")}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            {localEndpoint ? (
              <button
                type="button"
                disabled={isUnsubscribing || isSendingTest}
                onClick={() => void handleDisablePush()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-elevated px-4 text-[14px] font-semibold text-status-expense transition-opacity active:opacity-85 disabled:opacity-50"
              >
                <BellOff className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isUnsubscribing
                    ? t("pushDisablingButton")
                    : t("pushDisableButton")}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubscribing}
                onClick={() => void handleEnablePush()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-50"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubscribing
                    ? t("pushEnablingButton")
                    : t("pushEnableButton")}
                </span>
              </button>
            )}

            {hasAnySubscription && (
              <button
                type="button"
                disabled={isSendingTest || isSubscribing || isUnsubscribing}
                onClick={() => void handleSendTest()}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-elevated px-4 text-[14px] font-semibold text-text-primary transition-opacity active:opacity-85 disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSendingTest
                    ? t("pushTestingButton")
                    : t("pushTestButton")}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
