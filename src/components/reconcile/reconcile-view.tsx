"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  RotateCcw,
  Tag,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { compressImageFileForUpload } from "@/components/ledger/image-compression";
import { sanitizeDiagnosticDetail } from "@/components/ledger/quick-input-bar";
import {
  getCategoryTypeForTransaction,
  resolveCategoryAfterTypeSwitch,
} from "@/components/ledger/transaction-sheet";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";
import { DateField, SelectField } from "@/components/ui/form-fields";
import type { TransactionType, WalletType } from "@/db/finance-schema";
import { formatShortTransactionDate, isValidIsoDate } from "@/domain/billing-cycle";
import { MAX_UPLOAD_PAYLOAD_BYTES } from "@/domain/file-validation";
import type {
  ReconcileConfirmResult,
  ReconcileMatchStatus,
  ReconcileParseResult,
  ReconcileReviewItem,
  SerializedCategory,
  SerializedWallet,
} from "@/domain/ledger-types";
import {
  formatSatang,
  parseBahtToSatang,
  satangToInputString,
} from "@/domain/money";
import type { ReconcileConfirmActionInput } from "@/lib/validation/finance";

export const MAX_RECONCILE_SCREENSHOT_FILES = 6;
const CONFIRM_BATCH_LIMIT = 200;

export type ReconcileUploadKind = "csv" | "pdf" | "image";

export type ReconcileClientErrorKey =
  | "clientErrorNoWallet"
  | "clientErrorNoFiles"
  | "clientErrorTooManyFiles"
  | "clientErrorMixedFiles"
  | "clientErrorUnsupportedFile"
  | "clientErrorPayloadTooLarge"
  | "errorPdfPasswordRequired"
  | "errorInvalidPdfPassword"
  | "errorAiNotConfigured"
  | "errorRateLimited"
  | "errorParseFailed"
  | "errorGeneric";

export interface ReconcileDraftEntry {
  candidateId: string;
  status: ReconcileMatchStatus;
  action: "LINK" | "CREATE" | "SKIP";
  selectedTransactionId: string;
  type: TransactionType;
  transferDirection: "OUTBOUND" | "INBOUND";
  amountInput: string;
  merchant: string;
  transactionDate: string;
  categoryId: string;
  fromWalletId: string;
  toWalletId: string;
  note: string;
}

export function detectSingleUploadKind(file: {
  name: string;
  type: string;
}): ReconcileUploadKind | null {
  const lowerName = file.name.trim().toLowerCase();
  const lowerMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";

  if (
    lowerName.endsWith(".csv") ||
    lowerMime === "text/csv" ||
    lowerMime === "application/csv"
  ) {
    return "csv";
  }
  if (lowerName.endsWith(".pdf") || lowerMime === "application/pdf") {
    return "pdf";
  }
  if (
    lowerName.endsWith(".jpg") ||
    lowerName.endsWith(".jpeg") ||
    lowerName.endsWith(".png") ||
    lowerName.endsWith(".webp") ||
    lowerName.endsWith(".heic") ||
    lowerName.endsWith(".heif") ||
    lowerMime === "image/jpeg" ||
    lowerMime === "image/jpg" ||
    lowerMime === "image/png" ||
    lowerMime === "image/webp" ||
    lowerMime === "image/heic" ||
    lowerMime === "image/heif" ||
    lowerMime === "image/heic-sequence" ||
    lowerMime === "image/heif-sequence"
  ) {
    return "image";
  }
  return null;
}

export function classifySelectedFiles(
  files: ReadonlyArray<{ name: string; type: string }>,
):
  | { ok: true; kind: ReconcileUploadKind }
  | { ok: false; errorKey: ReconcileClientErrorKey } {
  if (files.length === 0) {
    return { ok: false, errorKey: "clientErrorNoFiles" };
  }

  const kinds: ReconcileUploadKind[] = [];
  for (const file of files) {
    const kind = detectSingleUploadKind(file);
    if (!kind) {
      return { ok: false, errorKey: "clientErrorUnsupportedFile" };
    }
    kinds.push(kind);
  }

  const firstKind = kinds[0];
  if (!firstKind) {
    return { ok: false, errorKey: "clientErrorNoFiles" };
  }

  if (kinds.some((k) => k !== firstKind)) {
    return { ok: false, errorKey: "clientErrorMixedFiles" };
  }

  if ((firstKind === "csv" || firstKind === "pdf") && files.length > 1) {
    return { ok: false, errorKey: "clientErrorMixedFiles" };
  }

  if (firstKind === "image" && files.length > MAX_RECONCILE_SCREENSHOT_FILES) {
    return { ok: false, errorKey: "clientErrorTooManyFiles" };
  }

  return { ok: true, kind: firstKind };
}

export function mapReconcileParseError(
  status: number,
  errorCode?: string | null,
): { errorKey: ReconcileClientErrorKey; revealPassword: boolean } {
  if (errorCode === "PDF_PASSWORD_REQUIRED") {
    return { errorKey: "errorPdfPasswordRequired", revealPassword: true };
  }
  if (errorCode === "INVALID_PDF_PASSWORD" || status === 401) {
    return { errorKey: "errorInvalidPdfPassword", revealPassword: true };
  }
  if (status === 503 || errorCode === "AI_NOT_CONFIGURED") {
    return { errorKey: "errorAiNotConfigured", revealPassword: false };
  }
  if (status === 429 || errorCode === "RATE_LIMITED") {
    return { errorKey: "errorRateLimited", revealPassword: false };
  }
  if (status === 413 || errorCode === "PAYLOAD_TOO_LARGE") {
    return { errorKey: "clientErrorPayloadTooLarge", revealPassword: false };
  }
  if (status === 422 || errorCode === "AI_PARSE_FAILED") {
    return { errorKey: "errorParseFailed", revealPassword: false };
  }
  return { errorKey: "errorGeneric", revealPassword: false };
}

export function resolveReconcileParseError(
  status: number,
  data: { error?: unknown; detail?: unknown } | null | undefined,
): {
  errorKey: ReconcileClientErrorKey;
  errorDetail: string | null;
  revealPassword: boolean;
} {
  const errorCode = typeof data?.error === "string" ? data.error : null;
  const mapped = mapReconcileParseError(status, errorCode);
  return {
    ...mapped,
    errorDetail:
      mapped.errorKey === "errorGeneric"
        ? sanitizeDiagnosticDetail(data?.detail)
        : null,
  };
}

