"use client";

import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RecurringRuleSheet } from "@/components/bills/recurring-rule-sheet";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { CategoryIcon } from "@/components/ui/category-icon";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";
import type { RecurringActionType } from "@/db/finance-schema";
import { formatShortTransactionDate } from "@/domain/billing-cycle";
import type {
  BillsOverview,
  SerializedRecurringRule,
} from "@/domain/ledger-types";
import { formatSatang } from "@/domain/money";
import {
  classifyManualBillStatus,
  summarizeRecurringMonthlyBurn,
  summarizeUpcomingManualBills,
} from "@/domain/recurring";

type ActionFilter = "ALL" | RecurringActionType;

interface BillsViewProps {
  initialOverview: BillsOverview;
  locale: "th" | "en";
}

export function sortRecurringRulesForDisplay(
  rules: readonly SerializedRecurringRule[],
): SerializedRecurringRule[] {
  return [...rules].sort((a, b) => {
    if (a.isActive !== b.isActive) {
      return a.isActive ? -1 : 1;
    }
    if (a.nextRunDate !== b.nextRunDate) {
      return a.nextRunDate.localeCompare(b.nextRunDate);
    }
    return a.title.localeCompare(b.title);
  });
}

function updateOverviewWithRules(
  prev: BillsOverview,
  nextRules: SerializedRecurringRule[],
): BillsOverview {
  return {
    ...prev,
    rules: sortRecurringRulesForDisplay(nextRules),
    upcomingManualBills: summarizeUpcomingManualBills(
      nextRules,
      prev.referenceDateIso,
    ),
  };
}

