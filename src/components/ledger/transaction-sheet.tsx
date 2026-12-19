"use client";

import {
  AlertCircle,
  ArrowRight,
  CreditCard,
  Landmark,
  Smartphone,
  Tag,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { CategoryIcon } from "@/components/ui/category-icon";
import { DateField } from "@/components/ui/form-fields";
import type { CategoryType, TransactionType } from "@/db/finance-schema";
import { isValidIsoDate } from "@/domain/billing-cycle";
import type {
  QuickParseDraft,
  SerializedCategory,
  SerializedTransaction,
  SerializedWallet,
} from "@/domain/ledger-types";
import { parseBahtToSatang, satangToInputString } from "@/domain/money";
import type { TransactionPayloadInput } from "@/lib/validation/finance";

export type TransactionDraftInput = Omit<QuickParseDraft, "source"> & {
  source?: TransactionPayloadInput["source"];
};

export function getCategoryTypeForTransaction(
  type: TransactionType,
): CategoryType | null {
  if (type === "TRANSFER") {
    return null;
  }
  return type === "REFUND" ? "EXPENSE" : type;
}

export function resolveCategoryAfterTypeSwitch(
  currentCategoryId: string,
  nextType: TransactionType,
  categories: readonly SerializedCategory[],
): string {
  const targetCategoryType = getCategoryTypeForTransaction(nextType);
  if (!targetCategoryType || !currentCategoryId) {
    return "";
  }
  return categories.some(
    (c) => c.id === currentCategoryId && c.type === targetCategoryType,
  )
    ? currentCategoryId
    : "";
}

export function resolveRadioKeyIndex(
  currentIndex: number,
  count: number,
  key: string,
): number | null {
  if (count <= 0) {
    return null;
  }
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return currentIndex < 0 ? 0 : (currentIndex + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return currentIndex < 0 ? count - 1 : (currentIndex - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

function getActiveRadioIndex(
  values: readonly string[],
  selectedValue: string,
): number {
  const idx = values.indexOf(selectedValue);
  return idx >= 0 ? idx : 0;
}

function handleRadioGroupKeyDown(
  event: KeyboardEvent<HTMLDivElement>,
  selectedValue: string,
  onSelect: (nextValue: string) => void,
) {
  const radios = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      '[role="radio"]:not(:disabled)',
    ),
  );
  if (radios.length === 0) {
    return;
  }

  const focusedIndex = radios.findIndex(
    (radio) => radio === document.activeElement,
  );
  const currentIndex =
    focusedIndex >= 0
      ? focusedIndex
      : radios.findIndex(
          (radio) => (radio.dataset.radioValue ?? "") === selectedValue,
        );

  const nextIndex = resolveRadioKeyIndex(currentIndex, radios.length, event.key);
  if (nextIndex === null) {
    return;
  }

  const nextRadio = radios[nextIndex];
  if (!nextRadio) {
    return;
  }

  event.preventDefault();
  onSelect(nextRadio.dataset.radioValue ?? "");
  nextRadio.focus();
}

function WalletTypeIcon({
  type,
  className = "h-4 w-4 shrink-0",
}: {
  type: SerializedWallet["type"];
  className?: string;
}) {
  if (type === "CREDIT_CARD") {
    return <CreditCard className={className} aria-hidden="true" />;
  }
  if (type === "EWALLET") {
    return <Smartphone className={className} aria-hidden="true" />;
  }
  return <Landmark className={className} aria-hidden="true" />;
}

interface TransactionSheetProps {
  open: boolean;
  formInstanceKey?: number;
  editingTransaction: SerializedTransaction | null;
  initialDraft?: TransactionDraftInput | null;
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
  defaultDateIso: string;
  remainingUncategorizedCount?: number;
  externalError?: string | null;
  onDismissExternalError?: () => void;
  onClose: () => void;
  onSave: (
    payload: TransactionPayloadInput,
    editingId: string | null,
  ) => Promise<void>;
  onSaveAndNext?: (
    payload: TransactionPayloadInput,
    editingId: string,
  ) => Promise<void>;
  onDelete: (transaction: SerializedTransaction) => Promise<void>;
}

interface TransactionSheetFormProps {
  editingTransaction: SerializedTransaction | null;
  initialDraft: TransactionDraftInput | null;
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
  defaultDateIso: string;
  remainingUncategorizedCount: number;
  onSave: (
    payload: TransactionPayloadInput,
    editingId: string | null,
  ) => Promise<void>;
  onSaveAndNext?: (
    payload: TransactionPayloadInput,
    editingId: string,
  ) => Promise<void>;
  onDelete: (transaction: SerializedTransaction) => Promise<void>;
  onSubmissionStart: () => void;
  onSubmissionEnd: () => void;
  getIsAlreadyOpen: () => boolean;
}

function TransactionSheetForm({
  editingTransaction,
  initialDraft,
  wallets,
  categories,
  defaultDateIso,
  remainingUncategorizedCount,
  onSave,
  onSaveAndNext,
  onDelete,
  onSubmissionStart,
  onSubmissionEnd,
  getIsAlreadyOpen,
}: TransactionSheetFormProps) {
  const t = useTranslations("ledger");
  const tCommon = useTranslations("common");
  const formRef = useRef<HTMLFormElement | null>(null);
  const hasActiveSubmissionRef = useRef(false);

  const markSubmissionStart = useCallback(() => {
    if (!hasActiveSubmissionRef.current) {
      hasActiveSubmissionRef.current = true;
      onSubmissionStart();
    }
  }, [onSubmissionStart]);

  const markSubmissionEnd = useCallback(() => {
    if (hasActiveSubmissionRef.current) {
      hasActiveSubmissionRef.current = false;
      onSubmissionEnd();
    }
  }, [onSubmissionEnd]);

  useEffect(() => {
    const scrollContainer = formRef.current?.parentElement;
    if (scrollContainer && scrollContainer.scrollTop > 0) {
      scrollContainer.scrollTop = 0;
    }
    if (getIsAlreadyOpen()) {
      formRef.current?.focus({ preventScroll: true });
    }
  }, [getIsAlreadyOpen]);

  useEffect(() => {
    return () => {
      markSubmissionEnd();
    };
  }, [markSubmissionEnd]);

  const activeWallets = wallets.filter((w) => w.isActive);

  // Archived wallets remain selectable ONLY in the exact slot they already occupied on this edit
  const sourceWallets = editingTransaction
    ? wallets.filter((w) => w.isActive || w.id === editingTransaction.walletId)
    : activeWallets;

  const allowedDestinationPool = editingTransaction
    ? wallets.filter((w) => w.isActive || w.id === editingTransaction.toWalletId)
    : activeWallets;

  const defaultWalletId = sourceWallets[0]?.id ?? "";
  const draftWalletId =
    !editingTransaction &&
    initialDraft?.walletId &&
    sourceWallets.some((w) => w.id === initialDraft.walletId)
      ? initialDraft.walletId
      : defaultWalletId;

  const resolvedInitialWalletId = editingTransaction?.walletId ?? draftWalletId;
  const defaultToWalletId =
    allowedDestinationPool.find((w) => w.id !== resolvedInitialWalletId)?.id ??
    "";
  const draftToWalletId =
    !editingTransaction &&
    initialDraft?.toWalletId &&
    allowedDestinationPool.some(
      (w) => w.id === initialDraft.toWalletId && w.id !== resolvedInitialWalletId,
    )
      ? initialDraft.toWalletId
      : defaultToWalletId;

  const initialType: TransactionType =
    editingTransaction?.type ?? initialDraft?.type ?? "EXPENSE";
  const initialCategoryType = getCategoryTypeForTransaction(initialType);
  const draftCategoryId =
    !editingTransaction &&
    initialDraft?.categoryId &&
    initialCategoryType !== null &&
    categories.some(
      (c) =>
        c.id === initialDraft.categoryId && c.type === initialCategoryType,
    )
      ? initialDraft.categoryId
      : "";

  const [type, setType] = useState<TransactionType>(initialType);
  const [amountInput, setAmountInput] = useState(
    editingTransaction
      ? satangToInputString(editingTransaction.amountSatang)
      : initialDraft && initialDraft.amountSatang > 0
        ? satangToInputString(initialDraft.amountSatang)
        : "",
  );
  const [merchant, setMerchant] = useState(
    editingTransaction?.merchant ?? initialDraft?.merchant ?? "",
  );
  const [walletId, setWalletId] = useState(resolvedInitialWalletId);
  const [toWalletId, setToWalletId] = useState(
    editingTransaction?.toWalletId ?? draftToWalletId,
  );
  const initialCategoryId = editingTransaction
    ? resolveCategoryAfterTypeSwitch(
        editingTransaction.categoryId ?? "",
        initialType,
        categories,
      )
    : draftCategoryId;

  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [transactionDate, setTransactionDate] = useState(
    editingTransaction?.transactionDate ??
      initialDraft?.transactionDate ??
      defaultDateIso,
  );
  const [note, setNote] = useState(
    editingTransaction?.note ?? initialDraft?.note ?? "",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const targetCategoryType = getCategoryTypeForTransaction(type);
  const filteredCategories = targetCategoryType
    ? categories.filter((c) => c.type === targetCategoryType)
    : [];
  const destinationWallets = allowedDestinationPool.filter(
    (w) => w.id !== walletId,
  );
  const canTransfer =
    sourceWallets.length >= 1 && destinationWallets.length >= 1;

  function handleTypeSwitch(nextType: TransactionType) {
    setType(nextType);
    setFormError(null);
    if (nextType === "TRANSFER") {
      setCategoryId("");
      const validDestinations = allowedDestinationPool.filter(
        (w) => w.id !== walletId,
      );
      if (!validDestinations.some((w) => w.id === toWalletId)) {
        setToWalletId(validDestinations[0]?.id ?? "");
      }
    } else {
      setCategoryId((prevCategoryId) =>
        resolveCategoryAfterTypeSwitch(prevCategoryId, nextType, categories),
      );
    }
  }

  function handleWalletChange(nextWalletId: string) {
    setWalletId(nextWalletId);
    if (type === "TRANSFER" && toWalletId === nextWalletId) {
      const alt = allowedDestinationPool.find((w) => w.id !== nextWalletId);
      setToWalletId(alt?.id ?? "");
    }
  }

  async function submitTransaction(mode: "save" | "save_and_next") {
    if (isSubmitting) {
      return;
    }

    const amountSatang = parseBahtToSatang(amountInput);
    if (amountSatang === null || amountSatang <= 0) {
      setFormError(t("invalidAmountError"));
      return;
    }

    const trimmedMerchant = merchant.trim();
    if (trimmedMerchant.length === 0 || trimmedMerchant.length > 120) {
      setFormError(t("invalidMerchantError"));
      return;
    }

    if (!walletId) {
      setFormError(t("invalidWalletError"));
      return;
    }

    if (type === "TRANSFER" && (!toWalletId || toWalletId === walletId)) {
      setFormError(t("invalidTransferWalletError"));
      return;
    }

    if (!isValidIsoDate(transactionDate)) {
      setFormError(t("invalidDateError"));
      return;
    }

    const trimmedNote = note.trim();
    const payload: TransactionPayloadInput = {
      type,
      amountSatang,
      walletId,
      toWalletId: type === "TRANSFER" ? toWalletId : null,
      categoryId:
        type === "TRANSFER" || categoryId.length === 0 ? null : categoryId,
      merchant: trimmedMerchant,
      note: trimmedNote.length > 0 ? trimmedNote : null,
      transactionDate,
      ...(editingTransaction ? {} : { source: initialDraft?.source ?? "MANUAL" }),
    };

    setIsSubmitting(true);
    markSubmissionStart();
    setFormError(null);
    try {
      if (mode === "save_and_next" && editingTransaction && onSaveAndNext) {
        await onSaveAndNext(payload, editingTransaction.id);
      } else {
        await onSave(payload, editingTransaction?.id ?? null);
      }
    } catch {
      setFormError(t("actionError"));
    } finally {
      setIsSubmitting(false);
      markSubmissionEnd();
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitTransaction("save");
  }

  async function handleConfirmDelete() {
    if (!editingTransaction || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    markSubmissionStart();
    setFormError(null);
    try {
      await onDelete(editingTransaction);
    } catch {
      setFormError(t("actionError"));
    } finally {
      setIsSubmitting(false);
      markSubmissionEnd();
    }
  }

  const editingCategoryType = editingTransaction
    ? getCategoryTypeForTransaction(editingTransaction.type)
    : null;
  const canSaveAndNext = Boolean(
    editingTransaction &&
      onSaveAndNext &&
      remainingUncategorizedCount > 0 &&
      editingTransaction.type !== "TRANSFER" &&
      editingCategoryType !== null &&
      (!editingTransaction.categoryId ||
        !categories.some(
          (c) =>
            c.id === editingTransaction.categoryId &&
            c.type === editingCategoryType,
        )),
  );
  const isSubmitDisabled =
    isSubmitting ||
    sourceWallets.length === 0 ||
    (type === "TRANSFER" && !canTransfer);

  const amountAccentClass =
    amountInput.trim().length === 0
      ? "text-text-primary"
      : type === "EXPENSE"
        ? "text-status-expense"
        : type === "INCOME" || type === "REFUND"
          ? "text-status-income"
          : "text-status-transfer";

  const walletGroupLabel =
    type === "TRANSFER" ? t("fromWalletLabel") : t("walletLabel");
  const activeSourceWalletIndex = getActiveRadioIndex(
    sourceWallets.map((w) => w.id),
    walletId,
  );
  const activeDestinationWalletIndex = getActiveRadioIndex(
    destinationWallets.map((w) => w.id),
    toWalletId,
  );
  const activeCategoryIndex = getActiveRadioIndex(
    ["", ...filteredCategories.map((c) => c.id)],
    categoryId,
  );

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      onSubmit={handleSubmit}
      noValidate
      className="min-w-0 space-y-3 outline-none"
    >
        {!editingTransaction &&
          initialDraft &&
          initialDraft.source !== "MANUAL" && (
            <div className="rounded-xl border border-border-subtle bg-elevated px-4 py-3 text-[13px] text-text-secondary">
              {t("quickInputConfirmDraftHint")}
            </div>
          )}

        <div className="min-w-0 rounded-2xl border border-border-subtle bg-elevated p-1.5">
          <div className="grid min-w-0 grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(["EXPENSE", "INCOME", "REFUND", "TRANSFER"] as const).map(
              (optionType) => {
                const selected = type === optionType;
                const label =
                  optionType === "EXPENSE"
                    ? t("typeExpense")
                    : optionType === "INCOME"
                      ? t("typeIncome")
                      : optionType === "REFUND"
                        ? t("typeRefund")
                        : t("typeTransfer");
                return (
                  <button
                    key={optionType}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleTypeSwitch(optionType)}
                    className={`min-h-11 min-w-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug transition-colors ${
                      selected
                        ? "bg-brand-accent text-brand-accent-fg"
                        : "bg-transparent text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {label}
                  </button>
                );
              },
            )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-status-expense bg-elevated px-4 py-3 text-[13px] text-status-expense"
          >
            {formError}
          </div>
        )}

        {type === "TRANSFER" && !canTransfer && (
          <div className="rounded-xl border border-status-warning-border bg-status-warning-surface px-4 py-3 text-[13px] text-status-warning">
            {t("needTwoWalletsHint")}
          </div>
        )}

        <div className="min-w-0 space-y-1.5 rounded-2xl border border-border-subtle bg-elevated px-4 py-3">
          <label
            htmlFor="tx-amount"
            className="block text-[12px] font-semibold uppercase tracking-wider text-text-secondary"
          >
            {t("amountLabel")}
          </label>
          <div className="flex min-w-0 items-baseline gap-2">
            <span
              aria-hidden="true"
              className={`shrink-0 text-[24px] font-bold tabular-nums ${amountAccentClass}`}
            >
              ฿
            </span>
            <input
              id="tx-amount"
              type="text"
              inputMode="decimal"
              required
              value={amountInput}
              onChange={(event) => setAmountInput(event.target.value)}
              placeholder={t("amountPlaceholder")}
              className={`min-h-12 w-full min-w-0 rounded-lg bg-transparent text-[28px] font-bold leading-tight tabular-nums placeholder:text-text-muted ${amountAccentClass}`}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor="tx-merchant"
            className="block text-[13px] font-medium text-text-secondary"
          >
            {t("merchantLabel")}
          </label>
          <input
            id="tx-merchant"
            type="text"
            maxLength={120}
            required
            value={merchant}
            onChange={(event) => setMerchant(event.target.value)}
            placeholder={
              type === "TRANSFER"
                ? t("merchantTransferPlaceholder")
                : t("merchantPlaceholder")
            }
            className="h-12 min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted"
          />
        </div>

        <div className="min-w-0 space-y-2">
          <p
            id="tx-wallet-label"
            className="text-[13px] font-medium text-text-secondary"
          >
            {walletGroupLabel}
          </p>
          {sourceWallets.length === 0 ? (
            <div className="rounded-xl border border-border-subtle bg-elevated px-4 py-3 text-[14px] text-text-muted">
              {t("selectWalletPlaceholder")}
            </div>
          ) : (
            <div
              id="tx-wallet"
              role="radiogroup"
              aria-labelledby="tx-wallet-label"
              onKeyDown={(event) =>
                handleRadioGroupKeyDown(event, walletId, handleWalletChange)
              }
              className="grid min-w-0 grid-cols-2 gap-2"
            >
              {sourceWallets.map((wallet, index) => {
                const selected = walletId === wallet.id;
                return (
                  <button
                    key={wallet.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={index === activeSourceWalletIndex ? 0 : -1}
                    data-radio-value={wallet.id}
                    data-wallet-id={wallet.id}
                    onClick={() => handleWalletChange(wallet.id)}
                    className={`flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[14px] font-medium transition-colors ${
                      selected
                        ? "border-brand-accent bg-surface text-text-primary ring-1 ring-brand-accent"
                        : "border-border-subtle bg-elevated text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <WalletTypeIcon
                      type={wallet.type}
                      className={`h-4 w-4 shrink-0 ${
                        selected ? "text-brand-accent" : "text-text-secondary"
                      }`}
                    />
                    <span className="min-w-0 truncate">{wallet.alias}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {type === "TRANSFER" ? (
          <div className="min-w-0 space-y-2">
            <p
              id="tx-to-wallet-label"
              className="text-[13px] font-medium text-text-secondary"
            >
              {t("toWalletLabel")}
            </p>
            {destinationWallets.length === 0 ? (
              <div className="rounded-xl border border-border-subtle bg-elevated px-4 py-3 text-[14px] text-text-muted">
                {t("selectWalletPlaceholder")}
              </div>
            ) : (
              <div
                id="tx-to-wallet"
                role="radiogroup"
                aria-labelledby="tx-to-wallet-label"
                onKeyDown={(event) =>
                  handleRadioGroupKeyDown(event, toWalletId, setToWalletId)
                }
                className="grid min-w-0 grid-cols-2 gap-2"
              >
                {destinationWallets.map((wallet, index) => {
                  const selected = toWalletId === wallet.id;
                  return (
                    <button
                      key={wallet.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={
                        canTransfer && index === activeDestinationWalletIndex
                          ? 0
                          : -1
                      }
                      data-radio-value={wallet.id}
                      data-wallet-id={wallet.id}
                      disabled={!canTransfer}
                      onClick={() => setToWalletId(wallet.id)}
                      className={`flex min-h-12 min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[14px] font-medium transition-colors disabled:opacity-60 ${
                        selected
                          ? "border-brand-accent bg-surface text-text-primary ring-1 ring-brand-accent"
                          : "border-border-subtle bg-elevated text-text-secondary hover:text-text-primary"
                      }`}
                    >
                      <WalletTypeIcon
                        type={wallet.type}
                        className={`h-4 w-4 shrink-0 ${
                          selected ? "text-brand-accent" : "text-text-secondary"
                        }`}
                      />
                      <span className="min-w-0 truncate">{wallet.alias}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="min-w-0 space-y-2">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <p
                id="tx-category-label"
                className="text-[13px] font-medium text-text-secondary"
              >
                {t("categoryLabel")}
              </p>
              {categoryId === "" && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-status-warning-border bg-status-warning-surface px-2 py-0.5 text-[12px] font-semibold text-status-warning">
                  <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{t("categoryMissingHint")}</span>
                </span>
              )}
            </div>

            <div
              id="tx-category"
              role="radiogroup"
              aria-labelledby="tx-category-label"
              onKeyDown={(event) =>
                handleRadioGroupKeyDown(event, categoryId, setCategoryId)
              }
              className="flex min-w-0 flex-wrap gap-2"
            >
              <button
                type="button"
                role="radio"
                aria-checked={categoryId === ""}
                tabIndex={activeCategoryIndex === 0 ? 0 : -1}
                data-radio-value=""
                onClick={() => setCategoryId("")}
                className={`inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-[14px] font-medium transition-colors ${
                  categoryId === ""
                    ? "border-status-warning-border bg-status-warning-surface text-status-warning ring-1 ring-status-warning-border"
                    : "border-border-subtle bg-elevated text-text-secondary hover:text-text-primary"
                }`}
              >
                <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("noCategoryOption")}</span>
              </button>

              {filteredCategories.map((cat, index) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={index + 1 === activeCategoryIndex ? 0 : -1}
                    data-radio-value={cat.id}
                    onClick={() => setCategoryId(cat.id)}
                    className={`inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-[14px] font-medium transition-colors ${
                      selected
                        ? "border-brand-accent bg-surface text-text-primary ring-1 ring-brand-accent"
                        : "border-border-subtle bg-elevated text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <CategoryIcon
                      icon={cat.icon}
                      className={`h-4 w-4 shrink-0 ${
                        selected ? "text-brand-accent" : "text-text-secondary"
                      }`}
                    />
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>

            {type === "REFUND" && (
              <p className="text-[12px] text-text-secondary">
                {t("refundCategoryHint")}
              </p>
            )}
          </div>
        )}

        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="tx-date"
              className="block text-[13px] font-medium text-text-secondary"
            >
              {t("dateLabel")}
            </label>
            <DateField
              id="tx-date"
              required
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <label
              htmlFor="tx-note"
              className="block text-[13px] font-medium text-text-secondary"
            >
              {t("noteLabel")} ({tCommon("optional")})
            </label>
            <input
              id="tx-note"
              type="text"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("notePlaceholder")}
              className="h-12 min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted"
            />
          </div>
        </div>

        {canSaveAndNext ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={isSubmitDisabled}
              onClick={() => void submitTransaction("save_and_next")}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-[15px] font-semibold tabular-nums text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-60"
            >
              <span>
                {isSubmitting
                  ? tCommon("saving")
                  : t("saveAndNextButton", {
                      count: remainingUncategorizedCount,
                    })}
              </span>
              {!isSubmitting && (
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
            </button>
            <button
              type="submit"
              disabled={isSubmitDisabled}
              className="flex min-h-12 w-full items-center justify-center rounded-xl border border-border-subtle bg-elevated px-4 text-[14px] font-semibold text-text-primary transition-colors hover:bg-surface active:opacity-85 disabled:opacity-60"
            >
              {isSubmitting ? tCommon("saving") : t("saveAndCloseButton")}
            </button>
          </div>
        ) : (
          <button
            type="submit"
            disabled={isSubmitDisabled}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-accent px-4 text-[15px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-60"
          >
            {isSubmitting ? tCommon("saving") : tCommon("save")}
          </button>
        )}

        {editingTransaction && (
          <div className="border-t border-border-subtle pt-4">
            {confirmingDelete ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-11 rounded-xl bg-elevated px-3 text-[14px] font-medium text-text-secondary"
                >
                  {tCommon("cancel")}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmDelete}
                  className="min-h-11 rounded-xl border border-status-expense bg-surface px-3 text-[14px] font-semibold text-status-expense"
                >
                  {isSubmitting ? tCommon("deleting") : tCommon("confirmDelete")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmingDelete(true)}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-medium text-status-expense transition-colors hover:bg-elevated"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{tCommon("delete")}</span>
              </button>
            )}
          </div>
        )}
      </form>
  );
}

export function TransactionSheet({
  open,
  formInstanceKey = 0,
  editingTransaction,
  initialDraft = null,
  wallets,
  categories,
  defaultDateIso,
  remainingUncategorizedCount = 0,
  externalError = null,
  onDismissExternalError,
  onClose,
  onSave,
  onSaveAndNext,
  onDelete,
}: TransactionSheetProps) {
  const t = useTranslations("ledger");
  const tCommon = useTranslations("common");
  const activeSubmissionsRef = useRef(0);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    wasOpenRef.current = open;
  }, [open]);

  const getIsAlreadyOpen = useCallback(() => wasOpenRef.current, []);

  const handleSubmissionStart = useCallback(() => {
    activeSubmissionsRef.current += 1;
  }, []);

  const handleSubmissionEnd = useCallback(() => {
    activeSubmissionsRef.current = Math.max(0, activeSubmissionsRef.current - 1);
  }, []);

  const handleSafeClose = useCallback(() => {
    if (activeSubmissionsRef.current > 0) {
      return;
    }
    onClose();
  }, [onClose]);

  const resolvedFormKey = `${formInstanceKey}:${
    editingTransaction?.id ?? (initialDraft ? "draft" : "new")
  }`;

  return (
    <BottomSheet
      open={open}
      onClose={handleSafeClose}
      title={editingTransaction ? t("editTitle") : t("createTitle")}
    >
      {externalError && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-status-expense bg-elevated px-3.5 py-2.5 text-[13px] text-status-expense"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">{externalError}</span>
          </div>
          {onDismissExternalError && (
            <button
              type="button"
              onClick={onDismissExternalError}
              className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-[13px] font-semibold text-text-primary transition-colors hover:bg-surface"
            >
              {tCommon("close")}
            </button>
          )}
        </div>
      )}
      <TransactionSheetForm
        key={resolvedFormKey}
        editingTransaction={editingTransaction}
        initialDraft={initialDraft}
        wallets={wallets}
        categories={categories}
        defaultDateIso={defaultDateIso}
        remainingUncategorizedCount={remainingUncategorizedCount}
        onSave={onSave}
        onSaveAndNext={onSaveAndNext}
        onDelete={onDelete}
        onSubmissionStart={handleSubmissionStart}
        onSubmissionEnd={handleSubmissionEnd}
        getIsAlreadyOpen={getIsAlreadyOpen}
      />
    </BottomSheet>
  );
}
