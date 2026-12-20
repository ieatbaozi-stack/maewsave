import type { TransactionType } from "@/db/finance-schema";

export const MAX_SAFE_SATANG = 100_000_000_000; // 1,000,000,000.00 THB

export interface ParseBahtOptions {
  allowNegative?: boolean;
  allowZero?: boolean;
}

export interface FormatSatangOptions {
  showSign?: boolean;
  symbol?: string;
}

export interface LedgerAmountItem {
  type: TransactionType;
  amountSatang: number;
}

export interface MonthlyLedgerTotals {
  incomeSatang: number;
  expenseSatang: number;
  transferSatang: number;
  netCashFlowSatang: number;
}

export interface CategoryAmountItem {
  type: TransactionType;
  amountSatang: number;
  categoryId: string | null;
}

export interface CategoryBreakdownEntry {
  categoryId: string | null;
  totalSatang: number;
  sharePercent: number;
}

export type SpendingComparisonDirection = "UP" | "DOWN" | "FLAT" | "NO_BASELINE";

export interface MonthlySpendingComparison {
  direction: SpendingComparisonDirection;
  currentExpenseSatang: number;
  previousExpenseSatang: number;
  deltaSatang: number;
  deltaPercent: number | null;
}

const MAX_SAFE_INTEGER_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertSafeSatang(value: number, label = "satang"): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer (minor units)`);
  }
}

function addGroupingCommas(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function parseBahtToSatang(
  input: string,
  options: ParseBahtOptions = {},
): number | null {
  const { allowNegative = false, allowZero = false } = options;
  const compact = input.trim().replace(/[\s,]/g, "");
  if (compact.length === 0) {
    return null;
  }

  // Strip at most one currency symbol either before or after an optional sign (rejects "฿฿65.50" & "฿-฿65.50")
  const hadLeadingSymbol = compact.startsWith("฿");
  let normalized = hadLeadingSymbol ? compact.slice(1) : compact;
  let isNegative = false;
  if (normalized.startsWith("-")) {
    isNegative = true;
    normalized = normalized.slice(1);
  } else if (normalized.startsWith("+")) {
    normalized = normalized.slice(1);
  }
  const unsigned =
    !hadLeadingSymbol && normalized.startsWith("฿")
      ? normalized.slice(1)
      : normalized;

  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(unsigned)) {
    return null;
  }

  const [wholeRaw = "", fracRaw = ""] = unsigned.split(".");
  const wholePart = wholeRaw.length > 0 ? Number.parseInt(wholeRaw, 10) : 0;
  const fracPart =
    fracRaw.length > 0 ? Number.parseInt(fracRaw.padEnd(2, "0"), 10) : 0;

  if (!Number.isSafeInteger(wholePart) || !Number.isSafeInteger(fracPart)) {
    return null;
  }

  if (wholePart > Math.floor(MAX_SAFE_SATANG / 100)) {
    return null;
  }

  const magnitude = wholePart * 100 + fracPart;
  if (!Number.isSafeInteger(magnitude) || magnitude > MAX_SAFE_SATANG) {
    return null;
  }

  if (magnitude === 0) {
    return allowZero ? 0 : null;
  }

  if (isNegative && !allowNegative) {
    return null;
  }

  return isNegative ? -magnitude : magnitude;
}

export function satangToInputString(satang: number): string {
  assertSafeSatang(satang);
  const sign = satang < 0 ? "-" : "";
  const abs = Math.abs(satang);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${sign}${whole}.${String(frac).padStart(2, "0")}`;
}

export function formatSatang(
  satang: number,
  options: FormatSatangOptions = {},
): string {
  assertSafeSatang(satang);
  const { showSign = false, symbol = "฿" } = options;

  const abs = Math.abs(satang);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const formattedAbs = `${symbol}${addGroupingCommas(String(whole))}.${String(frac).padStart(2, "0")}`;

  if (satang < 0) {
    return `-${formattedAbs}`;
  }
  if (satang > 0 && showSign) {
    return `+${formattedAbs}`;
  }
  return formattedAbs;
}

export function sumSatang(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    assertSafeSatang(value);
    total += value;
    assertSafeSatang(total, "sum");
  }
  return total;
}

