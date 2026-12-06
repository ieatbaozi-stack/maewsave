"use client";

import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  Info,
  KeyRound,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { authClient } from "@/lib/auth-client";

export interface PasskeyListItem {
  id: string;
  name?: string | null;
  deviceType: string;
  backedUp: boolean;
  createdAt?: Date | string | null;
}

export type PasskeyFeedbackKey =
  | "passkeyAddedSuccess"
  | "passkeyDeletedSuccess";

export type PasskeyNoticeKey = "passkeyCancelledNotice";

export type PasskeyErrorKey =
  | "passkeyLoadError"
  | "passkeyRegisterError"
  | "passkeyDeleteError"
  | "passkeyAlreadyRegisteredError"
  | "passkeySessionNotFreshError"
  | "passkeyRateLimitedError";

export interface PasskeyErrorDetails {
  status?: number;
  code?: string;
  message?: string;
  name?: string;
}

export type ClassifiedPasskeyFailure =
  | { kind: "notice"; key: PasskeyNoticeKey }
  | { kind: "error"; key: PasskeyErrorKey };

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined"
  );
}

function readErrorDetails(error: unknown): PasskeyErrorDetails {
  if (!error || typeof error !== "object") {
    return {};
  }
  const record = error as Record<string, unknown>;
  return {
    status: typeof record.status === "number" ? record.status : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
    name: typeof record.name === "string" ? record.name : undefined,
  };
}

export function isPasskeyCancellationError(error: unknown): boolean {
  const details = readErrorDetails(error);
  const code = (details.code ?? "").toUpperCase();
  const name = details.name ?? "";
  const message = (details.message ?? "").toLowerCase();

  if (
    code === "ERROR_CEREMONY_ABORTED" ||
    code === "REGISTRATION_CANCELLED" ||
    code === "AUTH_CANCELLED"
  ) {
    return true;
  }

  if (name === "AbortError" || name === "NotAllowedError") {
    return true;
  }

  return (
    message.includes("aborted") ||
    message.includes("not allowed") ||
    message.includes("cancelled") ||
    message.includes("canceled")
  );
}

export function classifyPasskeyFailure(
  error: unknown,
  action: "list" | "register" | "delete",
): ClassifiedPasskeyFailure {
  const details = readErrorDetails(error);
  const code = (details.code ?? "").toUpperCase();

  if (details.status === 429 || code === "RATE_LIMITED") {
    return { kind: "error", key: "passkeyRateLimitedError" };
  }

  if (isPasskeyCancellationError(error)) {
    return { kind: "notice", key: "passkeyCancelledNotice" };
  }

  if (
    code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" ||
    code === "PREVIOUSLY_REGISTERED"
  ) {
    return { kind: "error", key: "passkeyAlreadyRegisteredError" };
  }

  if (
    action === "register" &&
    (code === "SESSION_NOT_FRESH" || details.status === 403)
  ) {
    return { kind: "error", key: "passkeySessionNotFreshError" };
  }

  if (action === "list") {
    return { kind: "error", key: "passkeyLoadError" };
  }
  if (action === "delete") {
    return { kind: "error", key: "passkeyDeleteError" };
  }
  return { kind: "error", key: "passkeyRegisterError" };
}

export function formatPasskeyCreatedDate(
  value: Date | string | null | undefined,
  locale: string,
): string | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Intl.DateTimeFormat(
    locale === "th" ? "th-TH-u-ca-gregory" : "en-GB",
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Bangkok",
    },
  ).format(date);
}

export interface PasskeyApiClient {
  listUserPasskeys: () => Promise<{
    data: PasskeyListItem[] | null;
    error: PasskeyErrorDetails | null;
  }>;
  addPasskey: (opts?: {
    name?: string;
  }) => Promise<{
    data: PasskeyListItem | null;
    error: PasskeyErrorDetails | null;
  }>;
  deletePasskey: (opts: { id: string }) => Promise<{
    data: { status: boolean } | null;
    error: PasskeyErrorDetails | null;
  }>;
}

