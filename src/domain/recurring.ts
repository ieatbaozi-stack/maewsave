import type {
  RecurringActionType,
  RecurringFrequency,
} from "@/db/finance-schema";
import {
  clampDayOfMonth,
  formatIsoDate,
  MAX_FINANCE_YEAR,
  MIN_FINANCE_YEAR,
  parseIsoDate,
} from "./billing-cycle";

export const MANUAL_REMINDER_LEAD_DAYS = [3, 1, 0] as const;
export const UPCOMING_MANUAL_BILL_WINDOW_DAYS = 7;

export type ManualBillStatus = "OVERDUE" | "DUE_TODAY" | "UPCOMING" | "SCHEDULED";

export interface RecurringScheduleInput {
  frequency: RecurringFrequency;
  billingDay: number;
  billingMonth: number | null;
}

export interface ManualReminderRuleInput {
  isActive: boolean;
  actionType: RecurringActionType;
  nextRunDate: string;
  lastRemindedDate: string | null;
}

export interface UpcomingManualBillRuleInput {
  id: string;
  title: string;
  amountSatang: number;
  walletId: string;
  categoryId: string | null;
  actionType: RecurringActionType;
  isActive: boolean;
  nextRunDate: string;
}

export interface UpcomingManualBillItem {
  id: string;
  title: string;
  amountSatang: number;
  walletId: string;
  categoryId: string | null;
  nextRunDate: string;
  daysUntilDue: number;
  status: ManualBillStatus;
}

export interface RecurringBurnRuleInput {
  amountSatang: number;
  frequency: RecurringFrequency;
  actionType: RecurringActionType;
  isActive: boolean;
}

export interface RecurringMonthlyBurnSummary {
  totalMonthlyEquivalentSatang: number;
  manualMonthlyEquivalentSatang: number;
  autoMonthlyEquivalentSatang: number;
  activeCount: number;
  pausedCount: number;
  activeManualCount: number;
  activeAutoCount: number;
  activeYearlyCount: number;
}

