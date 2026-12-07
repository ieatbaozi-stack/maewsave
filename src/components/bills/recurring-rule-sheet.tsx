"use client";

import { Info, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { sanitizeDayDigitsInput } from "@/components/settings/wallets-manager";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type {
  RecurringActionType,
  RecurringFrequency,
} from "@/db/finance-schema";
import type {
  SerializedCategory,
  SerializedRecurringRule,
  SerializedWallet,
} from "@/domain/ledger-types";
import { parseBahtToSatang, satangToInputString } from "@/domain/money";

const MONTH_LABELS: Record<"th" | "en", readonly string[]> = {
  th: [
    "1 · มกราคม",
    "2 · กุมภาพันธ์",
    "3 · มีนาคม",
    "4 · เมษายน",
    "5 · พฤษภาคม",
    "6 · มิถุนายน",
    "7 · กรกฎาคม",
    "8 · สิงหาคม",
    "9 · กันยายน",
    "10 · ตุลาคม",
    "11 · พฤศจิกายน",
    "12 · ธันวาคม",
  ],
  en: [
    "1 · January",
    "2 · February",
    "3 · March",
    "4 · April",
    "5 · May",
    "6 · June",
    "7 · July",
    "8 · August",
    "9 · September",
    "10 · October",
    "11 · November",
    "12 · December",
  ],
};

interface RecurringRuleSheetProps {
  open: boolean;
  editingRule: SerializedRecurringRule | null;
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
  locale: "th" | "en";
  onClose: () => void;
  onSaved: (rule: SerializedRecurringRule, mode: "create" | "edit") => void;
  onDeleted: (ruleId: string) => void;
}

export function RecurringRuleSheet({
  open,
  editingRule,
  wallets,
  categories,
  locale,
  onClose,
  onSaved,
  onDeleted,
}: RecurringRuleSheetProps) {
  const t = useTranslations("bills");
  const tCommon = useTranslations("common");

  const activeWallets = wallets.filter((w) => w.isActive);
  const selectableWallets = editingRule
    ? wallets.filter((w) => w.isActive || w.id === editingRule.walletId)
    : activeWallets;
  const expenseCategories = categories.filter((c) => c.type === "EXPENSE");

  const defaultWalletId = selectableWallets[0]?.id ?? "";

  const [title, setTitle] = useState(editingRule?.title ?? "");
  const [amountInput, setAmountInput] = useState(
    editingRule ? satangToInputString(editingRule.amountSatang) : "",
  );
  const [actionType, setActionType] = useState<RecurringActionType>(
    editingRule?.actionType ?? "MANUAL_PAY",
  );
  const [frequency, setFrequency] = useState<RecurringFrequency>(
    editingRule?.frequency ?? "MONTHLY",
  );
  const [billingDayInput, setBillingDayInput] = useState(
    editingRule ? String(editingRule.billingDay) : "1",
  );
  const [billingMonth, setBillingMonth] = useState<number>(
    editingRule?.billingMonth ?? 1,
  );
  const [walletId, setWalletId] = useState(
    editingRule?.walletId ?? defaultWalletId,
  );
  const [categoryId, setCategoryId] = useState(editingRule?.categoryId ?? "");
  const [isActive, setIsActive] = useState(editingRule?.isActive ?? true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const monthOptions = MONTH_LABELS[locale];

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0 || trimmedTitle.length > 100) {
      setFormError(t("invalidTitleError"));
      return;
    }

    const amountSatang = parseBahtToSatang(amountInput);
    if (amountSatang === null || amountSatang <= 0) {
      setFormError(t("invalidAmountError"));
      return;
    }

    const trimmedDay = billingDayInput.trim();
    if (!/^\d{1,2}$/.test(trimmedDay)) {
      setFormError(t("invalidBillingDayError"));
      return;
    }
    const billingDay = Number.parseInt(trimmedDay, 10);
    if (billingDay < 1 || billingDay > 31) {
      setFormError(t("invalidBillingDayError"));
      return;
    }

    if (frequency === "YEARLY" && (billingMonth < 1 || billingMonth > 12)) {
      setFormError(t("invalidBillingMonthError"));
      return;
    }

    if (!walletId) {
      setFormError(t("invalidWalletError"));
      return;
    }

    const payload = {
      title: trimmedTitle,
      amountSatang,
      walletId,
      categoryId: categoryId.length > 0 ? categoryId : null,
      frequency,
      billingDay,
      billingMonth: frequency === "YEARLY" ? billingMonth : null,
      actionType,
      isActive,
    };

    setIsSubmitting(true);
    setFormError(null);

    try {
      const url = editingRule
        ? `/api/recurring/${editingRule.id}`
        : "/api/recurring";
      const method = editingRule ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        setFormError(t("actionError"));
        return;
      }

      const data = (await res.json()) as { rule: SerializedRecurringRule };
      onSaved(data.rule, editingRule ? "edit" : "create");
    } catch {
      setFormError(t("actionError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!editingRule || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch(`/api/recurring/${editingRule.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setFormError(t("actionError"));
        return;
      }
      onDeleted(editingRule.id);
    } catch {
      setFormError(t("actionError"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={isSubmitting ? () => undefined : onClose}
      title={editingRule ? t("editTitle") : t("createTitle")}
    >
      <form onSubmit={handleSubmit} noValidate className="min-w-0 space-y-4">
        {editingRule && (
          <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-elevated px-4 py-3 text-[13px] text-text-secondary">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent"
              aria-hidden="true"
            />
            <span>{t("nonRetroactiveHint")}</span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-status-expense bg-elevated px-4 py-3 text-[13px] text-status-expense"
          >
            {formError}
          </div>
        )}

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="recurring-amount"
            className="block text-[13px] font-medium text-text-secondary"
          >
            {t("amountLabel")}
          </label>
          <input
            id="recurring-amount"
            type="text"
            inputMode="decimal"
            required
            value={amountInput}
            onChange={(event) => setAmountInput(event.target.value)}
            placeholder={t("amountPlaceholder")}
            className="min-h-14 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 text-[24px] font-bold tabular-nums text-text-primary placeholder:text-text-muted"
          />
        </div>

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="recurring-title"
            className="block text-[13px] font-medium text-text-secondary"
          >
            {t("titleLabel")}
          </label>
          <input
            id="recurring-title"
            type="text"
            maxLength={100}
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t("titlePlaceholder")}
            className="min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 text-base text-text-primary placeholder:text-text-muted"
          />
        </div>

        <div className="min-w-0 space-y-2">
          <p className="text-[13px] font-medium text-text-secondary">
            {t("actionTypeLabel")}
          </p>
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                { value: "MANUAL_PAY", label: t("actionManualPay") },
                { value: "AUTO_CHARGE", label: t("actionAutoCharge") },
              ] as const
            ).map((option) => {
              const selected = actionType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActionType(option.value)}
                  className={`min-h-11 min-w-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug transition-colors ${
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

        <div className="min-w-0 space-y-2">
          <p className="text-[13px] font-medium text-text-secondary">
            {t("frequencyLabel")}
          </p>
          <div className="grid min-w-0 grid-cols-2 gap-2">
            {(
              [
                { value: "MONTHLY", label: t("frequencyMonthly") },
                { value: "YEARLY", label: t("frequencyYearly") },
              ] as const
            ).map((option) => {
              const selected = frequency === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFrequency(option.value)}
                  className={`min-h-11 min-w-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug transition-colors ${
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

        <div
          className={`grid min-w-0 gap-3 ${
            frequency === "YEARLY" ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          <div className="min-w-0 space-y-2">
            <label
              htmlFor="recurring-billing-day"
              className="block text-[13px] font-medium text-text-secondary"
            >
              {t("billingDayLabel")}
            </label>
            <input
              id="recurring-billing-day"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              required
              value={billingDayInput}
              onChange={(event) =>
                setBillingDayInput(sanitizeDayDigitsInput(event.target.value))
              }
              placeholder={t("billingDayPlaceholder")}
              className="min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 text-base tabular-nums text-text-primary placeholder:text-text-muted"
            />
          </div>

          {frequency === "YEARLY" && (
            <div className="min-w-0 space-y-2">
              <label
                htmlFor="recurring-billing-month"
                className="block text-[13px] font-medium text-text-secondary"
              >
                {t("billingMonthLabel")}
              </label>
              <select
                id="recurring-billing-month"
                value={billingMonth}
                onChange={(event) =>
                  setBillingMonth(Number.parseInt(event.target.value, 10))
                }
                className="min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-3 text-base tabular-nums text-text-primary"
              >
                {monthOptions.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="recurring-wallet"
            className="block text-[13px] font-medium text-text-secondary"
          >
            {t("walletLabel")}
          </label>
          <select
            id="recurring-wallet"
            value={walletId}
            onChange={(event) => setWalletId(event.target.value)}
            className="min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 text-base text-text-primary"
          >
            {selectableWallets.length === 0 ? (
              <option value="">{t("selectWalletPlaceholder")}</option>
            ) : (
              selectableWallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.alias}
                  {!wallet.isActive ? ` (${t("archivedWalletBadge")})` : ""}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="min-w-0 space-y-2">
          <label
            htmlFor="recurring-category"
            className="block text-[13px] font-medium text-text-secondary"
          >
            {t("categoryLabel")} ({tCommon("optional")})
          </label>
          <select
            id="recurring-category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="min-h-12 w-full min-w-0 rounded-xl border border-border-subtle bg-elevated px-4 text-base text-text-primary"
          >
            <option value="">{t("noCategoryOption")}</option>
            {expenseCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        {editingRule && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-elevated px-4 py-2">
            <span className="text-[14px] font-medium text-text-primary">
              {t("activeStatusLabel")}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label={t("activeStatusLabel")}
              onClick={() => setIsActive((prev) => !prev)}
              className={`min-h-11 rounded-xl px-4 text-[13px] font-semibold transition-colors ${
                isActive
                  ? "bg-brand-accent text-brand-accent-fg"
                  : "bg-surface text-text-secondary border border-border-subtle"
              }`}
            >
              {isActive ? t("activeToggleOn") : t("activeToggleOff")}
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || selectableWallets.length === 0}
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-accent px-4 text-[15px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-60"
        >
          {isSubmitting ? tCommon("saving") : tCommon("save")}
        </button>

        {editingRule && (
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
                  onClick={() => void handleConfirmDelete()}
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
    </BottomSheet>
  );
}