export async function runListPasskeys(
  client: Pick<PasskeyApiClient, "listUserPasskeys">,
): Promise<
  | { ok: true; passkeys: PasskeyListItem[] }
  | { ok: false; errorKey: PasskeyErrorKey }
> {
  try {
    const res = await client.listUserPasskeys();
    if (res.error || !Array.isArray(res.data)) {
      const classified = classifyPasskeyFailure(res.error, "list");
      return {
        ok: false,
        errorKey:
          classified.kind === "error" ? classified.key : "passkeyLoadError",
      };
    }
    return { ok: true, passkeys: res.data };
  } catch (err) {
    const classified = classifyPasskeyFailure(err, "list");
    return {
      ok: false,
      errorKey:
        classified.kind === "error" ? classified.key : "passkeyLoadError",
    };
  }
}

export async function runAddPasskey(
  client: Pick<PasskeyApiClient, "addPasskey">,
  rawName: string,
): Promise<
  | { ok: true; passkey: PasskeyListItem }
  | { ok: false; failure: ClassifiedPasskeyFailure }
> {
  const trimmedName = rawName.trim().slice(0, 60);
  try {
    const res = await client.addPasskey(
      trimmedName.length > 0 ? { name: trimmedName } : undefined,
    );
    if (res.error || !res.data) {
      return {
        ok: false,
        failure: classifyPasskeyFailure(res.error, "register"),
      };
    }
    return { ok: true, passkey: res.data };
  } catch (err) {
    return {
      ok: false,
      failure: classifyPasskeyFailure(err, "register"),
    };
  }
}

export async function runDeletePasskey(
  client: Pick<PasskeyApiClient, "deletePasskey">,
  id: string,
): Promise<{ ok: true } | { ok: false; errorKey: PasskeyErrorKey }> {
  try {
    const res = await client.deletePasskey({ id });
    if (res.error) {
      const classified = classifyPasskeyFailure(res.error, "delete");
      return {
        ok: false,
        errorKey:
          classified.kind === "error" ? classified.key : "passkeyDeleteError",
      };
    }
    return { ok: true };
  } catch (err) {
    const classified = classifyPasskeyFailure(err, "delete");
    return {
      ok: false,
      errorKey:
        classified.kind === "error" ? classified.key : "passkeyDeleteError",
    };
  }
}

export interface PasskeyRefreshCallbacks {
  setIsLoading: (loading: boolean) => void;
  setLoadErrorKey: (errorKey: PasskeyErrorKey | null) => void;
  setPasskeys: (passkeys: PasskeyListItem[]) => void;
}

export async function refreshPasskeysList(
  client: Pick<PasskeyApiClient, "listUserPasskeys">,
  callbacks: PasskeyRefreshCallbacks,
  { silent = false }: { silent?: boolean } = {},
): Promise<void> {
  if (!silent) {
    callbacks.setIsLoading(true);
    callbacks.setLoadErrorKey(null);
  }
  const result = await runListPasskeys(client);
  if (result.ok) {
    callbacks.setPasskeys(result.passkeys);
  } else if (!silent) {
    callbacks.setLoadErrorKey(result.errorKey);
  }
  if (!silent) {
    callbacks.setIsLoading(false);
  }
}