export function BillsView({ initialOverview, locale }: BillsViewProps) {
  const router = useRouter();
  const t = useTranslations("bills");
  const tCommon = useTranslations("common");

  const [overview, setOverview] = useState<BillsOverview>(() => ({
    ...initialOverview,
    rules: sortRecurringRulesForDisplay(initialOverview.rules),
  }));
  const [filter, setFilter] = useState<ActionFilter>("ALL");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [markingPaidIds, setMarkingPaidIds] = useState<Record<string, boolean>>(
    {},
  );

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  const [editingRule, setEditingRule] = useState<SerializedRecurringRule | null>(
    null,
  );

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshOverview = useCallback(async () => {
    setIsRefreshing(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/recurring?overview=1");
      if (!res.ok) {
        setLoadError(t("loadError"));
        return;
      }
      const data = (await res.json()) as { overview: BillsOverview };
      setOverview({
        ...data.overview,
        rules: sortRecurringRulesForDisplay(data.overview.rules),
      });
    } catch {
      setLoadError(t("loadError"));
    } finally {
      setIsRefreshing(false);
    }
  }, [t]);

  const activeWalletsCount = useMemo(
    () => overview.wallets.filter((w) => w.isActive).length,
    [overview.wallets],
  );
  const walletMap = useMemo(
    () => new Map(overview.wallets.map((w) => [w.id, w])),
    [overview.wallets],
  );
  const categoryMap = useMemo(
    () => new Map(overview.categories.map((c) => [c.id, c])),
    [overview.categories],
  );

  const manualRules = useMemo(
    () => overview.rules.filter((rule) => rule.actionType === "MANUAL_PAY"),
    [overview.rules],
  );
  const autoRules = useMemo(
    () => overview.rules.filter((rule) => rule.actionType === "AUTO_CHARGE"),
    [overview.rules],
  );
  const burnSummary = useMemo(
    () => summarizeRecurringMonthlyBurn(overview.rules),
    [overview.rules],
  );

  const showManualSection = filter === "ALL" || filter === "MANUAL_PAY";
  const showAutoSection = filter === "ALL" || filter === "AUTO_CHARGE";

  const visibleCount =
    (showManualSection ? manualRules.length : 0) +
    (showAutoSection ? autoRules.length : 0);

  function openCreateSheet() {
    if (activeWalletsCount === 0) {
      router.push("/settings");
      return;
    }
    setEditingRule(null);
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }

  function openEditSheet(rule: SerializedRecurringRule) {
    setEditingRule(rule);
    setSheetKey((prev) => prev + 1);
    setSheetOpen(true);
  }

  function handleRuleSaved(
    savedRule: SerializedRecurringRule,
    mode: "create" | "edit",
  ) {
    setMutationError(null);
    setOverview((prev) => {
      const nextRules =
        mode === "edit"
          ? prev.rules.map((item) =>
              item.id === savedRule.id ? savedRule : item,
            )
          : [...prev.rules, savedRule];
      return updateOverviewWithRules(prev, nextRules);
    });
    setSheetOpen(false);
    showToast(mode === "edit" ? t("toastUpdated") : t("toastCreated"));
    router.refresh();
  }

  function handleRuleDeleted(ruleId: string) {
    setMutationError(null);
    setOverview((prev) =>
      updateOverviewWithRules(
        prev,
        prev.rules.filter((item) => item.id !== ruleId),
      ),
    );
    setSheetOpen(false);
    showToast(t("toastDeleted"));
    router.refresh();
  }

  async function handleMarkAsPaid(rule: SerializedRecurringRule) {
    if (markingPaidIds[rule.id]) {
      return;
    }
    setMutationError(null);
    setMarkingPaidIds((prev) => ({ ...prev, [rule.id]: true }));

    try {
      const res = await fetch(
        `/api/recurring/${encodeURIComponent(rule.id)}/mark-paid`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedNextRunDate: rule.nextRunDate }),
        },
      );

      if (res.status === 409) {
        await refreshOverview();
        showToast(t("alreadyProcessedNotice"));
        router.refresh();
        return;
      }

      if (!res.ok) {
        setMutationError(t("actionError"));
        return;
      }

      const data = (await res.json()) as { rule: SerializedRecurringRule };
      setOverview((prev) =>
        updateOverviewWithRules(
          prev,
          prev.rules.map((item) =>
            item.id === data.rule.id ? data.rule : item,
          ),
        ),
      );
      showToast(t("toastMarkedPaid"));
      router.refresh();
    } catch {
      setMutationError(t("actionError"));
    } finally {
      setMarkingPaidIds((prev) => {
        const next = { ...prev };
        delete next[rule.id];
        return next;
      });
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h1 className="min-w-0 text-[22px] font-semibold text-text-primary">
          {t("pageTitle")}
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void refreshOverview()}
            aria-label={t("refreshButton")}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>

          {activeWalletsCount > 0 && (
            <button
              type="button"
              onClick={openCreateSheet}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("addButton")}</span>
            </button>
          )}
        </div>
      </div>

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
          className="space-y-3 rounded-2xl border border-status-expense bg-surface p-5 text-center"
        >
          <p className="text-[14px] text-status-expense">{loadError}</p>
          <button
            type="button"
            onClick={() => void refreshOverview()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{tCommon("retry")}</span>
          </button>
        </section>
      )}

      {overview.rules.length > 0 && (
        <section
          aria-label={t("monthlyBurnLabel")}
          className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4"
        >
          <div className="space-y-1">
            <p className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
              {t("monthlyBurnLabel")}
            </p>
            <p className="text-[32px] font-bold tracking-tight tabular-nums text-text-primary">
              {formatSatang(burnSummary.totalMonthlyEquivalentSatang)}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-secondary">
              <span className="tabular-nums">
                {burnSummary.pausedCount > 0
                  ? t("monthlyBurnActiveAndPaused", {
                      active: burnSummary.activeCount,
                      paused: burnSummary.pausedCount,
                    })
                  : t("monthlyBurnActiveOnly", {
                      active: burnSummary.activeCount,
                    })}
              </span>
              {burnSummary.activeYearlyCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-text-muted">
                    ·
                  </span>
                  <span className="text-text-muted">
                    {t("monthlyBurnYearlyHint")}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-3 border-t border-border-subtle pt-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[12px] text-text-secondary">
                {t("monthlyBurnManualLabel")}
              </p>
              <p className="text-[15px] font-semibold tabular-nums text-status-warning">
                {formatSatang(burnSummary.manualMonthlyEquivalentSatang)}
              </p>
              <p className="text-[12px] tabular-nums text-text-muted">
                {t("monthlyBurnRuleCount", {
                  count: burnSummary.activeManualCount,
                })}
              </p>
            </div>

            <div className="min-w-0 space-y-0.5">
              <p className="text-[12px] text-text-secondary">
                {t("monthlyBurnAutoLabel")}
              </p>
              <p className="text-[15px] font-semibold tabular-nums text-brand-accent">
                {formatSatang(burnSummary.autoMonthlyEquivalentSatang)}
              </p>
              <p className="text-[12px] tabular-nums text-text-muted">
                {t("monthlyBurnRuleCount", {
                  count: burnSummary.activeAutoCount,
                })}
              </p>
            </div>
          </div>
        </section>
      )}

      {overview.rules.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "ALL", label: t("filterAll") },
              { value: "MANUAL_PAY", label: t("filterManual") },
              { value: "AUTO_CHARGE", label: t("filterAuto") },
            ] as const
          ).map((option) => {
            const selected = filter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(option.value)}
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
        </div>
      )}

      {isRefreshing ? (
        <FatCatLoader label={tCommon("loading")} />
      ) : activeWalletsCount === 0 && overview.rules.length === 0 ? (
        <section className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6 text-center">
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
      ) : overview.rules.length === 0 ? (
        <section className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-elevated text-text-secondary">
            <MaewsaveMark size={36} decorative />
          </div>
          <div className="space-y-2">
            <h2 className="text-[18px] font-semibold text-text-primary">
              {t("emptyTitle")}
            </h2>
            <p className="text-[14px] text-text-secondary">
              {t("emptyDescription")}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateSheet}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-accent px-5 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85"
          >
            {t("addFirstButton")}
          </button>
        </section>
      ) : visibleCount === 0 ? (
        <section className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-elevated text-text-secondary">
            <MaewsaveMark size={36} decorative />
          </div>
          <div className="space-y-2">
            <h2 className="text-[18px] font-semibold text-text-primary">
              {t("emptyFilteredTitle")}
            </h2>
            <p className="text-[14px] text-text-secondary">
              {t("emptyFilteredDescription")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFilter("ALL")}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-elevated px-5 text-[14px] font-semibold text-text-primary"
          >
            {t("showAllFilter")}
          </button>
        </section>
      ) : (
        <div className="space-y-5">
          {showManualSection && manualRules.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <CalendarClock
                  className="h-4 w-4 text-status-warning"
                  aria-hidden="true"
                />
                <h2 className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t("manualSectionTitle")}
                </h2>
              </div>

              <ul className="space-y-3">
                {manualRules.map((rule) => {
                  const wallet = walletMap.get(rule.walletId);
                  const category = rule.categoryId
                    ? categoryMap.get(rule.categoryId)
                    : undefined;
                  const walletArchived = wallet ? !wallet.isActive : true;
                  const isMarking = Boolean(markingPaidIds[rule.id]);

                  const { status, daysUntilDue } = classifyManualBillStatus(
                    rule.nextRunDate,
                    overview.referenceDateIso,
                  );

                  let statusLabel = t("scheduledBadge");
                  let statusClass =
                    "bg-elevated text-text-secondary border border-border-subtle";
                  if (!rule.isActive) {
                    statusLabel = t("pausedBadge");
                    statusClass =
                      "bg-elevated text-text-muted border border-border-subtle";
                  } else if (status === "OVERDUE") {
                    statusLabel = t("overdueBadge", {
                      days: Math.abs(daysUntilDue),
                    });
                    statusClass =
                      "bg-elevated text-status-expense border border-status-expense";
                  } else if (status === "DUE_TODAY") {
                    statusLabel = t("dueTodayBadge");
                    statusClass =
                      "bg-elevated text-status-warning border border-status-warning";
                  } else if (status === "UPCOMING") {
                    statusLabel = t("upcomingBadge", { days: daysUntilDue });
                    statusClass =
                      "bg-elevated text-status-warning border border-border-subtle";
                  }

                  const frequencyLabel =
                    rule.frequency === "YEARLY"
                      ? t("frequencyYearly")
                      : t("frequencyMonthly");

                  return (
                    <li
                      key={rule.id}
                      className={`min-w-0 space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 ${
                        rule.isActive ? "" : "opacity-75"
                      }`}
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[12px] font-semibold tabular-nums ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                            <span className="inline-flex items-center rounded-lg bg-elevated px-2 py-0.5 text-[12px] font-medium text-text-secondary">
                              {frequencyLabel}
                            </span>
                          </div>
                          <h3 className="truncate text-[16px] font-semibold text-text-primary">
                            {rule.title}
                          </h3>
                        </div>

                        <p className="shrink-0 text-[18px] font-bold tabular-nums text-text-primary">
                          {formatSatang(rule.amountSatang)}
                        </p>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="min-w-0 truncate">
                            {[
                              wallet?.alias ?? "—",
                              walletArchived ? t("archivedWalletBadge") : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {category && (
                            <>
                              <span aria-hidden="true" className="text-text-muted">
                                ·
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-elevated px-2 py-0.5 text-[12px] font-medium text-text-secondary">
                                <CategoryIcon
                                  icon={category.icon}
                                  className="h-3.5 w-3.5 shrink-0 text-text-secondary"
                                />
                                <span className="truncate">{category.name}</span>
                              </span>
                            </>
                          )}
                        </div>
                        <span className="shrink-0 tabular-nums">
                          {t("nextDueLabel")}:{" "}
                          <strong className="font-medium text-text-primary">
                            {formatShortTransactionDate(rule.nextRunDate, locale)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2 border-t border-border-subtle pt-3">
                        <button
                          type="button"
                          disabled={!rule.isActive || walletArchived || isMarking}
                          onClick={() => void handleMarkAsPaid(rule)}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 text-[14px] font-semibold text-brand-accent-fg transition-opacity active:opacity-85 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {isMarking
                              ? t("markingPaidButton")
                              : t("markAsPaidButton")}
                          </span>
                        </button>

                        <button
                          type="button"
                          aria-label={`${t("editButton")} ${rule.title}`}
                          onClick={() => openEditSheet(rule)}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-border-subtle bg-elevated px-3 text-[13px] font-medium text-text-primary"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          <span>{t("editButton")}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {showAutoSection && autoRules.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Repeat
                  className="h-4 w-4 text-brand-accent"
                  aria-hidden="true"
                />
                <h2 className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
                  {t("autoSectionTitle")}
                </h2>
              </div>

              <ul className="space-y-3">
                {autoRules.map((rule) => {
                  const wallet = walletMap.get(rule.walletId);
                  const category = rule.categoryId
                    ? categoryMap.get(rule.categoryId)
                    : undefined;
                  const walletArchived = wallet ? !wallet.isActive : true;
                  const frequencyLabel =
                    rule.frequency === "YEARLY"
                      ? t("frequencyYearly")
                      : t("frequencyMonthly");

                  return (
                    <li
                      key={rule.id}
                      className={`min-w-0 space-y-3 rounded-2xl border border-border-subtle bg-surface p-4 ${
                        rule.isActive ? "" : "opacity-75"
                      }`}
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-lg border border-border-subtle bg-elevated px-2 py-0.5 text-[12px] font-semibold ${
                                rule.isActive
                                  ? "text-status-income"
                                  : "text-text-muted"
                              }`}
                            >
                              {rule.isActive
                                ? t("activeBadge")
                                : t("pausedBadge")}
                            </span>
                            <span className="inline-flex items-center rounded-lg bg-elevated px-2 py-0.5 text-[12px] font-medium text-text-secondary">
                              {frequencyLabel}
                            </span>
                          </div>
                          <h3 className="truncate text-[16px] font-semibold text-text-primary">
                            {rule.title}
                          </h3>
                        </div>

                        <p className="shrink-0 text-[18px] font-bold tabular-nums text-text-primary">
                          {formatSatang(rule.amountSatang)}
                        </p>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="min-w-0 truncate">
                            {[
                              wallet?.alias ?? "—",
                              walletArchived ? t("archivedWalletBadge") : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {category && (
                            <>
                              <span aria-hidden="true" className="text-text-muted">
                                ·
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-elevated px-2 py-0.5 text-[12px] font-medium text-text-secondary">
                                <CategoryIcon
                                  icon={category.icon}
                                  className="h-3.5 w-3.5 shrink-0 text-text-secondary"
                                />
                                <span className="truncate">{category.name}</span>
                              </span>
                            </>
                          )}
                        </div>
                        <span className="shrink-0 tabular-nums">
                          {t("nextAutoChargeLabel")}:{" "}
                          <strong className="font-medium text-text-primary">
                            {formatShortTransactionDate(rule.nextRunDate, locale)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex justify-end border-t border-border-subtle pt-3">
                        <button
                          type="button"
                          aria-label={`${t("editButton")} ${rule.title}`}
                          onClick={() => openEditSheet(rule)}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl border border-border-subtle bg-elevated px-4 text-[13px] font-medium text-text-primary"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          <span>{t("editButton")}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-[448px] px-4"
        >
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-elevated px-4 py-3">
            <span className="text-[14px] font-medium text-text-primary">
              {toastMessage}
            </span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-[13px] font-semibold text-brand-accent"
            >
              {tCommon("close")}
            </button>
          </div>
        </div>
      )}

      <RecurringRuleSheet
        key={sheetKey}
        open={sheetOpen}
        editingRule={editingRule}
        wallets={overview.wallets}
        categories={overview.categories}
        locale={locale}
        onClose={() => setSheetOpen(false)}
        onSaved={handleRuleSaved}
        onDeleted={handleRuleDeleted}
      />
    </div>
  );
}