const MS_PER_DAY = 86_400_000;
const MAX_SAFE_SATANG_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertNonNegativeSafeSatang(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer: ${value}`);
  }
}

function toSafeSatangNumber(value: bigint, label: string): number {
  if (value > MAX_SAFE_SATANG_BIGINT) {
    throw new RangeError(`${label} exceeds Number.MAX_SAFE_INTEGER`);
  }
  return Number(value);
}

function assertValidSchedule(schedule: RecurringScheduleInput): void {
  if (
    !Number.isInteger(schedule.billingDay) ||
    schedule.billingDay < 1 ||
    schedule.billingDay > 31
  ) {
    throw new RangeError(`billingDay must be between 1 and 31: ${schedule.billingDay}`);
  }

  if (schedule.frequency === "YEARLY") {
    if (
      schedule.billingMonth === null ||
      !Number.isInteger(schedule.billingMonth) ||
      schedule.billingMonth < 1 ||
      schedule.billingMonth > 12
    ) {
      throw new RangeError(
        `billingMonth must be between 1 and 12 for YEARLY rules: ${String(schedule.billingMonth)}`,
      );
    }
  } else if (schedule.billingMonth !== null) {
    throw new RangeError(
      `billingMonth must be null for MONTHLY rules: ${String(schedule.billingMonth)}`,
    );
  }
}

function assertYearInBounds(year: number): void {
  if (year < MIN_FINANCE_YEAR || year > MAX_FINANCE_YEAR) {
    throw new RangeError(`Year out of allowed bounds: ${year}`);
  }
}

/**
 * Computes exact calendar day delta (`toIso - fromIso`) in whole days.
 */
export function diffIsoDays(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) {
    throw new RangeError(`Invalid ISO date(s): ${fromIso}, ${toIso}`);
  }
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.trunc((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Computes the initial `YYYY-MM-DD` run date on or after `referenceDateIso`.
 */
export function computeInitialNextRunDate(
  schedule: RecurringScheduleInput,
  referenceDateIso: string,
): string {
  assertValidSchedule(schedule);
  const ref = parseIsoDate(referenceDateIso);
  if (!ref) {
    throw new RangeError(`Invalid reference date: ${referenceDateIso}`);
  }

  if (schedule.frequency === "MONTHLY") {
    const thisMonthDay = clampDayOfMonth(ref.year, ref.month, schedule.billingDay);
    const thisMonthCandidate = formatIsoDate({
      year: ref.year,
      month: ref.month,
      day: thisMonthDay,
    });
    if (thisMonthCandidate >= referenceDateIso) {
      return thisMonthCandidate;
    }

    const nextYear = ref.month === 12 ? ref.year + 1 : ref.year;
    const nextMonth = ref.month === 12 ? 1 : ref.month + 1;
    assertYearInBounds(nextYear);
    return formatIsoDate({
      year: nextYear,
      month: nextMonth,
      day: clampDayOfMonth(nextYear, nextMonth, schedule.billingDay),
    });
  }

  const billingMonth = schedule.billingMonth as number;
  const thisYearDay = clampDayOfMonth(ref.year, billingMonth, schedule.billingDay);
  const thisYearCandidate = formatIsoDate({
    year: ref.year,
    month: billingMonth,
    day: thisYearDay,
  });
  if (thisYearCandidate >= referenceDateIso) {
    return thisYearCandidate;
  }

  const nextYear = ref.year + 1;
  assertYearInBounds(nextYear);
  return formatIsoDate({
    year: nextYear,
    month: billingMonth,
    day: clampDayOfMonth(nextYear, billingMonth, schedule.billingDay),
  });
}

/**
 * Advances a recurring run date to the next cycle strictly from `billingDay` / `billingMonth`
 * so day 31 (or Feb 29) recovers after shorter months/years.
 */
export function advanceRecurringRunDate(
  currentRunDateIso: string,
  schedule: RecurringScheduleInput,
): string {
  assertValidSchedule(schedule);
  const current = parseIsoDate(currentRunDateIso);
  if (!current) {
    throw new RangeError(`Invalid run date: ${currentRunDateIso}`);
  }

  if (schedule.frequency === "MONTHLY") {
    const nextYear = current.month === 12 ? current.year + 1 : current.year;
    const nextMonth = current.month === 12 ? 1 : current.month + 1;
    assertYearInBounds(nextYear);
    return formatIsoDate({
      year: nextYear,
      month: nextMonth,
      day: clampDayOfMonth(nextYear, nextMonth, schedule.billingDay),
    });
  }

  const billingMonth = schedule.billingMonth as number;
  const nextYear = current.year + 1;
  assertYearInBounds(nextYear);
  return formatIsoDate({
    year: nextYear,
    month: billingMonth,
    day: clampDayOfMonth(nextYear, billingMonth, schedule.billingDay),
  });
}

/**
 * Classifies a manual-pay bill status relative to `referenceDateIso`.
 */
export function classifyManualBillStatus(
  nextRunDateIso: string,
  referenceDateIso: string,
  upcomingWindowDays: number = UPCOMING_MANUAL_BILL_WINDOW_DAYS,
): { status: ManualBillStatus; daysUntilDue: number } {
  if (!Number.isInteger(upcomingWindowDays) || upcomingWindowDays < 0) {
    throw new RangeError(`upcomingWindowDays must be >= 0: ${upcomingWindowDays}`);
  }

  const daysUntilDue = diffIsoDays(referenceDateIso, nextRunDateIso);
  if (daysUntilDue < 0) {
    return { status: "OVERDUE", daysUntilDue };
  }
  if (daysUntilDue === 0) {
    return { status: "DUE_TODAY", daysUntilDue };
  }
  if (daysUntilDue <= upcomingWindowDays) {
    return { status: "UPCOMING", daysUntilDue };
  }
  return { status: "SCHEDULED", daysUntilDue };
}

/**
 * Determines whether a daily cron run on `todayIso` should send a Web Push reminder
 * (3 days before, 1 day before, and on due day), deduplicated by `lastRemindedDate`.
 */
export function shouldSendManualReminder(
  rule: ManualReminderRuleInput,
  todayIso: string,
): boolean {
  if (!rule.isActive || rule.actionType !== "MANUAL_PAY") {
    return false;
  }
  if (rule.lastRemindedDate !== null && rule.lastRemindedDate >= todayIso) {
    return false;
  }

  const daysUntilDue = diffIsoDays(todayIso, rule.nextRunDate);
  return MANUAL_REMINDER_LEAD_DAYS.some((lead) => lead === daysUntilDue);
}

/**
 * Builds the sorted list of active `MANUAL_PAY` bills due soon or overdue for Tab 1 & Tab 2 summaries.
 */
export function summarizeUpcomingManualBills(
  rules: readonly UpcomingManualBillRuleInput[],
  referenceDateIso: string,
  upcomingWindowDays: number = UPCOMING_MANUAL_BILL_WINDOW_DAYS,
): UpcomingManualBillItem[] {
  const items: UpcomingManualBillItem[] = [];

  for (const rule of rules) {
    if (!rule.isActive || rule.actionType !== "MANUAL_PAY") {
      continue;
    }

    const { status, daysUntilDue } = classifyManualBillStatus(
      rule.nextRunDate,
      referenceDateIso,
      upcomingWindowDays,
    );
    if (status === "SCHEDULED") {
      continue;
    }

    items.push({
      id: rule.id,
      title: rule.title,
      amountSatang: rule.amountSatang,
      walletId: rule.walletId,
      categoryId: rule.categoryId,
      nextRunDate: rule.nextRunDate,
      daysUntilDue,
      status,
    });
  }

  items.sort((a, b) => {
    if (a.daysUntilDue !== b.daysUntilDue) {
      return a.daysUntilDue - b.daysUntilDue;
    }
    if (a.amountSatang !== b.amountSatang) {
      return b.amountSatang - a.amountSatang;
    }
    const titleCompare = a.title.localeCompare(b.title);
    if (titleCompare !== 0) {
      return titleCompare;
    }
    return a.id.localeCompare(b.id);
  });

  return items;
}

/**
 * Prorates a yearly satang amount to its monthly equivalent using exact BigInt
 * half-up integer division (`(yearlySatang + 6) / 12`) with zero floating-point math.
 */
export function prorateYearlyToMonthlySatang(yearlySatang: number): number {
  assertNonNegativeSafeSatang(yearlySatang, "yearlySatang");
  return Number((BigInt(yearlySatang) + 6n) / 12n);
}

/**
 * Summarizes monthly equivalent recurring burn across active rules using pure
 * BigInt satang accumulation. Paused rules are excluded from monetary totals
 * and active counts while still validated for non-negative safe integer satang.
 */
export function summarizeRecurringMonthlyBurn(
  rules: readonly RecurringBurnRuleInput[],
): RecurringMonthlyBurnSummary {
  let manualTotal = 0n;
  let autoTotal = 0n;
  let activeCount = 0;
  let pausedCount = 0;
  let activeManualCount = 0;
  let activeAutoCount = 0;
  let activeYearlyCount = 0;

  for (const rule of rules) {
    assertNonNegativeSafeSatang(rule.amountSatang, "amountSatang");

    if (!rule.isActive) {
      pausedCount += 1;
      continue;
    }

    activeCount += 1;

    const monthlyEquivalent =
      rule.frequency === "YEARLY"
        ? BigInt(prorateYearlyToMonthlySatang(rule.amountSatang))
        : BigInt(rule.amountSatang);

    if (rule.frequency === "YEARLY") {
      activeYearlyCount += 1;
    }

    if (rule.actionType === "MANUAL_PAY") {
      activeManualCount += 1;
      manualTotal += monthlyEquivalent;
    } else {
      activeAutoCount += 1;
      autoTotal += monthlyEquivalent;
    }
  }

  const totalBig = manualTotal + autoTotal;
  const manualMonthlyEquivalentSatang = toSafeSatangNumber(
    manualTotal,
    "manualMonthlyEquivalentSatang",
  );
  const autoMonthlyEquivalentSatang = toSafeSatangNumber(
    autoTotal,
    "autoMonthlyEquivalentSatang",
  );
  const totalMonthlyEquivalentSatang = toSafeSatangNumber(
    totalBig,
    "totalMonthlyEquivalentSatang",
  );

  return {
    totalMonthlyEquivalentSatang,
    manualMonthlyEquivalentSatang,
    autoMonthlyEquivalentSatang,
    activeCount,
    pausedCount,
    activeManualCount,
    activeAutoCount,
    activeYearlyCount,
  };
}
