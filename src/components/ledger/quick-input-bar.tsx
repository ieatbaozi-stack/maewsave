"use client";

import {
  AlertCircle,
  Camera,
  FileSpreadsheet,
  Loader2,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { compressImageFileForUpload } from "@/components/ledger/image-compression";
import { usePrefersReducedMotion } from "@/components/ui/animated-gradient-background";
import { MAX_UPLOAD_PAYLOAD_BYTES } from "@/domain/file-validation";
import type { QuickParseDraft } from "@/domain/ledger-types";

export const QUICK_INPUT_IMAGE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

const DIAGNOSTIC_DETAIL_REGEX = /^[A-Z0-9_]{1,64}$/;

/**
 * Validates that an upstream diagnostic tag is a safe non-PII enum-like token
 * before storing or rendering it in the UI.
 */
export function sanitizeDiagnosticDetail(detail: unknown): string | null {
  if (typeof detail !== "string") {
    return null;
  }
  return DIAGNOSTIC_DETAIL_REGEX.test(detail) ? detail : null;
}

export type QuickInputErrorKey =
  | "quickInputAiNotConfigured"
  | "quickInputRateLimited"
  | "quickInputParseFailed"
  | "quickInputFileTooLarge"
  | "quickInputUnsupportedFile"
  | "quickInputAiProviderError"
  | "quickInputGenericError";

export function mapQuickParseErrorCode(
  status: number,
  errorCode?: string | null,
): QuickInputErrorKey {
  if (status === 503 || errorCode === "AI_NOT_CONFIGURED") {
    return "quickInputAiNotConfigured";
  }
  if (status === 502 || errorCode === "AI_PROVIDER_ERROR") {
    return "quickInputAiProviderError";
  }
  if (status === 429 || errorCode === "RATE_LIMITED") {
    return "quickInputRateLimited";
  }
  if (status === 422 || errorCode === "AI_PARSE_FAILED") {
    return "quickInputParseFailed";
  }
  if (status === 413 || errorCode === "PAYLOAD_TOO_LARGE") {
    return "quickInputFileTooLarge";
  }
  if (
    status === 400 &&
    (errorCode === "INVALID_FILE_TYPE" || errorCode === "EMPTY_FILE")
  ) {
    return "quickInputUnsupportedFile";
  }
  return "quickInputGenericError";
}

export function shouldShowQuickInputDiagnostic(
  errorKey: QuickInputErrorKey | null,
): boolean {
  return (
    errorKey === "quickInputAiProviderError" ||
    errorKey === "quickInputGenericError"
  );
}

export function resolveQuickParseError(
  status: number,
  data: { error?: unknown; detail?: unknown } | null | undefined,
): { errorKey: QuickInputErrorKey; errorDetail: string | null } {
  const errorCode = typeof data?.error === "string" ? data.error : null;
  const errorKey = mapQuickParseErrorCode(status, errorCode);
  const errorDetail = shouldShowQuickInputDiagnostic(errorKey)
    ? sanitizeDiagnosticDetail(data?.detail)
    : null;
  return { errorKey, errorDetail };
}

interface QuickInputBarProps {
  disabled?: boolean;
  initialErrorKey?: QuickInputErrorKey | null;
  initialErrorDetail?: string | null;
  onParsedDraft: (draft: QuickParseDraft) => void;
  onManualFallback: (initialText: string) => void;
}

type ParseMode = "text" | "slip" | null;

export function QuickInputBar({
  disabled = false,
  initialErrorKey = null,
  initialErrorDetail = null,
  onParsedDraft,
  onManualFallback,
}: QuickInputBarProps) {
  const t = useTranslations("ledger");
  const prefersReducedMotion = usePrefersReducedMotion();

  const [text, setText] = useState("");
  const [parseMode, setParseMode] = useState<ParseMode>(null);
  const [errorKey, setErrorKey] = useState<QuickInputErrorKey | null>(
    initialErrorKey,
  );
  const [errorDetail, setErrorDetail] = useState<string | null>(() =>
    shouldShowQuickInputDiagnostic(initialErrorKey)
      ? sanitizeDiagnosticDetail(initialErrorDetail)
      : null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = parseMode !== null;

  async function processAiParseResponse(res: Response) {
    const data = (await res.json().catch(() => null)) as
      | { draft?: QuickParseDraft; error?: string; detail?: string }
      | null;

    if (!res.ok || !data?.draft) {
      const resolved = resolveQuickParseError(res.status, data);
      setErrorKey(resolved.errorKey);
      setErrorDetail(resolved.errorDetail);
      return;
    }

    setText("");
    onParsedDraft(data.draft);
  }

  async function submitTextInput(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || isBusy || disabled) {
      return;
    }

    setErrorKey(null);
    setErrorDetail(null);
    setParseMode("text");

    try {
      const res = await fetch("/api/ai/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });

      await processAiParseResponse(res);
    } catch {
      setErrorKey("quickInputGenericError");
      setErrorDetail(null);
    } finally {
      setParseMode(null);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitTextInput(text);
  }

  async function handleSlipFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];
    event.target.value = "";
    if (!selectedFile || isBusy || disabled) {
      return;
    }

    setErrorKey(null);
    setErrorDetail(null);
    setParseMode("slip");

    try {
      const compressedFile = await compressImageFileForUpload(selectedFile);
      if (compressedFile.size > MAX_UPLOAD_PAYLOAD_BYTES) {
        setErrorKey("quickInputFileTooLarge");
        setErrorDetail(null);
        return;
      }

      const formData = new FormData();
      formData.append("file", compressedFile, compressedFile.name);
      const hint = text.trim();
      if (hint.length > 0) {
        formData.append("text", hint);
      }

      const res = await fetch("/api/ai/parse", {
        method: "POST",
        body: formData,
      });

      await processAiParseResponse(res);
    } catch {
      setErrorKey("quickInputGenericError");
      setErrorDetail(null);
    } finally {
      setParseMode(null);
    }
  }

  return (
    <section
      aria-label={t("quickInputLabel")}
      className="rounded-2xl border border-border-subtle bg-surface p-4 space-y-3"
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <label
          htmlFor="quick-input-text"
          className="inline-flex min-w-0 items-center gap-2 text-[13px] font-semibold text-text-primary"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-elevated text-brand-accent">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="truncate">{t("quickInputLabel")}</span>
        </label>

        <Link
          href="/reconcile"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border-subtle bg-elevated px-3 text-[13px] font-semibold text-brand-accent transition-colors hover:border-brand-accent"
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("quickInputReconcileLink")}</span>
        </Link>
      </div>

      <form onSubmit={handleFormSubmit} className="flex min-w-0 items-center gap-2">
        <input
          id="quick-input-text"
          type="text"
          maxLength={1000}
          disabled={isBusy || disabled}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("quickInputPlaceholder")}
          className="h-12 min-h-12 min-w-0 flex-1 rounded-xl border border-border-subtle bg-elevated px-3.5 py-2.5 text-base text-text-primary placeholder:text-text-muted transition-colors disabled:opacity-60"
        />

        <input
          ref={fileInputRef}
          type="file"
          accept={QUICK_INPUT_IMAGE_ACCEPT}
          onChange={(event) => void handleSlipFileChange(event)}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />

        <button
          type="button"
          disabled={isBusy || disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t("quickInputSlipButton")}
          title={t("quickInputSlipButton")}
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-elevated text-text-primary transition-colors hover:border-brand-accent hover:text-brand-accent disabled:opacity-50"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="submit"
          disabled={isBusy || disabled || text.trim().length === 0}
          className="inline-flex h-12 min-h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-50"
        >
          <span>{t("quickInputSubmit")}</span>
        </button>
      </form>

      {parseMode !== null && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl bg-elevated px-3 py-2 text-[13px] font-medium text-brand-accent"
        >
          <Loader2
            className={`h-4 w-4 shrink-0 ${prefersReducedMotion ? "" : "animate-spin"}`}
            aria-hidden="true"
          />
          <span>
            {parseMode === "slip"
              ? t("quickInputParsingSlip")
              : t("quickInputParsingText")}
          </span>
        </div>
      )}

      {errorKey !== null && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-expense bg-elevated px-3 py-2.5 text-[13px] text-status-expense"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {shouldShowQuickInputDiagnostic(errorKey) && errorDetail !== null
                ? `${t(errorKey)} (${errorDetail})`
                : t(errorKey)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setErrorKey(null);
              setErrorDetail(null);
              onManualFallback(text);
            }}
            className="min-h-11 shrink-0 rounded-xl border border-border-subtle bg-surface px-3 text-[13px] font-semibold text-text-primary transition-colors hover:bg-elevated"
          >
            {t("quickInputManualFallback")}
          </button>
        </div>
      )}
    </section>
  );
}