export function buildInitialReviewDrafts(
  items: readonly ReconcileReviewItem[],
  options?: { canTransfer?: boolean },
): ReconcileDraftEntry[] {
  const canTransfer = options?.canTransfer !== false;

  return items.map((item) => {
    const baseAction: ReconcileDraftEntry["action"] =
      item.status === "MATCHED"
        ? "SKIP"
        : item.status === "POSSIBLE_MATCH"
          ? item.matchedTransactionId
            ? "LINK"
            : "CREATE"
          : "CREATE";
    const defaultAction: ReconcileDraftEntry["action"] =
      item.candidate.type === "TRANSFER" && !canTransfer
        ? "SKIP"
        : baseAction;

    return {
      candidateId: item.candidateId,
      status: item.status,
      action: defaultAction,
      selectedTransactionId:
        item.matchedTransactionId ?? item.candidates[0]?.id ?? "",
      type: item.candidate.type,
      transferDirection: item.candidate.transferDirection ?? "OUTBOUND",
      amountInput: satangToInputString(item.candidate.amountSatang),
      merchant: item.candidate.merchant,
      transactionDate: item.candidate.transactionDate,
      categoryId:
        item.candidate.type === "TRANSFER"
          ? ""
          : (item.candidate.suggestedCategoryId ?? ""),
      fromWalletId: "",
      toWalletId: "",
      note: item.candidate.note ?? "",
    };
  });
}

export type ReconcileValidationErrorKey =
  | "validationRowError"
  | "validationDuplicateLinkError";

export function validateAndBuildConfirmActions(
  drafts: readonly ReconcileDraftEntry[],
  walletId: string,
): {
  valid: boolean;
  errorKey: ReconcileValidationErrorKey | null;
  invalidCandidateIds: Set<string>;
  actions: ReconcileConfirmActionInput[];
} {
  const invalidCandidateIds = new Set<string>();
  const actions: ReconcileConfirmActionInput[] = [];
  const seenLinkTargets = new Map<string, string>();
  let hasDuplicateLink = false;
  let hasRowError = false;

  for (const draft of drafts) {
    if (draft.action === "SKIP") {
      actions.push({
        action: "SKIP",
        candidateId: draft.candidateId,
      });
      continue;
    }

    if (draft.action === "LINK") {
      if (!draft.selectedTransactionId) {
        invalidCandidateIds.add(draft.candidateId);
        hasRowError = true;
        continue;
      }
      const existingOwner = seenLinkTargets.get(draft.selectedTransactionId);
      if (existingOwner) {
        hasDuplicateLink = true;
        invalidCandidateIds.add(existingOwner);
        invalidCandidateIds.add(draft.candidateId);
        continue;
      }
      seenLinkTargets.set(draft.selectedTransactionId, draft.candidateId);
      actions.push({
        action: "LINK",
        candidateId: draft.candidateId,
        transactionId: draft.selectedTransactionId,
      });
      continue;
    }

    const amountSatang = parseBahtToSatang(draft.amountInput);
    const trimmedMerchant = draft.merchant.trim();
    const trimmedNote = draft.note.trim();
    const isInboundTransfer = draft.transferDirection === "INBOUND";
    const isTransferValid =
      draft.type !== "TRANSFER" ||
      (isInboundTransfer
        ? draft.fromWalletId.length > 0 && draft.fromWalletId !== walletId
        : draft.toWalletId.length > 0 && draft.toWalletId !== walletId);

    if (
      amountSatang === null ||
      amountSatang <= 0 ||
      trimmedMerchant.length === 0 ||
      trimmedMerchant.length > 120 ||
      !isValidIsoDate(draft.transactionDate) ||
      !isTransferValid
    ) {
      invalidCandidateIds.add(draft.candidateId);
      hasRowError = true;
      continue;
    }

    actions.push({
      action: "CREATE",
      candidateId: draft.candidateId,
      type: draft.type,
      amountSatang,
      fromWalletId:
        draft.type === "TRANSFER" && isInboundTransfer
          ? draft.fromWalletId
          : null,
      toWalletId:
        draft.type === "TRANSFER" && !isInboundTransfer
          ? draft.toWalletId
          : null,
      categoryId:
        draft.type === "TRANSFER" || draft.categoryId.length === 0
          ? null
          : draft.categoryId,
      merchant: trimmedMerchant,
      note: trimmedNote.length > 0 ? trimmedNote.slice(0, 500) : null,
      transactionDate: draft.transactionDate,
    });
  }

  const errorKey: ReconcileValidationErrorKey | null = hasDuplicateLink
    ? "validationDuplicateLinkError"
    : hasRowError
      ? "validationRowError"
      : null;

  return {
    valid: invalidCandidateIds.size === 0,
    errorKey,
    invalidCandidateIds,
    actions,
  };
}

export function applyConfirmedBatchToState(
  preview: ReconcileParseResult | null,
  drafts: readonly ReconcileDraftEntry[],
  confirmedCandidateIds: ReadonlySet<string>,
): {
  nextPreview: ReconcileParseResult | null;
  nextDrafts: ReconcileDraftEntry[];
} {
  if (confirmedCandidateIds.size === 0) {
    return {
      nextPreview: preview,
      nextDrafts: [...drafts],
    };
  }
  return {
    nextPreview: preview
      ? {
          ...preview,
          items: preview.items.filter(
            (item) => !confirmedCandidateIds.has(item.candidateId),
          ),
        }
      : null,
    nextDrafts: drafts.filter(
      (draft) => !confirmedCandidateIds.has(draft.candidateId),
    ),
  };
}

export function countUncategorizedCreateDrafts(
  drafts: readonly Pick<ReconcileDraftEntry, "action" | "type" | "categoryId">[],
): number {
  let count = 0;
  for (const draft of drafts) {
    if (
      draft.action === "CREATE" &&
      draft.type !== "TRANSFER" &&
      draft.categoryId.trim().length === 0
    ) {
      count += 1;
    }
  }
  return count;
}

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(0)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

