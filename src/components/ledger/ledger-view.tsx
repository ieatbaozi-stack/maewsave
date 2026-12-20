"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { QUICK_ADD_EVENT } from "@/components/layout/app-shell";
import { MiniSummaryWidget } from "@/components/ledger/mini-summary-widget";
import { QuickInputBar } from "@/components/ledger/quick-input-bar";
import {
  getCategoryTypeForTransaction,
  TransactionSheet,
  type TransactionDraftInput,
} from "@/components/ledger/transaction-sheet";
import { usePrefersReducedMotion } from "@/components/ui/animated-gradient-background";
import { CategoryIcon } from "@/components/ui/category-icon";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";
import { SelectField } from "@/components/ui/form-fields";
import type { TransactionType } from "@/db/finance-schema";
import {
  formatShortTransactionDate,
  isValidIsoDate,
  shiftYearMonth,
} from "@/domain/billing-cycle";
import {
  buildLedgerCsv,
  buildLedgerCsvFilename,
  type LedgerCsvLabels,
} from "@/domain/csv-export";
import { applyTransactionMutationToOverview } from "@/domain/ledger-optimistic";
import type {
  LedgerOverview,
  QuickParseDraft,
  SerializedCategory,
  SerializedTransaction,
  SerializedWallet,
} from "@/domain/ledger-types";
import { formatSatang } from "@/domain/money";
import type { TransactionPayloadInput } from "@/lib/validation/finance";

export type LedgerCategoryFilter = "ALL" | "UNCATEGORIZED" | string;

export interface LedgerFilterState {
  typeFilter: "ALL" | TransactionType;
  walletFilter: string;
  categoryFilter: LedgerCategoryFilter;
  searchQuery: string;
}

interface LedgerViewProps {
  initialOverview: LedgerOverview;
  locale: "th" | "en";
  initialOpenCompose?: boolean;
  initialFilters?: Partial<LedgerFilterState>;
}

type TypeFilter = "ALL" | TransactionType;

interface LedgerToast {
  message: string;
  transaction: SerializedTransaction | null;
  canUndo: boolean;
  canEdit: boolean;
}

export function isTransactionUncategorized(
  tx: Pick<SerializedTransaction, "type" | "categoryId">,
  categoryMap?: ReadonlyMap<string, SerializedCategory>,
): boolean {
  if (tx.type === "TRANSFER") {
    return false;
  }
  if (!tx.categoryId) {
    return true;
  }
  if (categoryMap) {
    return !categoryMap.has(tx.categoryId);
  }
  return false;
}

export function matchesLedgerSearch(
  tx: Pick<
    SerializedTransaction,
    "merchant" | "note" | "categoryId" | "walletId" | "toWalletId"
  >,
  query: string,
  categoryMap: ReadonlyMap<string, SerializedCategory>,
  walletMap: ReadonlyMap<string, SerializedWallet>,
): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  if (normalizedQuery.length === 0) {
    return true;
  }

  const categoryName = tx.categoryId
    ? (categoryMap.get(tx.categoryId)?.name ?? "")
    : "";
  const walletAlias = walletMap.get(tx.walletId)?.alias ?? "";
  const toWalletAlias = tx.toWalletId
    ? (walletMap.get(tx.toWalletId)?.alias ?? "")
    : "";

  return (
    tx.merchant.toLowerCase().includes(normalizedQuery) ||
    (tx.note ?? "").toLowerCase().includes(normalizedQuery) ||
    categoryName.toLowerCase().includes(normalizedQuery) ||
    walletAlias.toLowerCase().includes(normalizedQuery) ||
    toWalletAlias.toLowerCase().includes(normalizedQuery)
  );
}

export function filterLedgerTransactions(
  transactions: readonly SerializedTransaction[],
  filters: LedgerFilterState,
  categoryMap: ReadonlyMap<string, SerializedCategory>,
  walletMap: ReadonlyMap<string, SerializedWallet>,
): SerializedTransaction[] {
  return transactions.filter((tx) => {
    if (filters.typeFilter !== "ALL" && tx.type !== filters.typeFilter) {
      return false;
    }
    if (
      filters.walletFilter !== "ALL" &&
      tx.walletId !== filters.walletFilter &&
      tx.toWalletId !== filters.walletFilter
    ) {
      return false;
    }
    if (filters.categoryFilter === "UNCATEGORIZED") {
      if (!isTransactionUncategorized(tx, categoryMap)) {
        return false;
      }
    } else if (filters.categoryFilter !== "ALL") {
      if (tx.categoryId !== filters.categoryFilter) {
        return false;
      }
    }
    if (!matchesLedgerSearch(tx, filters.searchQuery, categoryMap, walletMap)) {
      return false;
    }
    return true;
  });
}

export function findNextUncategorizedTransaction(
  transactions: readonly SerializedTransaction[],
  currentTxId: string,
  categoryMap: ReadonlyMap<string, SerializedCategory>,
): SerializedTransaction | null {
  const currentIndex = transactions.findIndex((tx) => tx.id === currentTxId);
  if (currentIndex === -1) {
    return (
      transactions.find(
        (tx) =>
          tx.id !== currentTxId && isTransactionUncategorized(tx, categoryMap),
      ) ?? null
    );
  }

  for (let i = currentIndex + 1; i < transactions.length; i += 1) {
    const candidate = transactions[i];
    if (
      candidate &&
      candidate.id !== currentTxId &&
      isTransactionUncategorized(candidate, categoryMap)
    ) {
      return candidate;
    }
  }

  for (let i = 0; i < currentIndex; i += 1) {
    const candidate = transactions[i];
    if (
      candidate &&
      candidate.id !== currentTxId &&
      isTransactionUncategorized(candidate, categoryMap)
    ) {
      return candidate;
    }
  }

  return null;
}