export function PasskeyManagerCard() {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const isHydrated = useIsHydrated();

  const [passkeys, setPasskeys] = useState<PasskeyListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadErrorKey, setLoadErrorKey] = useState<PasskeyErrorKey | null>(
    null,
  );

  const [aliasInput, setAliasInput] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [actionErrorKey, setActionErrorKey] = useState<PasskeyErrorKey | null>(
    null,
  );
  const [noticeKey, setNoticeKey] = useState<PasskeyNoticeKey | null>(null);
  const [feedbackKey, setFeedbackKey] = useState<PasskeyFeedbackKey | null>(
    null,
  );

  const webAuthnSupported = isHydrated && isWebAuthnAvailable();

  const loadPasskeys = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      await refreshPasskeysList(
        authClient.passkey as PasskeyApiClient,
        {
          setIsLoading,
          setLoadErrorKey,
          setPasskeys,
        },
        { silent },
      );
    },
    [],
  );

  useEffect(() => {
    if (!isHydrated) {
      return;
    }
    let cancelled = false;

    async function initialFetch() {
      const result = await runListPasskeys(
        authClient.passkey as PasskeyApiClient,
      );
      if (cancelled) {
        return;
      }
      if (result.ok) {
        setPasskeys(result.passkeys);
        setLoadErrorKey(null);
      } else {
        setLoadErrorKey(result.errorKey);
      }
      setIsLoading(false);
    }

    void initialFetch();
    return () => {
      cancelled = true;
    };
  }, [isHydrated]);

  async function handleAddPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isAdding || !webAuthnSupported) {
      return;
    }

    setIsAdding(true);
    setActionErrorKey(null);
    setNoticeKey(null);
    setFeedbackKey(null);

    const result = await runAddPasskey(
      authClient.passkey as PasskeyApiClient,
      aliasInput,
    );

    if (!result.ok) {
      if (result.failure.kind === "notice") {
        setNoticeKey(result.failure.key);
      } else {
        setActionErrorKey(result.failure.key);
      }
      setIsAdding(false);
      return;
    }

    setAliasInput("");
    setFeedbackKey("passkeyAddedSuccess");
    setPasskeys((prev) => {
      if (prev.some((item) => item.id === result.passkey.id)) {
        return prev;
      }
      return [result.passkey, ...prev];
    });
    setIsAdding(false);
    await loadPasskeys({ silent: true });
    router.refresh();
  }

  async function handleDeletePasskey(id: string) {
    if (deletingId !== null) {
      return;
    }

    setDeletingId(id);
    setActionErrorKey(null);
    setNoticeKey(null);
    setFeedbackKey(null);

    const result = await runDeletePasskey(
      authClient.passkey as PasskeyApiClient,
      id,
    );

    if (!result.ok) {
      setActionErrorKey(result.errorKey);
      setDeletingId(null);
      return;
    }

    setConfirmDeleteId(null);
    setDeletingId(null);
    setPasskeys((prev) => prev.filter((item) => item.id !== id));
    setFeedbackKey("passkeyDeletedSuccess");
    await loadPasskeys({ silent: true });
    router.refresh();
  }

  return (
    <section
      id="passkey-settings"
      className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4"
    >
      <div className="space-y-1">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
          {t("passkeySection")}
        </h2>
        <p className="text-[14px] text-text-secondary">
          {t("passkeyDescription")}
        </p>
      </div>

      {actionErrorKey && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-status-expense bg-elevated px-3 py-3 text-[13px] text-status-expense"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t(actionErrorKey)}</span>
        </div>
      )}

      {noticeKey && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 rounded-xl border border-border-subtle bg-elevated px-3 py-3 text-[13px] text-text-secondary"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t(noticeKey)}</span>
        </div>
      )}

      {feedbackKey && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 rounded-xl border border-border-subtle bg-elevated px-3 py-3 text-[13px] text-status-income"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{t(feedbackKey)}</span>
        </div>
      )}

      {!isHydrated || isLoading ? (
        <div
          aria-busy="true"
          aria-label={t("passkeyLoadingLabel")}
          className="space-y-3"
        >
          <span className="sr-only">{t("passkeyLoadingLabel")}</span>
          <div className="h-12 w-full animate-pulse rounded-xl bg-elevated" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-elevated" />
          <div className="h-16 w-full animate-pulse rounded-xl bg-elevated" />
        </div>
      ) : (
        <div className="space-y-4">
          {!webAuthnSupported ? (
            <div className="flex items-start gap-3 rounded-xl border border-border-subtle bg-elevated p-3 text-[13px] text-text-secondary">
              <KeyRound
                className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
                aria-hidden="true"
              />
              <span>{t("passkeyUnsupported")}</span>
            </div>
          ) : (
            <form onSubmit={handleAddPasskey} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="passkey-alias"
                  className="block text-[13px] font-medium text-text-secondary"
                >
                  {t("passkeyAliasLabel")}
                </label>
                <input
                  id="passkey-alias"
                  type="text"
                  maxLength={60}
                  disabled={isAdding}
                  value={aliasInput}
                  onChange={(event) => setAliasInput(event.target.value)}
                  placeholder={t("passkeyAliasPlaceholder")}
                  className="min-h-12 w-full rounded-xl border border-border-subtle bg-elevated px-3 text-base text-text-primary placeholder:text-text-muted disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={isAdding}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-[15px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-60"
              >
                <Fingerprint className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  {isAdding ? t("passkeyAddingButton") : t("passkeyAddButton")}
                </span>
              </button>
            </form>
          )}

          {loadErrorKey ? (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-status-expense bg-elevated p-4"
            >
              <div className="flex items-start gap-2 text-[13px] text-status-expense">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{t(loadErrorKey)}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadPasskeys()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface px-4 text-[14px] font-medium text-text-primary transition-colors hover:bg-canvas"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>{tCommon("retry")}</span>
              </button>
            </div>
          ) : passkeys.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-border-subtle bg-elevated p-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-surface text-text-secondary">
                <MaewsaveMark size={28} decorative />
              </div>
              <p className="text-[15px] font-semibold text-text-primary">
                {t("passkeyEmptyTitle")}
              </p>
              <p className="text-[13px] text-text-secondary">
                {t("passkeyEmptyDescription")}
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {passkeys.map((item) => {
                const displayName = item.name?.trim() || t("passkeyUnnamed");
                const formattedDate = formatPasskeyCreatedDate(
                  item.createdAt,
                  locale,
                );
                const isConfirming = confirmDeleteId === item.id;
                const isDeletingThis = deletingId === item.id;

                return (
                  <li
                    key={item.id}
                    className="space-y-3 rounded-xl border border-border-subtle bg-elevated p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <KeyRound
                          className="mt-0.5 h-5 w-5 shrink-0 text-brand-accent"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 space-y-1">
                          <p className="truncate text-[15px] font-medium text-text-primary">
                            {displayName}
                          </p>
                          {formattedDate && (
                            <p className="text-[12px] tabular-nums text-text-secondary">
                              {t("passkeyCreatedLabel", {
                                date: formattedDate,
                              })}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <span className="rounded-lg bg-surface px-2 py-0.5 text-[12px] font-medium text-text-secondary">
                              {item.deviceType === "multiDevice"
                                ? t("passkeyDeviceMulti")
                                : t("passkeyDeviceSingle")}
                            </span>
                            <span
                              className={`rounded-lg bg-surface px-2 py-0.5 text-[12px] font-medium ${
                                item.backedUp
                                  ? "text-status-income"
                                  : "text-text-secondary"
                              }`}
                            >
                              {item.backedUp
                                ? t("passkeyBackedUpBadge")
                                : t("passkeyNotBackedUpBadge")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {isConfirming ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-11 rounded-xl border border-border-subtle bg-surface px-3 text-[14px] font-medium text-text-secondary"
                        >
                          {tCommon("cancel")}
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis}
                          onClick={() => void handleDeletePasskey(item.id)}
                          className="min-h-11 rounded-xl border border-status-expense bg-surface px-3 text-[14px] font-semibold text-status-expense disabled:opacity-60"
                        >
                          {isDeletingThis
                            ? tCommon("deleting")
                            : tCommon("confirmDelete")}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={deletingId !== null}
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 text-[14px] font-medium text-status-expense transition-colors hover:bg-canvas disabled:opacity-60"
                      >
                        <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{tCommon("delete")}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