export function calculateMonthlyLedgerTotals(
  items: readonly LedgerAmountItem[],
): MonthlyLedgerTotals {
  let incomeSatang = 0;
  let expenseSatang = 0;
  let transferSatang = 0;

  for (const item of items) {
    assertSafeSatang(item.amountSatang, "amountSatang");
    if (item.type === "INCOME") {
      incomeSatang += item.amountSatang;
    } else if (item.type === "EXPENSE") {
      expenseSatang += item.amountSatang;
    } else if (item.type === "REFUND") {
      expenseSatang -= item.amountSatang;
    } else {
      transferSatang += item.amountSatang;
    }
  }

  assertSafeSatang(incomeSatang, "incomeSatang");
  assertSafeSatang(expenseSatang, "expenseSatang");
  assertSafeSatang(transferSatang, "transferSatang");

  return {
    incomeSatang,
    expenseSatang,
    transferSatang,
    netCashFlowSatang: incomeSatang - expenseSatang,
  };
}

export function calculateCategoryBreakdown(
  items: readonly CategoryAmountItem[],
  targetType: "EXPENSE" | "INCOME",
): CategoryBreakdownEntry[] {
  const totalsByCategory = new Map<string | null, bigint>();

  for (const item of items) {
    let signedAmount: bigint | null = null;
    if (item.type === targetType) {
      assertSafeSatang(item.amountSatang, "amountSatang");
      signedAmount = BigInt(item.amountSatang);
    } else if (targetType === "EXPENSE" && item.type === "REFUND") {
      assertSafeSatang(item.amountSatang, "amountSatang");
      signedAmount = -BigInt(item.amountSatang);
    }
    if (signedAmount === null) {
      continue;
    }
    const prev = totalsByCategory.get(item.categoryId) ?? 0n;
    totalsByCategory.set(item.categoryId, prev + signedAmount);
  }

  const positiveEntries: Array<[string | null, bigint]> = [];
  let grandTotal = 0n;
  for (const [categoryId, totalBig] of totalsByCategory.entries()) {
    if (totalBig > 0n) {
      positiveEntries.push([categoryId, totalBig]);
      grandTotal += totalBig;
    }
  }

  if (grandTotal <= 0n) {
    return [];
  }

  const entries: CategoryBreakdownEntry[] = [];
  for (const [categoryId, totalBig] of positiveEntries) {
    const sharePercent = Number(
      (totalBig * 100n + grandTotal / 2n) / grandTotal,
    );
    const totalSatang = Number(totalBig);
    assertSafeSatang(totalSatang, "categoryTotalSatang");
    entries.push({ categoryId, totalSatang, sharePercent });
  }

  entries.sort((a, b) => b.totalSatang - a.totalSatang);
  return entries;
}

export function compareMonthlySpending(
  currentExpenseSatang: number,
  previousExpenseSatang: number,
): MonthlySpendingComparison {
  assertSafeSatang(currentExpenseSatang, "currentExpenseSatang");
  assertSafeSatang(previousExpenseSatang, "previousExpenseSatang");

  const currentBig = BigInt(currentExpenseSatang);
  const previousBig = BigInt(previousExpenseSatang);
  const deltaBig = currentBig - previousBig;
  const absDeltaBig = deltaBig < 0n ? -deltaBig : deltaBig;
  if (absDeltaBig > MAX_SAFE_INTEGER_BIGINT) {
    throw new RangeError("deltaSatang exceeds safe integer bounds");
  }
  const deltaSatang = Number(deltaBig);

  if (previousBig <= 0n) {
    return {
      direction: "NO_BASELINE",
      currentExpenseSatang,
      previousExpenseSatang,
      deltaSatang,
      deltaPercent: null,
    };
  }

  if (deltaBig === 0n) {
    return {
      direction: "FLAT",
      currentExpenseSatang,
      previousExpenseSatang,
      deltaSatang: 0,
      deltaPercent: 0,
    };
  }

  const percentBig = (absDeltaBig * 100n + previousBig / 2n) / previousBig;
  if (percentBig > MAX_SAFE_INTEGER_BIGINT) {
    throw new RangeError("deltaPercent exceeds safe integer bounds");
  }

  return {
    direction: deltaBig > 0n ? "UP" : "DOWN",
    currentExpenseSatang,
    previousExpenseSatang,
    deltaSatang,
    deltaPercent: Number(percentBig),
  };
}