export function countRemainingUncategorized(
  transactions: readonly SerializedTransaction[],
  excludedIds: readonly (string | null | undefined)[],
  categoryMap: ReadonlyMap<string, SerializedCategory>,
): number {
  const excludedSet = new Set(
    excludedIds.filter(
      (id): id is string => typeof id === "string" && id.length > 0,
    ),
  );
  return transactions.reduce((count, tx) => {
    if (excludedSet.has(tx.id)) {
      return count;
    }
    return isTransactionUncategorized(tx, categoryMap) ? count + 1 : count;
  }, 0);
}

export interface TransactionDateGroup {
  date: string;
  items: SerializedTransaction[];
  dailyExpenseSatang: number;
}

export function groupTransactionsByDate(
  transactions: readonly SerializedTransaction[],
): TransactionDateGroup[] {
  const groups: TransactionDateGroup[] = [];

  for (const tx of transactions) {
    const last = groups[groups.length - 1];
    const expenseContribution =
      tx.type === "EXPENSE"
        ? tx.amountSatang
        : tx.type === "REFUND"
          ? -tx.amountSatang
          : 0;
    if (last && last.date === tx.transactionDate) {
      last.items.push(tx);
      last.dailyExpenseSatang += expenseContribution;
    } else {
      groups.push({
        date: tx.transactionDate,
        items: [tx],
        dailyExpenseSatang: expenseContribution,
      });
    }
  }
  return groups;
}