interface ReconcileViewProps {
  initialWallets: SerializedWallet[];
  initialCategories: SerializedCategory[];
  locale: "th" | "en";
  initialParseErrorKey?: ReconcileClientErrorKey | null;
  initialParseErrorDetail?: string | null;
}

export function ReconcileView({
  initialWallets,
  initialCategories,
  locale,
  initialParseErrorKey = null,
  initialParseErrorDetail = null,
}: ReconcileViewProps) {
  const router = useRouter();
  const t = useTranslations("reconcile");
  const tCommon = useTranslations("common");

  const activeWallets = useMemo(
    () => initialWallets.filter((w) => w.isActive),
    [initialWallets],
  );

  const [walletId, setWalletId] = useState<string>(activeWallets[0]?.id ?? "");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadKind, setUploadKind] = useState<ReconcileUploadKind | null>(null);
  const [pdfPassword, setPdfPassword] = useState("");
  const [showPdfPasswordField, setShowPdfPasswordField] = useState(false);

  const [isParsing, setIsParsing] = useState(false);
  const [parseErrorKey, setParseErrorKey] =
    useState<ReconcileClientErrorKey | null>(initialParseErrorKey);
  const [parseErrorDetail, setParseErrorDetail] = useState<string | null>(() =>
    initialParseErrorKey === "errorGeneric"
      ? sanitizeDiagnosticDetail(initialParseErrorDetail)
      : null,
  );

  const [preview, setPreview] = useState<ReconcileParseResult | null>(null);
  const [drafts, setDrafts] = useState<ReconcileDraftEntry[]>([]);
  const [invalidCandidateIds, setInvalidCandidateIds] = useState<Set<string>>(
    () => new Set(),
  );

  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirmResult, setConfirmResult] =
    useState<ReconcileConfirmResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const partialConfirmTotalsRef = useRef<ReconcileConfirmResult>({
    linkedCount: 0,
    createdCount: 0,
    skippedCount: 0,
  });

  const categoryMap = useMemo(
    () => new Map(initialCategories.map((c) => [c.id, c])),
    [initialCategories],
  );

  const selectedWallet = useMemo(
    () =>
      activeWallets.find((w) => w.id === (preview?.walletId ?? walletId)) ??
      null,
    [activeWallets, preview, walletId],
  );

  const destinationWallets = useMemo(
    () => activeWallets.filter((w) => w.id !== walletId),
    [activeWallets, walletId],
  );

  const canTransfer = destinationWallets.length > 0;

  const actionCounts = useMemo(() => {
    let linkCount = 0;
    let createCount = 0;
    let skipCount = 0;
    for (const d of drafts) {
      if (d.action === "LINK") {
        linkCount += 1;
      } else if (d.action === "CREATE") {
        createCount += 1;
      } else {
        skipCount += 1;
      }
    }
    return { linkCount, createCount, skipCount };
  }, [drafts]);

  const uncategorizedCreateCount = useMemo(
    () => countUncategorizedCreateDrafts(drafts),
    [drafts],
  );

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    const files = fileList ? Array.from(fileList) : [];
    event.target.value = "";

    if (files.length === 0) {
      return;
    }

    const classified = classifySelectedFiles(files);
    if (!classified.ok) {
      setParseErrorKey(classified.errorKey);
      setParseErrorDetail(null);
      return;
    }

    setParseErrorKey(null);
    setParseErrorDetail(null);
    setSelectedFiles(files);
    setUploadKind(classified.kind);
    setShowPdfPasswordField(classified.kind === "pdf");
    if (classified.kind !== "pdf") {
      setPdfPassword("");
    }
    setPreview(null);
    setDrafts([]);
    partialConfirmTotalsRef.current = {
      linkedCount: 0,
      createdCount: 0,
      skippedCount: 0,
    };
    setConfirmResult(null);
    setConfirmError(null);
  }

  function handleClearFiles() {
    setSelectedFiles([]);
    setUploadKind(null);
    setPdfPassword("");
    setShowPdfPasswordField(false);
    setParseErrorKey(null);
    setParseErrorDetail(null);
    setPreview(null);
    setDrafts([]);
    setInvalidCandidateIds(new Set());
    partialConfirmTotalsRef.current = {
      linkedCount: 0,
      createdCount: 0,
      skippedCount: 0,
    };
    setConfirmResult(null);
    setConfirmError(null);
  }

  async function runParseStatement() {
    if (!walletId) {
      setParseErrorKey("clientErrorNoWallet");
      setParseErrorDetail(null);
      return;
    }

    const classified = classifySelectedFiles(selectedFiles);
    if (!classified.ok) {
      setParseErrorKey(classified.errorKey);
      setParseErrorDetail(null);
      return;
    }

    setIsParsing(true);
    setParseErrorKey(null);
    setParseErrorDetail(null);
    setConfirmResult(null);
    setConfirmError(null);

    try {
      const preparedFiles =
        classified.kind === "image"
          ? await Promise.all(
              selectedFiles.map((file) => compressImageFileForUpload(file)),
            )
          : selectedFiles;

      let totalBytes = 0;
      for (const file of preparedFiles) {
        totalBytes += file.size;
      }
      if (totalBytes > MAX_UPLOAD_PAYLOAD_BYTES) {
        setParseErrorKey("clientErrorPayloadTooLarge");
        setParseErrorDetail(null);
        return;
      }

      const formData = new FormData();
      formData.append("walletId", walletId);
      if (
        (classified.kind === "pdf" || showPdfPasswordField) &&
        pdfPassword.length > 0
      ) {
        formData.append("pdfPassword", pdfPassword);
      }
      for (const file of preparedFiles) {
        formData.append("files", file, file.name);
      }

      const res = await fetch("/api/reconcile/parse", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json().catch(() => null)) as
        | { result?: ReconcileParseResult; error?: string; detail?: string }
        | null;

      if (!res.ok || !data?.result) {
        const mapped = resolveReconcileParseError(res.status, data);
        setParseErrorKey(mapped.errorKey);
        setParseErrorDetail(mapped.errorDetail);
        if (mapped.revealPassword) {
          setShowPdfPasswordField(true);
        }
        return;
      }

      // Clear RAM-only password input as soon as statement parsing succeeds
      setPdfPassword("");
      partialConfirmTotalsRef.current = {
        linkedCount: 0,
        createdCount: 0,
        skippedCount: 0,
      };
      const parsedResult = data.result;
      const parsedCanTransfer = activeWallets.some(
        (w) => w.id !== parsedResult.walletId,
      );
      setPreview(parsedResult);
      setDrafts(
        buildInitialReviewDrafts(parsedResult.items, {
          canTransfer: parsedCanTransfer,
        }),
      );
      setInvalidCandidateIds(new Set());
    } catch {
      setParseErrorKey("errorGeneric");
      setParseErrorDetail(null);
    } finally {
      setIsParsing(false);
    }
  }

  function handleParseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runParseStatement();
  }

  function updateDraft(
    candidateId: string,
    updater: (prev: ReconcileDraftEntry) => ReconcileDraftEntry,
  ) {
    setDrafts((current) =>
      current.map((entry) =>
        entry.candidateId === candidateId ? updater(entry) : entry,
      ),
    );
    setInvalidCandidateIds((prev) => {
      if (!prev.has(candidateId)) {
        return prev;
      }
      const next = new Set(prev);
      next.delete(candidateId);
      return next;
    });
    setConfirmError(null);
  }

  async function handleConfirmReconciliation() {
    if (!preview || isConfirming || drafts.length === 0) {
      return;
    }

    const validation = validateAndBuildConfirmActions(drafts, preview.walletId);
    if (!validation.valid) {
      setInvalidCandidateIds(validation.invalidCandidateIds);
      setConfirmError(t(validation.errorKey ?? "validationRowError"));
      return;
    }

    setIsConfirming(true);
    setConfirmError(null);

    const aggregated: ReconcileConfirmResult = {
      linkedCount: partialConfirmTotalsRef.current.linkedCount,
      createdCount: partialConfirmTotalsRef.current.createdCount,
      skippedCount: partialConfirmTotalsRef.current.skippedCount,
    };
    const confirmedInAttempt = new Set<string>();

    const persistPartialProgress = () => {
      if (confirmedInAttempt.size === 0) {
        return;
      }
      partialConfirmTotalsRef.current = { ...aggregated };
      const { nextPreview, nextDrafts } = applyConfirmedBatchToState(
        preview,
        drafts,
        confirmedInAttempt,
      );
      setPreview(nextPreview);
      setDrafts(nextDrafts);
    };

    try {
      for (
        let offset = 0;
        offset < validation.actions.length;
        offset += CONFIRM_BATCH_LIMIT
      ) {
        const batch = validation.actions.slice(
          offset,
          offset + CONFIRM_BATCH_LIMIT,
        );
        const res = await fetch("/api/reconcile/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            walletId: preview.walletId,
            actions: batch,
          }),
        });

        const data = (await res.json().catch(() => null)) as
          | { result?: ReconcileConfirmResult; error?: string }
          | null;

        if (!res.ok || !data?.result) {
          persistPartialProgress();
          setConfirmError(t("confirmError"));
          return;
        }

        aggregated.linkedCount += data.result.linkedCount;
        aggregated.createdCount += data.result.createdCount;
        aggregated.skippedCount += data.result.skippedCount;
        for (const action of batch) {
          confirmedInAttempt.add(action.candidateId);
        }
      }

      partialConfirmTotalsRef.current = {
        linkedCount: 0,
        createdCount: 0,
        skippedCount: 0,
      };
      setConfirmResult(aggregated);
      router.refresh();
    } catch {
      persistPartialProgress();
      setConfirmError(t("confirmError"));
    } finally {
      setIsConfirming(false);
    }
  }

  if (activeWallets.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[22px] font-semibold text-text-primary">
            {t("pageTitle")}
          </h1>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-elevated px-3.5 text-[14px] font-medium text-text-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t("backToLedger")}</span>
          </Link>
        </div>

        <section className="rounded-2xl border border-border-subtle bg-surface p-6 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-elevated text-text-secondary">
            <MaewsaveMark size={36} decorative />
          </div>
          <div className="space-y-2">
            <h2 className="text-[18px] font-semibold text-text-primary">
              {t("emptyNoWalletsTitle")}
            </h2>
            <p className="text-[14px] text-text-secondary">
              {t("emptyNoWalletsDescription")}
            </p>
          </div>
          <Link
            href="/settings"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-accent px-5 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85"
          >
            {t("goToSettings")}
          </Link>
        </section>
      </div>
    );
  }

  const matchedItems = preview
    ? preview.items.filter((item) => item.status === "MATCHED")
    : [];
  const possibleItems = preview
    ? preview.items.filter((item) => item.status === "POSSIBLE_MATCH")
    : [];
  const newItems = preview
    ? preview.items.filter((item) => item.status === "NEW")
    : [];

  const draftById = new Map(drafts.map((d) => [d.candidateId, d]));

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h1 className="text-[22px] font-semibold text-text-primary">
            {t("pageTitle")}
          </h1>
          <p className="text-[14px] text-text-secondary">{t("pageSubtitle")}</p>
        </div>
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-elevated px-3.5 text-[14px] font-medium text-text-primary transition-colors hover:text-brand-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t("backToLedger")}</span>
        </Link>
      </div>

      {confirmResult ? (
        <section className="rounded-2xl border border-status-income bg-surface p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-elevated text-status-income">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-[18px] font-semibold text-text-primary">
                {t("successTitle")}
              </h2>
              <p className="text-[13px] text-text-secondary">
                {activeWallets.find((w) => w.id === preview?.walletId)?.alias ??
                  ""}
              </p>
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
            <div className="min-w-0 rounded-xl bg-elevated p-3 text-center">
              <p className="break-words text-[12px] text-text-secondary">
                {t("successLinked")}
              </p>
              <p className="text-[20px] font-bold tabular-nums text-status-income">
                {confirmResult.linkedCount}
              </p>
            </div>
            <div className="min-w-0 rounded-xl bg-elevated p-3 text-center">
              <p className="break-words text-[12px] text-text-secondary">
                {t("successCreated")}
              </p>
              <p className="text-[20px] font-bold tabular-nums text-status-transfer">
                {confirmResult.createdCount}
              </p>
            </div>
            <div className="min-w-0 rounded-xl bg-elevated p-3 text-center">
              <p className="break-words text-[12px] text-text-secondary">
                {t("successSkipped")}
              </p>
              <p className="text-[20px] font-bold tabular-nums text-text-primary">
                {confirmResult.skippedCount}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85"
            >
              {t("backToLedger")}
            </Link>
            <button
              type="button"
              onClick={handleClearFiles}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-border-subtle bg-elevated px-4 text-[14px] font-semibold text-text-primary"
            >
              {t("uploadAnotherButton")}
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleParseSubmit}
          className="min-w-0 rounded-2xl border border-border-subtle bg-surface p-4 space-y-4"
        >
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <label
                htmlFor="reconcile-wallet"
                className="block text-[13px] font-medium text-text-secondary"
              >
                {t("walletLabel")}
              </label>
              <SelectField
                id="reconcile-wallet"
                value={walletId}
                disabled={isParsing || isConfirming}
                onChange={(event) => {
                  setWalletId(event.target.value);
                  setPreview(null);
                  setDrafts([]);
                  setParseErrorKey(null);
                  setParseErrorDetail(null);
                  setConfirmError(null);
                  setInvalidCandidateIds(new Set());
                  partialConfirmTotalsRef.current = {
                    linkedCount: 0,
                    createdCount: 0,
                    skippedCount: 0,
                  };
                }}
              >
                {activeWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.alias}
                  </option>
                ))}
              </SelectField>
            </div>

            <div className="min-w-0 space-y-2">
              <label
                htmlFor="reconcile-file-input"
                className="block text-[13px] font-medium text-text-secondary"
              >
                {t("uploadLabel")}
              </label>

              <input
                ref={fileInputRef}
                id="reconcile-file-input"
                type="file"
                multiple
                accept=".csv,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,text/csv,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"
                disabled={isParsing || isConfirming}
                onChange={handleFileSelection}
                className="hidden"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isParsing || isConfirming}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-elevated px-4 text-[14px] font-semibold text-text-primary transition-colors hover:text-brand-accent disabled:opacity-60"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{t("chooseFilesButton")}</span>
                </button>

                {selectedFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={isParsing || isConfirming}
                    onClick={handleClearFiles}
                    className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-surface px-4 text-[14px] font-medium text-text-secondary hover:text-text-primary disabled:opacity-60"
                  >
                    {t("clearFilesButton")}
                  </button>
                )}
              </div>
              <p className="text-[12px] text-text-secondary">{t("uploadHint")}</p>
            </div>
          </div>

          {selectedFiles.length > 0 && (
            <div className="rounded-xl border border-border-subtle bg-elevated p-3 space-y-2">
              <p className="text-[13px] font-semibold tabular-nums text-text-primary">
                {t("selectedFilesCount", { count: selectedFiles.length })}
              </p>
              <ul className="space-y-1">
                {selectedFiles.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 text-[13px] text-text-secondary"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 truncate">
                      <FileSpreadsheet
                        className="h-4 w-4 shrink-0 text-brand-accent"
                        aria-hidden="true"
                      />
                      <span className="truncate">{file.name}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-text-muted">
                      {formatBytesLabel(file.size)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(uploadKind === "pdf" || showPdfPasswordField) && (
            <div className="space-y-2 rounded-xl border border-border-subtle bg-elevated p-3.5">
              <label
                htmlFor="reconcile-pdf-password"
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-primary"
              >
                <Lock className="h-4 w-4 text-brand-accent" aria-hidden="true" />
                <span>
                  {t("pdfPasswordLabel")} ({tCommon("optional")})
                </span>
              </label>
              <input
                id="reconcile-pdf-password"
                type="password"
                autoComplete="off"
                maxLength={128}
                disabled={isParsing || isConfirming}
                value={pdfPassword}
                onChange={(event) => setPdfPassword(event.target.value)}
                placeholder={t("pdfPasswordPlaceholder")}
                className="min-h-12 w-full rounded-xl border border-border-subtle bg-surface px-4 text-base text-text-primary placeholder:text-text-muted"
              />
              <p className="text-[12px] text-text-secondary">
                {t("pdfPasswordRamHint")}
              </p>
            </div>
          )}

          {parseErrorKey && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-expense bg-elevated p-3.5 text-[13px] text-status-expense"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {parseErrorKey === "clientErrorTooManyFiles"
                    ? t(parseErrorKey, { max: MAX_RECONCILE_SCREENSHOT_FILES })
                    : parseErrorKey === "errorGeneric" &&
                        parseErrorDetail !== null
                      ? `${t(parseErrorKey)} (${parseErrorDetail})`
                      : t(parseErrorKey)}
                </span>
              </div>

              {selectedFiles.length > 0 && (
                <button
                  type="button"
                  disabled={isParsing}
                  onClick={() => void runParseStatement()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-[13px] font-semibold text-text-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tCommon("retry")}</span>
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isParsing || isConfirming || selectedFiles.length === 0}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-accent px-4 text-[15px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-50"
          >
            {t("parseButton")}
          </button>
        </form>
      )}

      {isParsing && <FatCatLoader label={t("parsingLoader")} />}

      {!isParsing && preview && !confirmResult && (
        <div className="space-y-4">
          {preview.dedupRemovedCount > 0 && (
            <div
              role="status"
              className="rounded-2xl border border-border-subtle bg-surface px-4 py-3 text-[13px] font-medium text-brand-accent"
            >
              {t("dedupNotice", { count: preview.dedupRemovedCount })}
            </div>
          )}

          {preview.items.length === 0 ? (
            <section className="rounded-2xl border border-border-subtle bg-surface p-6 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-elevated text-text-secondary">
                <MaewsaveMark size={36} decorative />
              </div>
              <div className="space-y-2">
                <h2 className="text-[18px] font-semibold text-text-primary">
                  {t("emptyParsedTitle")}
                </h2>
                <p className="text-[14px] text-text-secondary">
                  {t("emptyParsedDescription")}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearFiles}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-accent px-5 text-[14px] font-semibold text-brand-accent-fg"
              >
                {t("uploadAnotherButton")}
              </button>
            </section>
          ) : (
            <>
              <section className="min-w-0 rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
                <h2 className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t("summaryTitle")}
                </h2>
                <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
                  <div className="min-w-0 rounded-xl bg-elevated p-3">
                    <p className="break-words text-[12px] text-text-secondary">
                      {t("summaryMatched")}
                    </p>
                    <p className="text-[20px] font-bold tabular-nums text-status-income">
                      {preview.summary.matchedCount}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl bg-elevated p-3">
                    <p className="break-words text-[12px] text-text-secondary">
                      {t("summaryPossible")}
                    </p>
                    <p className="text-[20px] font-bold tabular-nums text-status-warning">
                      {preview.summary.possibleMatchCount}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-xl bg-elevated p-3">
                    <p className="break-words text-[12px] text-text-secondary">
                      {t("summaryNew")}
                    </p>
                    <p className="text-[20px] font-bold tabular-nums text-status-transfer">
                      {preview.summary.newCount}
                    </p>
                  </div>
                </div>
              </section>

              {possibleItems.length > 0 && (
                <section className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[15px] font-semibold text-text-primary">
                      {t("sectionPossibleTitle", {
                        count: possibleItems.length,
                      })}
                    </h2>
                    <p className="text-[13px] text-text-secondary">
                      {t("sectionPossibleHint")}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {possibleItems.map((item) => {
                      const draft = draftById.get(item.candidateId);
                      if (!draft) {
                        return null;
                      }
                      const isInvalid = invalidCandidateIds.has(item.candidateId);
                      const selectedCandidate =
                        item.candidates.find(
                          (c) => c.id === draft.selectedTransactionId,
                        ) ?? item.matchedTransaction;

                      return (
                        <article
                          key={item.candidateId}
                          className={`min-w-0 rounded-2xl border bg-surface p-4 space-y-3 ${
                            isInvalid
                              ? "border-status-expense"
                              : "border-status-warning"
                          }`}
                        >
                          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="min-w-0 rounded-xl bg-elevated p-3 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[12px] font-semibold uppercase tracking-wider text-text-secondary">
                                  {t("statementEntryLabel")}
                                </span>
                                {item.dateDiffDays !== null && (
                                  <span className="rounded-lg bg-surface px-2 py-0.5 text-[12px] font-semibold tabular-nums text-status-warning">
                                    {t("dateDiffLabel", {
                                      days: Math.abs(item.dateDiffDays),
                                    })}
                                  </span>
                                )}
                              </div>
                              <p className="text-[15px] font-semibold text-text-primary">
                                {item.candidate.merchant}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-[13px] tabular-nums text-text-secondary">
                                <span>
                                  {formatShortTransactionDate(
                                    item.candidate.transactionDate,
                                    locale,
                                  )}
                                </span>
                                <span className="font-semibold text-text-primary">
                                  {formatSatang(item.candidate.amountSatang)}
                                </span>
                              </div>
                            </div>

                            {selectedCandidate && (
                              <div className="min-w-0 rounded-xl bg-elevated p-3 space-y-1">
                                <span className="text-[12px] font-semibold uppercase tracking-wider text-text-secondary">
                                  {t("ledgerCandidateLabel")}
                                </span>
                                <p className="text-[15px] font-semibold text-text-primary">
                                  {selectedCandidate.merchant}
                                </p>
                                <div className="flex items-center justify-between gap-2 text-[13px] tabular-nums text-text-secondary">
                                  <span>
                                    {formatShortTransactionDate(
                                      selectedCandidate.transactionDate,
                                      locale,
                                    )}
                                  </span>
                                  <span className="font-semibold text-text-primary">
                                    {formatSatang(selectedCandidate.amountSatang)}
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>

                          {item.candidates.length > 1 && draft.action === "LINK" && (
                            <div className="min-w-0 space-y-1.5">
                              <label
                                htmlFor={`cand-select-${item.candidateId}`}
                                className="block text-[12px] font-medium text-text-secondary"
                              >
                                {t("selectCandidateLabel")}
                              </label>
                              <SelectField
                                id={`cand-select-${item.candidateId}`}
                                value={draft.selectedTransactionId}
                                onChange={(event) =>
                                  updateDraft(item.candidateId, (prev) => ({
                                    ...prev,
                                    selectedTransactionId: event.target.value,
                                  }))
                                }
                              >
                                {item.candidates.map((cand) => (
                                  <option key={cand.id} value={cand.id}>
                                    {cand.transactionDate} · {cand.merchant} (
                                    {formatSatang(cand.amountSatang)})
                                  </option>
                                ))}
                              </SelectField>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2">
                            {(
                              [
                                { value: "LINK", label: t("actionLink") },
                                { value: "CREATE", label: t("actionAddNew") },
                                { value: "SKIP", label: t("actionSkip") },
                              ] as const
                            ).map((option) => {
                              const selected = draft.action === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  aria-pressed={selected}
                                  disabled={
                                    option.value === "LINK" &&
                                    !draft.selectedTransactionId
                                  }
                                  onClick={() =>
                                    updateDraft(item.candidateId, (prev) => ({
                                      ...prev,
                                      action: option.value,
                                    }))
                                  }
                                  className={`min-h-11 min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:basis-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug transition-colors disabled:opacity-40 ${
                                    selected
                                      ? "bg-brand-accent text-brand-accent-fg"
                                      : "bg-elevated text-text-secondary hover:text-text-primary"
                                  }`}
                                >
                                  {option.label}
                                </button>
                              );
                            })}
                          </div>

                          {draft.action === "CREATE" && (
                            <EditableReconcileFields
                              draft={draft}
                              categories={initialCategories}
                              destinationWallets={destinationWallets}
                              selectedWalletType={selectedWallet?.type ?? null}
                              canTransfer={canTransfer}
                              onChange={(updater) =>
                                updateDraft(item.candidateId, updater)
                              }
                            />
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {newItems.length > 0 && (
                <section className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[15px] font-semibold text-text-primary">
                      {t("sectionNewTitle", { count: newItems.length })}
                    </h2>
                    <p className="text-[13px] text-text-secondary">
                      {t("sectionNewHint")}
                    </p>
                  </div>

                  <div className="space-y-3">
                    {newItems.map((item) => {
                      const draft = draftById.get(item.candidateId);
                      if (!draft) {
                        return null;
                      }
                      const isInvalid = invalidCandidateIds.has(item.candidateId);

                      return (
                        <article
                          key={item.candidateId}
                          className={`min-w-0 rounded-2xl border bg-surface p-4 space-y-3 ${
                            isInvalid
                              ? "border-status-expense"
                              : "border-border-subtle"
                          }`}
                        >
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                            <span className="text-[13px] font-semibold tabular-nums text-text-secondary">
                              {formatShortTransactionDate(
                                item.candidate.transactionDate,
                                locale,
                              )}{" "}
                              · {formatSatang(item.candidate.amountSatang)}
                            </span>

                            <div className="grid grid-cols-2 gap-2">
                              {(
                                [
                                  { value: "CREATE", label: t("actionAdd") },
                                  { value: "SKIP", label: t("actionSkip") },
                                ] as const
                              ).map((option) => {
                                const selected = draft.action === option.value;
                                return (
                                  <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() =>
                                      updateDraft(item.candidateId, (prev) => ({
                                        ...prev,
                                        action: option.value,
                                      }))
                                    }
                                    className={`min-h-11 rounded-xl px-4 text-[13px] font-semibold transition-colors ${
                                      selected
                                        ? "bg-brand-accent text-brand-accent-fg"
                                        : "bg-elevated text-text-secondary hover:text-text-primary"
                                    }`}
                                  >
                                    {option.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {draft.action === "CREATE" && (
                            <EditableReconcileFields
                              draft={draft}
                              categories={initialCategories}
                              destinationWallets={destinationWallets}
                              selectedWalletType={selectedWallet?.type ?? null}
                              canTransfer={canTransfer}
                              onChange={(updater) =>
                                updateDraft(item.candidateId, updater)
                              }
                            />
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {matchedItems.length > 0 && (
                <section className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[15px] font-semibold text-text-primary">
                      {t("sectionMatchedTitle", { count: matchedItems.length })}
                    </h2>
                    <p className="text-[13px] text-text-secondary">
                      {t("sectionMatchedHint")}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
                    <ul className="divide-y divide-border-subtle">
                      {matchedItems.map((item) => {
                        const matchedCat = item.matchedTransaction?.categoryId
                          ? categoryMap.get(item.matchedTransaction.categoryId)
                          : undefined;
                        return (
                          <li
                            key={item.candidateId}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="truncate text-[14px] font-medium text-text-primary">
                                {item.candidate.merchant}
                              </p>
                              <p className="text-[12px] tabular-nums text-text-secondary">
                                {formatShortTransactionDate(
                                  item.candidate.transactionDate,
                                  locale,
                                )}
                                {matchedCat ? ` · ${matchedCat.name}` : ""}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <span className="rounded-lg bg-elevated px-2.5 py-1 text-[12px] font-medium text-status-income">
                                {item.matchedTransaction?.isReconciled
                                  ? t("alreadyReconciledBadge")
                                  : t("skippedMatchedBadge")}
                              </span>
                              <span className="text-[14px] font-semibold tabular-nums text-text-primary">
                                {formatSatang(item.candidate.amountSatang)}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </section>
              )}

              {confirmError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-expense bg-surface p-4 text-[13px] text-status-expense"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{confirmError}</span>
                  </div>
                  <button
                    type="button"
                    disabled={isConfirming}
                    onClick={() => void handleConfirmReconciliation()}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border-subtle bg-elevated px-3.5 text-[13px] font-semibold text-text-primary"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tCommon("retry")}</span>
                  </button>
                </div>
              )}

              <div className="rounded-2xl border border-border-subtle bg-surface p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <p className="text-[13px] font-medium tabular-nums text-text-secondary">
                    {t("confirmSummaryHint", actionCounts)}
                  </p>
                  {uncategorizedCreateCount > 0 && (
                    <p className="flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-status-warning">
                      <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {t("confirmUncategorizedHint", {
                          count: uncategorizedCreateCount,
                        })}
                      </span>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isConfirming || drafts.length === 0}
                  onClick={() => void handleConfirmReconciliation()}
                  className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-brand-accent px-6 text-[15px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-50"
                >
                  {isConfirming ? t("confirmingButton") : t("confirmButton")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export interface EditableReconcileFieldsProps {
  draft: ReconcileDraftEntry;
  categories: readonly SerializedCategory[];
  destinationWallets: readonly SerializedWallet[];
  selectedWalletType?: WalletType | null;
  canTransfer: boolean;
  onChange: (updater: (prev: ReconcileDraftEntry) => ReconcileDraftEntry) => void;
}

export function EditableReconcileFields({
  draft,
  categories,
  destinationWallets,
  selectedWalletType = null,
  canTransfer,
  onChange,
}: EditableReconcileFieldsProps) {
  const t = useTranslations("reconcile");
  const targetCategoryType = getCategoryTypeForTransaction(draft.type);
  const filteredCategories = targetCategoryType
    ? categories.filter((c) => c.type === targetCategoryType)
    : [];
  const isUncategorized =
    draft.type !== "TRANSFER" && draft.categoryId.trim().length === 0;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
      <div className="min-w-0 space-y-1.5 lg:col-span-4">
        <label
          htmlFor={`reconcile-merchant-${draft.candidateId}`}
          className="block text-[12px] font-medium text-text-secondary"
        >
          {t("merchantLabel")}
        </label>
        <input
          id={`reconcile-merchant-${draft.candidateId}`}
          type="text"
          maxLength={120}
          value={draft.merchant}
          onChange={(event) =>
            onChange((prev) => ({ ...prev, merchant: event.target.value }))
          }
          className="h-12 min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-3.5 py-2.5 text-base text-text-primary"
        />
      </div>

      <div className="min-w-0 space-y-1.5 lg:col-span-2">
        <label
          htmlFor={`reconcile-amount-${draft.candidateId}`}
          className="block text-[12px] font-medium text-text-secondary"
        >
          {t("amountLabel")}
        </label>
        <input
          id={`reconcile-amount-${draft.candidateId}`}
          type="text"
          inputMode="decimal"
          value={draft.amountInput}
          onChange={(event) =>
            onChange((prev) => ({ ...prev, amountInput: event.target.value }))
          }
          className="h-12 min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-3.5 py-2.5 text-base tabular-nums text-text-primary"
        />
      </div>

      <div className="min-w-0 space-y-1.5 lg:col-span-3">
        <label
          htmlFor={`reconcile-date-${draft.candidateId}`}
          className="block text-[12px] font-medium text-text-secondary"
        >
          {t("dateLabel")}
        </label>
        <DateField
          id={`reconcile-date-${draft.candidateId}`}
          value={draft.transactionDate}
          onChange={(event) =>
            onChange((prev) => ({
              ...prev,
              transactionDate: event.target.value,
            }))
          }
        />
      </div>

      <div className="min-w-0 space-y-1.5 lg:col-span-3">
        <label
          htmlFor={`reconcile-type-${draft.candidateId}`}
          className="block text-[12px] font-medium text-text-secondary"
        >
          {t("typeLabel")}
        </label>
        <SelectField
          id={`reconcile-type-${draft.candidateId}`}
          value={draft.type}
          onChange={(event) => {
            const nextType = event.target.value as TransactionType;
            onChange((prev) => {
              if (nextType === "TRANSFER") {
                const nextDirection: "OUTBOUND" | "INBOUND" =
                  prev.type === "INCOME" || selectedWalletType === "CREDIT_CARD"
                    ? "INBOUND"
                    : prev.transferDirection || "OUTBOUND";
                const defaultCounterpartyId = destinationWallets[0]?.id ?? "";
                return {
                  ...prev,
                  type: nextType,
                  categoryId: "",
                  transferDirection: nextDirection,
                  fromWalletId:
                    nextDirection === "INBOUND"
                      ? prev.fromWalletId || defaultCounterpartyId
                      : "",
                  toWalletId:
                    nextDirection === "OUTBOUND"
                      ? prev.toWalletId || defaultCounterpartyId
                      : "",
                };
              }
              return {
                ...prev,
                type: nextType,
                categoryId: resolveCategoryAfterTypeSwitch(
                  prev.categoryId,
                  nextType,
                  categories,
                ),
                fromWalletId: "",
                toWalletId: "",
              };
            });
          }}
        >
          <option value="EXPENSE">{t("typeExpense")}</option>
          <option value="INCOME">{t("typeIncome")}</option>
          <option value="REFUND">{t("typeRefund")}</option>
          {(canTransfer || draft.type === "TRANSFER") && (
            <option value="TRANSFER">{t("typeTransfer")}</option>
          )}
        </SelectField>
      </div>

      {draft.type === "TRANSFER" ? (
        <div className="min-w-0 space-y-3 sm:col-span-2 lg:col-span-12">
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={`reconcile-transfer-direction-${draft.candidateId}`}
                className="block text-[12px] font-medium text-text-secondary"
              >
                {t("transferDirectionLabel")}
              </label>
              <SelectField
                id={`reconcile-transfer-direction-${draft.candidateId}`}
                value={draft.transferDirection}
                onChange={(event) => {
                  const nextDirection = event.target.value as
                    | "OUTBOUND"
                    | "INBOUND";
                  onChange((prev) => {
                    if (nextDirection === prev.transferDirection) {
                      return prev;
                    }
                    const defaultCounterpartyId =
                      destinationWallets[0]?.id ?? "";
                    if (nextDirection === "INBOUND") {
                      return {
                        ...prev,
                        transferDirection: "INBOUND",
                        fromWalletId:
                          prev.fromWalletId ||
                          prev.toWalletId ||
                          defaultCounterpartyId,
                        toWalletId: "",
                      };
                    }
                    return {
                      ...prev,
                      transferDirection: "OUTBOUND",
                      toWalletId:
                        prev.toWalletId ||
                        prev.fromWalletId ||
                        defaultCounterpartyId,
                      fromWalletId: "",
                    };
                  });
                }}
              >
                <option value="INBOUND">{t("transferDirectionInbound")}</option>
                <option value="OUTBOUND">{t("transferDirectionOutbound")}</option>
              </SelectField>
            </div>

            {draft.transferDirection === "INBOUND" ? (
              <div className="min-w-0 space-y-1.5">
                <label
                  htmlFor={`reconcile-from-wallet-${draft.candidateId}`}
                  className="block text-[12px] font-medium text-text-secondary"
                >
                  {t("fromWalletLabel")}
                </label>
                <SelectField
                  id={`reconcile-from-wallet-${draft.candidateId}`}
                  value={draft.fromWalletId}
                  disabled={!canTransfer}
                  onChange={(event) =>
                    onChange((prev) => ({
                      ...prev,
                      fromWalletId: event.target.value,
                    }))
                  }
                >
                  <option value="">{t("selectWalletPlaceholder")}</option>
                  {destinationWallets.map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.alias}
                    </option>
                  ))}
                </SelectField>
              </div>
            ) : (
              <div className="min-w-0 space-y-1.5">
                <label
                  htmlFor={`reconcile-to-wallet-${draft.candidateId}`}
                  className="block text-[12px] font-medium text-text-secondary"
                >
                  {t("toWalletLabel")}
                </label>
                <SelectField
                  id={`reconcile-to-wallet-${draft.candidateId}`}
                  value={draft.toWalletId}
                  disabled={!canTransfer}
                  onChange={(event) =>
                    onChange((prev) => ({
                      ...prev,
                      toWalletId: event.target.value,
                    }))
                  }
                >
                  <option value="">{t("selectWalletPlaceholder")}</option>
                  {destinationWallets.map((wallet) => (
                    <option key={wallet.id} value={wallet.id}>
                      {wallet.alias}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
          </div>

          {!canTransfer && (
            <p className="rounded-xl border border-status-warning-border bg-status-warning-surface px-3 py-2 text-[12px] text-status-warning">
              {t("needTwoWalletsHint")}
            </p>
          )}
        </div>
      ) : (
        <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-12">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <label
              htmlFor={`reconcile-category-${draft.candidateId}`}
              className="block text-[12px] font-medium text-text-secondary"
            >
              {t("categoryLabel")}
            </label>
            {isUncategorized && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-status-warning-border bg-status-warning-surface px-2 py-0.5 text-[12px] font-semibold text-status-warning">
                <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{t("needsCategoryBadge")}</span>
              </span>
            )}
          </div>
          <SelectField
            id={`reconcile-category-${draft.candidateId}`}
            tone={isUncategorized ? "warning" : "default"}
            value={draft.categoryId}
            onChange={(event) =>
              onChange((prev) => ({ ...prev, categoryId: event.target.value }))
            }
          >
            <option value="">{t("noCategoryOption")}</option>
            {filteredCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </SelectField>
        </div>
      )}
    </div>
  );
}