export function triggerCsvDownload(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const objectUrl = URL.createObjectURL(blob);
  let downloadInitiated = false;
  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    try {
      link.click();
      downloadInitiated = true;
    } finally {
      document.body.removeChild(link);
    }
  } finally {
    if (downloadInitiated && typeof window !== "undefined") {
      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    } else {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

let tempIdCounter = 0;
function createTempTransactionId(): string {
  tempIdCounter += 1;
  return `temp-${tempIdCounter}`;
}

export function LedgerView({
  initialOverview,
  locale,
  initialOpenCompose = false,
  initialFilters,
}: LedgerViewProps) {
  const router = useRouter();
  const t = useTranslations("ledger");
  const tCommon = useTranslations("common");
  const prefersReducedMotion = usePrefersReducedMotion();

  const [overview, setOverview] = useState<LedgerOverview>(initialOverview);
  const [isLoadingMonth, setIsLoadingMonth] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failedMonth, setFailedMonth] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    initialFilters?.typeFilter ?? "ALL",
  );
  const [walletFilter, setWalletFilter] = useState<string>(
    initialFilters?.walletFilter ?? "ALL",
  );
  const [categoryFilter, setCategoryFilter] = useState<LedgerCategoryFilter>(
    initialFilters?.categoryFilter ?? "ALL",
  );
  const [searchQuery, setSearchQuery] = useState<string>(
    initialFilters?.searchQuery ?? "",
  );

  const activeWalletsCount = useMemo(
    () => overview.wallets.filter((w) => w.isActive).length,
    [overview.wallets],
  );

  const [sheetOpen, setSheetOpen] = useState(
    () => initialOpenCompose && activeWalletsCount > 0,
  );
  const [sheetKey, setSheetKey] = useState(0);
  const [editingTx, setEditingTx] = useState<SerializedTransaction | null>(null);
  const [editingResolvedId, setEditingResolvedId] = useState<string | null>(
    null,
  );
  const [draftTx, setDraftTx] = useState<TransactionDraftInput | null>(null);
  const editingTxIdRef = useRef<string | null>(null);

  const setActiveEditingTx = useCallback(
    (nextTx: SerializedTransaction | null, resolvedId: string | null = null) => {
      editingTxIdRef.current = nextTx?.id ?? null;
      setEditingTx(nextTx);
      setEditingResolvedId(resolvedId);
    },
    [],
  );

  const [toast, setToast] = useState<LedgerToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const monthAbortRef = useRef<AbortController | null>(null);

  // Concurrency guards for optimistic mutations across month switches & rapid edits/undos
  const overviewEpochRef = useRef(0);
  const currentMonthRef = useRef(initialOverview.month);
  const tempToRealIdRef = useRef<Map<string, string>>(new Map());
  const pendingCreatesRef = useRef<
    Map<string, Promise<SerializedTransaction | null>>
  >(new Map());
  const pendingUndoTempIdsRef = useRef<Set<string>>(new Set());
  const supersededTempIdsRef = useRef<Set<string>>(new Set());
  const deletedIdsRef = useRef<Set<string>>(new Set());
  const editSeqByTxRef = useRef<Map<string, number>>(new Map());

  const showToast = useCallback((nextToast: LedgerToast) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(nextToast);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const openCreateSheet = useCallback(() => {
    if (activeWalletsCount === 0) {
      router.push("/settings");
      return;
    }
    setActiveEditingTx(null);
    setDraftTx(null);
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }, [activeWalletsCount, router, setActiveEditingTx]);

  function openEditSheet(tx: SerializedTransaction) {
    const resolvedId = tempToRealIdRef.current.get(tx.id) ?? tx.id;
    const latest =
      overview.transactions.find(
        (item) => item.id === resolvedId || item.id === tx.id,
      ) ?? {
        ...tx,
        id: resolvedId,
      };
    setDraftTx(null);
    setActiveEditingTx(latest);
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }

  function handleQuickParsedDraft(draft: QuickParseDraft) {
    const activeWallets = overview.wallets.filter((w) => w.isActive);
    const hasValidWallet = Boolean(
      draft.walletId && activeWallets.some((w) => w.id === draft.walletId),
    );
    const hasValidTransferDest =
      draft.type !== "TRANSFER" ||
      Boolean(
        draft.toWalletId &&
          draft.toWalletId !== draft.walletId &&
          activeWallets.some((w) => w.id === draft.toWalletId),
      );
    const hasValidAmount =
      Number.isInteger(draft.amountSatang) && draft.amountSatang > 0;
    const trimmedMerchant = draft.merchant.trim();
    const hasValidMerchant =
      trimmedMerchant.length > 0 && trimmedMerchant.length <= 120;
    const hasValidDate = isValidIsoDate(draft.transactionDate);

    if (
      hasValidWallet &&
      hasValidTransferDest &&
      hasValidAmount &&
      hasValidMerchant &&
      hasValidDate
    ) {
      const expectedCatType = getCategoryTypeForTransaction(draft.type);
      const validCategoryId =
        expectedCatType === null
          ? null
          : draft.categoryId &&
              overview.categories.some(
                (c) => c.id === draft.categoryId && c.type === expectedCatType,
              )
            ? draft.categoryId
            : null;

      void handleSaveTransaction(
        {
          type: draft.type,
          amountSatang: draft.amountSatang,
          walletId: draft.walletId as string,
          toWalletId: draft.type === "TRANSFER" ? draft.toWalletId : null,
          categoryId: validCategoryId,
          merchant: trimmedMerchant,
          note: draft.note,
          transactionDate: draft.transactionDate,
          source: draft.source,
        },
        null,
      );
      return;
    }

    setActiveEditingTx(null);
    setDraftTx(draft);
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }

  function handleQuickManualFallback(initialText: string) {
    if (activeWalletsCount === 0) {
      router.push("/settings");
      return;
    }
    const trimmed = initialText.trim().slice(0, 120);
    setActiveEditingTx(null);
    setDraftTx(
      trimmed.length > 0
        ? {
            type: "EXPENSE",
            amountSatang: 0,
            walletId: null,
            toWalletId: null,
            categoryId: null,
            merchant: trimmed,
            note: null,
            transactionDate: overview.referenceDateIso,
            source: "MANUAL",
          }
        : null,
    );
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }

  // Strip ?compose=1 from address bar after initial compose trigger
  useEffect(() => {
    if (initialOpenCompose && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("compose")) {
        url.searchParams.delete("compose");
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      }
    }
  }, [initialOpenCompose]);

  // Listen to center '+' button in AppShell Bottom Nav
  useEffect(() => {
    function handleQuickAddEvent() {
      openCreateSheet();
    }
    window.addEventListener(QUICK_ADD_EVENT, handleQuickAddEvent);
    return () => {
      window.removeEventListener(QUICK_ADD_EVENT, handleQuickAddEvent);
    };
  }, [openCreateSheet]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      monthAbortRef.current?.abort();
    };
  }, []);

  const fetchMonthOverview = useCallback(
    async (targetMonth: string) => {
      monthAbortRef.current?.abort();
      const controller = new AbortController();
      monthAbortRef.current = controller;

      setIsLoadingMonth(true);
      setLoadError(null);

      try {
        const res = await fetch(
          `/api/transactions?overview=1&month=${encodeURIComponent(targetMonth)}`,
          { signal: controller.signal },
        );

        if (!res.ok) {
          setFailedMonth(targetMonth);
          setLoadError(t("loadError"));
          return;
        }

        const data = (await res.json()) as { overview: LedgerOverview };
        overviewEpochRef.current += 1;
        currentMonthRef.current = data.overview.month;
        setFailedMonth(null);
        setOverview(data.overview);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setFailedMonth(targetMonth);
        setLoadError(t("loadError"));
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingMonth(false);
        }
      }
    },
    [t],
  );

  function handleStepMonth(delta: number) {
    const nextMonth = shiftYearMonth(overview.month, delta);
    if (!nextMonth) {
      return;
    }
    void fetchMonthOverview(nextMonth);
  }

  async function handleSaveTransaction(
    payload: TransactionPayloadInput,
    editingId: string | null,
    options?: { keepSheetOpen?: boolean },
  ) {
    setMutationError(null);
    const startedEpoch = overviewEpochRef.current;

    if (editingId === null) {
      const tempId = createTempTransactionId();
      const nowIso = new Date().toISOString();
      const optimisticTx: SerializedTransaction = {
        id: tempId,
        type: payload.type,
        amountSatang: payload.amountSatang,
        walletId: payload.walletId,
        toWalletId: payload.toWalletId ?? null,
        categoryId: payload.categoryId ?? null,
        merchant: payload.merchant,
        note: payload.note ?? null,
        transactionDate: payload.transactionDate,
        source: payload.source ?? "MANUAL",
        isReconciled: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setOverview((prev) =>
        applyTransactionMutationToOverview(prev, null, optimisticTx),
      );
      setSheetOpen(false);
      showToast({
        message: t("toastSaved"),
        transaction: optimisticTx,
        canUndo: true,
        canEdit: true,
      });

      const createPromise: Promise<SerializedTransaction | null> = (async () => {
        try {
          const res = await fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            return null;
          }
          const data = (await res.json()) as {
            transaction: SerializedTransaction;
          };
          tempToRealIdRef.current.set(tempId, data.transaction.id);
          return data.transaction;
        } catch {
          return null;
        }
      })();

      pendingCreatesRef.current.set(tempId, createPromise);
      const created = await createPromise;
      pendingCreatesRef.current.delete(tempId);

      const wasUndone = pendingUndoTempIdsRef.current.has(tempId);
      pendingUndoTempIdsRef.current.delete(tempId);
      const wasSuperseded = supersededTempIdsRef.current.has(tempId);

      if (!created) {
        if (wasSuperseded) {
          supersededTempIdsRef.current.delete(tempId);
          return;
        }
        if (!wasUndone) {
          if (overviewEpochRef.current === startedEpoch) {
            setOverview((prev) =>
              applyTransactionMutationToOverview(prev, optimisticTx, null),
            );
          } else {
            void fetchMonthOverview(currentMonthRef.current);
          }
          setMutationError(t("actionError"));
          setToast(null);
        }
        return;
      }

      if (editingTxIdRef.current === tempId && !wasUndone) {
        setEditingResolvedId(created.id);
      }

      // Handle deferred Undo in its own isolated try/catch so failed DELETE restores truth without double-rollback
      if (wasUndone) {
        let deferredDeleteOk = false;
        try {
          const delRes = await fetch(
            `/api/transactions/${encodeURIComponent(created.id)}`,
            {
              method: "DELETE",
            },
          );
          deferredDeleteOk = delRes.ok;
        } catch {
          deferredDeleteOk = false;
        }

        if (!deferredDeleteOk) {
          deletedIdsRef.current.delete(tempId);
          deletedIdsRef.current.delete(created.id);
          if (overviewEpochRef.current === startedEpoch) {
            setOverview((prev) =>
              applyTransactionMutationToOverview(prev, null, created),
            );
          } else {
            void fetchMonthOverview(currentMonthRef.current);
          }
          setMutationError(t("actionError"));
          setToast(null);
          router.refresh();
          return;
        }
        router.refresh();
        return;
      }

      // Do not overwrite a newer edit that superseded this temp transaction
      if (wasSuperseded) {
        supersededTempIdsRef.current.delete(tempId);
        router.refresh();
        return;
      }

      if (overviewEpochRef.current !== startedEpoch) {
        void fetchMonthOverview(currentMonthRef.current);
        router.refresh();
        return;
      }

      setOverview((prev) =>
        applyTransactionMutationToOverview(prev, optimisticTx, created),
      );
      setToast((prev) =>
        prev && prev.transaction?.id === tempId
          ? { ...prev, transaction: created }
          : prev,
      );
      router.refresh();
      return;
    }

    // Edit existing transaction (awaiting in-flight create first if still temp-*)
    const mappedId = tempToRealIdRef.current.get(editingId) ?? editingId;
    const previousTx =
      overview.transactions.find(
        (item) => item.id === mappedId || item.id === editingId,
      ) ?? editingTx;
    if (!previousTx) {
      setSheetOpen(false);
      return;
    }

    if (editingId.startsWith("temp-")) {
      supersededTempIdsRef.current.add(editingId);
    }

    const optimisticUpdated: SerializedTransaction = {
      ...previousTx,
      type: payload.type,
      amountSatang: payload.amountSatang,
      walletId: payload.walletId,
      toWalletId: payload.toWalletId ?? null,
      categoryId: payload.categoryId ?? null,
      merchant: payload.merchant,
      note: payload.note ?? null,
      transactionDate: payload.transactionDate,
      updatedAt: new Date().toISOString(),
    };

    const nextSeq = (editSeqByTxRef.current.get(previousTx.id) ?? 0) + 1;
    editSeqByTxRef.current.set(previousTx.id, nextSeq);

    setOverview((prev) =>
      applyTransactionMutationToOverview(prev, previousTx, optimisticUpdated),
    );
    if (!options?.keepSheetOpen) {
      setSheetOpen(false);
    }
    showToast({
      message: t("toastUpdated"),
      transaction: optimisticUpdated,
      canUndo: false,
      canEdit: true,
    });

    let targetId = mappedId;
    if (targetId.startsWith("temp-")) {
      const pendingCreate = pendingCreatesRef.current.get(targetId);
      const created = pendingCreate ? await pendingCreate : null;
      const resolvedAfterWait =
        created?.id ?? tempToRealIdRef.current.get(targetId);
      if (!resolvedAfterWait || resolvedAfterWait.startsWith("temp-")) {
        const alreadyHandled =
          deletedIdsRef.current.has(editingId) ||
          deletedIdsRef.current.has(previousTx.id) ||
          editSeqByTxRef.current.get(previousTx.id) !== nextSeq;
        if (!alreadyHandled) {
          if (overviewEpochRef.current === startedEpoch) {
            setOverview((prev) =>
              applyTransactionMutationToOverview(prev, optimisticUpdated, null),
            );
          } else {
            void fetchMonthOverview(currentMonthRef.current);
          }
          setMutationError(t("actionError"));
          setToast(null);
        }
        return;
      }
      targetId = resolvedAfterWait;
    }

    // Abort PATCH if a newer edit or delete superseded this in-flight edit while waiting for create
    const deletedBeforePatch =
      deletedIdsRef.current.has(editingId) ||
      deletedIdsRef.current.has(previousTx.id) ||
      deletedIdsRef.current.has(targetId) ||
      pendingUndoTempIdsRef.current.has(editingId) ||
      pendingUndoTempIdsRef.current.has(previousTx.id);
    if (
      deletedBeforePatch ||
      editSeqByTxRef.current.get(previousTx.id) !== nextSeq ||
      (targetId !== previousTx.id &&
        (editSeqByTxRef.current.get(targetId) ?? 0) > nextSeq)
    ) {
      return;
    }

    try {
      const res = await fetch(
        `/api/transactions/${encodeURIComponent(targetId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const isDeletedAfterPatch =
        deletedIdsRef.current.has(editingId) ||
        deletedIdsRef.current.has(previousTx.id) ||
        deletedIdsRef.current.has(targetId);

      if (isDeletedAfterPatch) {
        return;
      }

      const isSuperseded =
        editSeqByTxRef.current.get(previousTx.id) !== nextSeq ||
        overviewEpochRef.current !== startedEpoch;

      if (!res.ok) {
        if (isSuperseded) {
          void fetchMonthOverview(currentMonthRef.current);
        } else {
          setOverview((prev) =>
            applyTransactionMutationToOverview(
              prev,
              optimisticUpdated,
              previousTx,
            ),
          );
        }
        setMutationError(t("actionError"));
        setToast(null);
        return;
      }

      if (isSuperseded) {
        void fetchMonthOverview(currentMonthRef.current);
        router.refresh();
        return;
      }

      const data = (await res.json()) as { transaction: SerializedTransaction };
      setOverview((prev) =>
        applyTransactionMutationToOverview(
          prev,
          optimisticUpdated,
          data.transaction,
        ),
      );
      setToast((prev) =>
        prev &&
        (prev.transaction?.id === previousTx.id ||
          prev.transaction?.id === targetId)
          ? { ...prev, transaction: data.transaction }
          : prev,
      );
      router.refresh();
    } catch {
      if (
        deletedIdsRef.current.has(editingId) ||
        deletedIdsRef.current.has(previousTx.id) ||
        deletedIdsRef.current.has(targetId)
      ) {
        return;
      }
      const isSuperseded =
        editSeqByTxRef.current.get(previousTx.id) !== nextSeq ||
        overviewEpochRef.current !== startedEpoch;
      if (isSuperseded) {
        void fetchMonthOverview(currentMonthRef.current);
      } else {
        setOverview((prev) =>
          applyTransactionMutationToOverview(
            prev,
            optimisticUpdated,
            previousTx,
          ),
        );
      }
      setMutationError(t("actionError"));
      setToast(null);
    }
  }

  async function handleDeleteTransaction(
    tx: SerializedTransaction,
    options: { isUndo?: boolean } = {},
  ) {
    setMutationError(null);
    const startedEpoch = overviewEpochRef.current;
    const resolvedId = tempToRealIdRef.current.get(tx.id) ?? tx.id;

    deletedIdsRef.current.add(tx.id);
    deletedIdsRef.current.add(resolvedId);
    editSeqByTxRef.current.set(
      tx.id,
      (editSeqByTxRef.current.get(tx.id) ?? 0) + 1,
    );
    if (resolvedId !== tx.id) {
      editSeqByTxRef.current.set(
        resolvedId,
        (editSeqByTxRef.current.get(resolvedId) ?? 0) + 1,
      );
    }

    setOverview((prev) => applyTransactionMutationToOverview(prev, tx, null));
    setSheetOpen(false);

    if (resolvedId.startsWith("temp-")) {
      pendingUndoTempIdsRef.current.add(resolvedId);
      showToast({
        message: t("toastUndone"),
        transaction: null,
        canUndo: false,
        canEdit: false,
      });
      return;
    }

    showToast({
      message: options.isUndo ? t("toastUndone") : t("toastDeleted"),
      transaction: null,
      canUndo: false,
      canEdit: false,
    });

    try {
      const res = await fetch(
        `/api/transactions/${encodeURIComponent(resolvedId)}`,
        {
          method: "DELETE",
        },
      );
      if (!res.ok) {
        deletedIdsRef.current.delete(tx.id);
        deletedIdsRef.current.delete(resolvedId);
        if (overviewEpochRef.current === startedEpoch) {
          setOverview((prev) => applyTransactionMutationToOverview(prev, null, tx));
        } else {
          void fetchMonthOverview(currentMonthRef.current);
        }
        setMutationError(t("actionError"));
        setToast(null);
        return;
      }
      router.refresh();
    } catch {
      deletedIdsRef.current.delete(tx.id);
      deletedIdsRef.current.delete(resolvedId);
      if (overviewEpochRef.current === startedEpoch) {
        setOverview((prev) => applyTransactionMutationToOverview(prev, null, tx));
      } else {
        void fetchMonthOverview(currentMonthRef.current);
      }
      setMutationError(t("actionError"));
      setToast(null);
    }
  }

  async function handleToastUndo() {
    if (!toast?.transaction) {
      return;
    }
    const target = toast.transaction;
    setToast(null);
    await handleDeleteTransaction(target, { isUndo: true });
  }

  const walletMap = useMemo(
    () => new Map(overview.wallets.map((w) => [w.id, w])),
    [overview.wallets],
  );
  const categoryMap = useMemo(
    () => new Map(overview.categories.map((c) => [c.id, c])),
    [overview.categories],
  );

  async function handleSaveAndNext(
    payload: TransactionPayloadInput,
    editingId: string,
  ) {
    const mappedId =
      editingResolvedId ?? tempToRealIdRef.current.get(editingId) ?? editingId;
    const currentTx = overview.transactions.find(
      (item) => item.id === mappedId || item.id === editingId,
    );
    const nextCandidate = findNextUncategorizedTransaction(
      overview.transactions,
      currentTx?.id ?? mappedId,
      categoryMap,
    );
    const nextTx =
      nextCandidate &&
      nextCandidate.id !== editingId &&
      nextCandidate.id !== mappedId
        ? nextCandidate
        : null;

    const savePromise = handleSaveTransaction(payload, editingId, {
      keepSheetOpen: Boolean(nextTx),
    });

    if (nextTx) {
      setDraftTx(null);
      setActiveEditingTx(nextTx);
      setSheetKey((prev) => prev + 1);
      void savePromise;
      return;
    }

    await savePromise;
  }

  const uncategorizedCount = useMemo(
    () =>
      overview.transactions.reduce(
        (count, tx) =>
          isTransactionUncategorized(tx, categoryMap) ? count + 1 : count,
        0,
      ),
    [overview.transactions, categoryMap],
  );

  const remainingUncategorizedCount = useMemo(() => {
    if (!editingTx) {
      return 0;
    }
    return countRemainingUncategorized(
      overview.transactions,
      [editingTx.id, editingResolvedId],
      categoryMap,
    );
  }, [editingTx, editingResolvedId, overview.transactions, categoryMap]);

  const isUncategorizedFilterActive = categoryFilter === "UNCATEGORIZED";

  const filteredTransactions = useMemo(
    () =>
      filterLedgerTransactions(
        overview.transactions,
        {
          typeFilter,
          walletFilter,
          categoryFilter,
          searchQuery,
        },
        categoryMap,
        walletMap,
      ),
    [
      overview.transactions,
      typeFilter,
      walletFilter,
      categoryFilter,
      searchQuery,
      categoryMap,
      walletMap,
    ],
  );

  const groupedByDate = useMemo(
    () => groupTransactionsByDate(filteredTransactions),
    [filteredTransactions],
  );

  const trimmedSearchQuery = searchQuery.trim();
  const hasActiveFilters =
    typeFilter !== "ALL" ||
    walletFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    trimmedSearchQuery.length > 0;
  const isAllUncategorizedDone =
    isUncategorizedFilterActive &&
    uncategorizedCount === 0 &&
    walletFilter === "ALL" &&
    trimmedSearchQuery.length === 0;

  function clearFilters() {
    setTypeFilter("ALL");
    setWalletFilter("ALL");
    setCategoryFilter("ALL");
    setSearchQuery("");
  }

  function handleToggleUncategorizedOnly() {
    const next: LedgerCategoryFilter =
      categoryFilter === "UNCATEGORIZED" ? "ALL" : "UNCATEGORIZED";
    setCategoryFilter(next);
    if (next === "UNCATEGORIZED" && typeFilter === "TRANSFER") {
      setTypeFilter("ALL");
    }
  }

  function handleCategoryFilterChange(nextValue: LedgerCategoryFilter) {
    setCategoryFilter(nextValue);
    if (nextValue !== "ALL" && typeFilter === "TRANSFER") {
      setTypeFilter("ALL");
    }
  }

  function handleTypeFilterChange(nextType: TypeFilter) {
    setTypeFilter(nextType);
    if (nextType === "TRANSFER" && categoryFilter !== "ALL") {
      setCategoryFilter("ALL");
    }
  }

  function handleExportCsv() {
    if (isLoadingMonth || filteredTransactions.length === 0) {
      return;
    }

    setMutationError(null);

    const labels: LedgerCsvLabels = {
      headers: {
        date: t("csvHeaderDate"),
        type: t("csvHeaderType"),
        merchant: t("csvHeaderMerchant"),
        amount: t("csvHeaderAmount"),
        wallet: t("csvHeaderWallet"),
        toWallet: t("csvHeaderToWallet"),
        category: t("csvHeaderCategory"),
        note: t("csvHeaderNote"),
        reconciled: t("csvHeaderReconciled"),
        source: t("csvHeaderSource"),
      },
      types: {
        INCOME: t("typeIncome"),
        EXPENSE: t("typeExpense"),
        TRANSFER: t("typeTransfer"),
        REFUND: t("typeRefund"),
      },
      sources: {
        MANUAL: t("csvSourceManual"),
        AI_TEXT: t("csvSourceAiText"),
        AI_SLIP: t("csvSourceAiSlip"),
        RECURRING: t("csvSourceRecurring"),
        STATEMENT: t("csvSourceStatement"),
      },
      reconciledYes: t("csvYes"),
      reconciledNo: t("csvNo"),
      uncategorized: t("uncategorized"),
    };

    try {
      const csv = buildLedgerCsv({
        transactions: filteredTransactions,
        wallets: overview.wallets,
        categories: overview.categories,
        labels,
      });

      triggerCsvDownload(csv, buildLedgerCsvFilename(overview.month));
      showToast({
        message: t("toastExportedCsv", { count: filteredTransactions.length }),
        transaction: null,
        canUndo: false,
        canEdit: false,
      });
    } catch {
      setMutationError(t("actionError"));
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h1 className="min-w-0 text-[22px] font-semibold text-text-primary">
          {t("pageTitle")}
        </h1>
        {activeWalletsCount > 0 && (
          <button
            type="button"
            onClick={openCreateSheet}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-elevated px-4 text-[14px] font-semibold text-brand-accent transition-opacity active:opacity-85"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t("createTitle")}</span>
          </button>
        )}
      </div>

      <MiniSummaryWidget
        month={overview.month}
        locale={locale}
        isLoadingMonth={isLoadingMonth}
        monthlyTotals={overview.monthlyTotals}
        previousMonthlyTotals={overview.previousMonthlyTotals}
        creditCardSummaries={overview.creditCardSummaries}
        wallets={overview.wallets}
        walletBalances={overview.walletBalances}
        categories={overview.categories}
        transactions={overview.transactions}
        upcomingManualBills={overview.upcomingManualBills}
        onPrevMonth={() => handleStepMonth(-1)}
        onNextMonth={() => handleStepMonth(1)}
      />

      {activeWalletsCount > 0 && (
        <QuickInputBar
          disabled={isLoadingMonth}
          onParsedDraft={handleQuickParsedDraft}
          onManualFallback={handleQuickManualFallback}
        />
      )}

      {mutationError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-status-expense bg-surface p-4 text-[13px] text-status-expense"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{mutationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setMutationError(null)}
            className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-[13px] font-semibold text-text-primary"
          >
            {tCommon("close")}
          </button>
        </div>
      )}

      {loadError && (
        <section
          role="alert"
          className="rounded-2xl border border-status-expense bg-surface p-5 text-center space-y-3"
        >
          <p className="text-[14px] text-status-expense">{loadError}</p>
          <button
            type="button"
            onClick={() =>
              void fetchMonthOverview(failedMonth ?? overview.month)
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{tCommon("retry")}</span>
          </button>
        </section>
      )}

      {uncategorizedCount > 0 && (
        <section
          aria-label={t("uncategorizedBannerTitle", {
            count: uncategorizedCount,
          })}
          className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-warning-border bg-status-warning-surface px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-status-warning-border bg-surface text-status-warning">
              <Tag className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[14px] font-semibold tabular-nums text-text-primary">
                {t("uncategorizedBannerTitle", { count: uncategorizedCount })}
              </p>
              <p className="text-[12px] text-text-secondary">
                {t("uncategorizedBannerHint")}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-pressed={isUncategorizedFilterActive}
            onClick={handleToggleUncategorizedOnly}
            className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-3.5 text-[13px] font-semibold transition-colors ${
              isUncategorizedFilterActive
                ? "bg-brand-accent text-brand-accent-fg"
                : "border border-status-warning-border bg-surface text-status-warning hover:bg-elevated"
            }`}
          >
            {isUncategorizedFilterActive
              ? t("uncategorizedBannerShowAll")
              : t("uncategorizedBannerReview")}
          </button>
        </section>
      )}

      {overview.wallets.length > 0 && (
        <section className="min-w-0 space-y-3">
          <div className="relative min-w-0 w-full">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary"
              aria-hidden="true"
            />
            <input
              id="ledger-search"
              type="text"
              inputMode="search"
              enterKeyHint="search"
              maxLength={120}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              aria-label={t("searchLabel")}
              placeholder={t("searchPlaceholder")}
              className="h-12 min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-surface py-2.5 pl-11 pr-11 text-base text-text-primary placeholder:text-text-muted transition-colors"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("clearSearch")}
                className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-xl text-text-secondary transition-colors hover:text-text-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "ALL", label: t("filterAll") },
                { value: "EXPENSE", label: t("filterExpense") },
                { value: "INCOME", label: t("filterIncome") },
                { value: "REFUND", label: t("filterRefund") },
                { value: "TRANSFER", label: t("filterTransfer") },
              ] as const
            ).map((option) => {
              const selected = typeFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleTypeFilterChange(option.value)}
                  className={`min-h-11 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors ${
                    selected
                      ? "bg-brand-accent text-brand-accent-fg"
                      : "border border-border-subtle bg-surface text-text-secondary hover:text-text-primary"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
            {(uncategorizedCount > 0 || isUncategorizedFilterActive) && (
              <button
                type="button"
                aria-pressed={isUncategorizedFilterActive}
                onClick={handleToggleUncategorizedOnly}
                className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-[13px] font-semibold tabular-nums transition-colors ${
                  isUncategorizedFilterActive
                    ? "border-brand-accent bg-brand-accent text-brand-accent-fg"
                    : "border-status-warning-border bg-status-warning-surface text-status-warning hover:bg-elevated"
                }`}
              >
                <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t("uncategorizedFilterPill", { count: uncategorizedCount })}
                </span>
              </button>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <SelectField
              aria-label={t("walletLabel")}
              surface="surface"
              leadingIcon={<Wallet className="h-4 w-4" />}
              value={walletFilter}
              onChange={(event) => setWalletFilter(event.target.value)}
            >
              <option value="ALL">{t("filterAllWallets")}</option>
              {overview.wallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.alias}
                </option>
              ))}
            </SelectField>

            <SelectField
              aria-label={t("categoryLabel")}
              surface="surface"
              tone={isUncategorizedFilterActive ? "warning" : "default"}
              leadingIcon={<Tag className="h-4 w-4" />}
              value={categoryFilter}
              onChange={(event) => handleCategoryFilterChange(event.target.value)}
            >
              <option value="ALL">{t("filterAllCategories")}</option>
              {(uncategorizedCount > 0 || isUncategorizedFilterActive) && (
                <option value="UNCATEGORIZED">
                  {t("uncategorizedFilterPill", { count: uncategorizedCount })}
                </option>
              )}
              {overview.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectField>
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 py-2">
              <p className="text-[13px] font-medium tabular-nums text-text-secondary">
                {t("filteredResultsSummary", {
                  shown: filteredTransactions.length,
                  total: overview.transactions.length,
                })}
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-[13px] font-semibold text-brand-accent transition-colors hover:bg-elevated"
              >
                {t("clearFilters")}
              </button>
            </div>
          )}
        </section>
      )}

      {filteredTransactions.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={isLoadingMonth}
            onClick={handleExportCsv}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3.5 text-[13px] font-semibold tabular-nums text-text-primary transition-colors hover:bg-elevated active:opacity-85 disabled:opacity-50"
          >
            <Download
              className="h-4 w-4 shrink-0 text-brand-accent"
              aria-hidden="true"
            />
            <span>
              {hasActiveFilters
                ? t("exportCsvFilteredButton", {
                    count: filteredTransactions.length,
                  })
                : t("exportCsvButton", {
                    count: filteredTransactions.length,
                  })}
            </span>
          </button>
        </div>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {isLoadingMonth ? (
          <FatCatLoader
            key="ledger-month-loading"
            label={tCommon("loading")}
          />
        ) : (
          <motion.div
            key={`ledger-month-${overview.month}`}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
          >
            {activeWalletsCount === 0 && overview.transactions.length === 0 ? (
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
            ) : groupedByDate.length === 0 ? (
              <section className="rounded-2xl border border-border-subtle bg-surface p-6 text-center space-y-4">
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-elevated ${
                    isAllUncategorizedDone
                      ? "text-status-income"
                      : "text-text-secondary"
                  }`}
                >
                  {isAllUncategorizedDone ? (
                    <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                  ) : (
                    <MaewsaveMark size={36} decorative />
                  )}
                </div>
                <div className="space-y-2">
                  <h2 className="text-[18px] font-semibold text-text-primary">
                    {isAllUncategorizedDone
                      ? t("emptyUncategorizedDoneTitle")
                      : hasActiveFilters
                        ? t("emptyFilteredTitle")
                        : t("emptyMonthTitle")}
                  </h2>
                  <p className="text-[14px] text-text-secondary">
                    {isAllUncategorizedDone
                      ? t("emptyUncategorizedDoneDescription")
                      : hasActiveFilters
                        ? t("emptyFilteredDescription")
                        : t("emptyMonthDescription")}
                  </p>
                </div>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-elevated px-5 text-[14px] font-semibold text-text-primary"
                  >
                    {isAllUncategorizedDone
                      ? t("uncategorizedBannerShowAll")
                      : t("clearFilters")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateSheet}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-accent px-5 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85"
                  >
                    {t("addFirstTransaction")}
                  </button>
                )}
              </section>
            ) : (
              <div className="space-y-3">
                {groupedByDate.map((group) => (
                  <section
                    key={group.date}
                    className="rounded-2xl border border-border-subtle bg-surface overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-elevated px-4 py-3">
                      <h2 className="text-[13px] font-semibold tabular-nums text-text-secondary">
                        {formatShortTransactionDate(group.date, locale)}
                      </h2>
                      {group.dailyExpenseSatang > 0 && (
                        <span className="text-[13px] font-medium tabular-nums text-text-secondary">
                          {`-${formatSatang(group.dailyExpenseSatang)}`}
                        </span>
                      )}
                    </div>

                    <ul className="divide-y divide-border-subtle">
                      {group.items.map((tx) => {
                        const wallet = walletMap.get(tx.walletId);
                        const toWallet = tx.toWalletId
                          ? walletMap.get(tx.toWalletId)
                          : undefined;
                        const category = tx.categoryId
                          ? categoryMap.get(tx.categoryId)
                          : undefined;
                        const isUncategorized = isTransactionUncategorized(
                          tx,
                          categoryMap,
                        );

                        const subtitle =
                          tx.type === "TRANSFER"
                            ? t("transferPair", {
                                from: wallet?.alias ?? "—",
                                to: toWallet?.alias ?? "—",
                              })
                            : [wallet?.alias, category?.name]
                                .filter(Boolean)
                                .join(" · ");

                        const amountColorClass =
                          tx.type === "INCOME" || tx.type === "REFUND"
                            ? "text-status-income"
                            : tx.type === "EXPENSE"
                              ? "text-status-expense"
                              : "text-status-transfer";

                        const formattedAmount =
                          tx.type === "INCOME" || tx.type === "REFUND"
                            ? `+${formatSatang(tx.amountSatang)}`
                            : tx.type === "EXPENSE"
                              ? `-${formatSatang(tx.amountSatang)}`
                              : formatSatang(tx.amountSatang);

                        return (
                          <li key={tx.id} className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openEditSheet(tx)}
                              className={`flex min-h-[64px] w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-elevated active:bg-elevated ${
                                isUncategorized
                                  ? "border-l-4 border-l-status-warning bg-status-warning-surface"
                                  : ""
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                {isUncategorized ? (
                                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-status-warning-border bg-surface text-status-warning">
                                    <CategoryIcon
                                      icon={undefined}
                                      className="h-5 w-5"
                                    />
                                    <span
                                      aria-hidden="true"
                                      className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-status-warning-surface bg-status-warning"
                                    />
                                  </div>
                                ) : (
                                  <div
                                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated ${amountColorClass}`}
                                  >
                                    {tx.type === "TRANSFER" ? (
                                      <ArrowLeftRight
                                        className="h-5 w-5"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <CategoryIcon
                                        icon={category?.icon}
                                        className="h-5 w-5"
                                      />
                                    )}
                                  </div>
                                )}
                                <div className="min-w-0 space-y-1">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <p className="truncate text-[15px] font-medium text-text-primary">
                                      {tx.merchant}
                                    </p>
                                    {tx.type === "REFUND" && (
                                      <span className="shrink-0 rounded-lg bg-elevated px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                                        {t("refundBadge")}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                    {isUncategorized && (
                                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-status-warning-border bg-surface px-2 py-0.5 text-[12px] font-semibold text-status-warning">
                                        <Tag
                                          className="h-3 w-3 shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span>{t("needsCategoryBadge")}</span>
                                      </span>
                                    )}
                                    {(subtitle || tx.note) && (
                                      <p className="min-w-0 truncate text-[13px] text-text-secondary">
                                        {subtitle}
                                        {tx.note
                                          ? subtitle
                                            ? ` · ${tx.note}`
                                            : tx.note
                                          : ""}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <span
                                className={`shrink-0 text-[15px] font-semibold tabular-nums ${amountColorClass}`}
                              >
                                {formattedAmount}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-[448px] px-4"
        >
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-elevated px-4 py-2">
            <span className="text-[14px] font-medium text-text-primary">
              {toast.message}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {toast.canEdit && toast.transaction && (
                <button
                  type="button"
                  onClick={() => {
                    const target = toast.transaction;
                    setToast(null);
                    if (target) {
                      openEditSheet(target);
                    }
                  }}
                  className="min-h-11 min-w-11 rounded-xl px-3 text-[13px] font-semibold text-brand-accent"
                >
                  {tCommon("edit")}
                </button>
              )}
              {toast.canUndo && toast.transaction && (
                <button
                  type="button"
                  onClick={() => void handleToastUndo()}
                  className="min-h-11 min-w-11 rounded-xl px-3 text-[13px] font-semibold text-status-expense"
                >
                  {tCommon("undo")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <TransactionSheet
        open={sheetOpen}
        formInstanceKey={sheetKey}
        editingTransaction={editingTx}
        initialDraft={draftTx}
        wallets={overview.wallets}
        categories={overview.categories}
        defaultDateIso={overview.referenceDateIso}
        remainingUncategorizedCount={remainingUncategorizedCount}
        externalError={mutationError}
        onDismissExternalError={() => setMutationError(null)}
        onClose={() => {
          setSheetOpen(false);
          setDraftTx(null);
          setActiveEditingTx(null);
        }}
        onSave={handleSaveTransaction}
        onSaveAndNext={handleSaveAndNext}
        onDelete={handleDeleteTransaction}
      />
    </div>
  );
}
