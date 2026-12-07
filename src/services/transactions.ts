import { and, desc, eq, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  categories,
  transactions,
  wallets,
  type CategoryType,
  type Transaction,
} from "@/db/finance-schema";
import {
  calculateCreditCardSummary,
  getBangkokTodayIso,
  getCreditCardBillingCycleWindow,
  getMonthRange,
  type CreditCardCycleSummary,
} from "@/domain/billing-cycle";
import type {
  LedgerOverview,
  SerializedTransaction,
} from "@/domain/ledger-types";
import { summarizeUpcomingManualBills } from "@/domain/recurring";
import type {
  LedgerQueryInput,
  TransactionPayloadInput,
} from "@/lib/validation/finance";
import { buildListCategoriesQuery, serializeCategory } from "./categories";
import {
  buildListActiveManualRecurringRulesQuery,
  serializeRecurringRule,
} from "./recurring";
import {
  buildListWalletsQuery,
  extractPgErrorCode,
  FinanceServiceError,
  serializeWallet,
} from "./wallets";

export type { LedgerOverview, SerializedTransaction };

function parseBigIntSumToSafeNumber(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) {
    return 0;
  }
  const big = typeof raw === "number" ? BigInt(Math.trunc(raw)) : BigInt(raw);
  const num = Number(big);
  if (!Number.isSafeInteger(num)) {
    throw new RangeError("Aggregated satang total exceeds safe integer bounds");
  }
  return num;
}

export function serializeTransaction(row: Transaction): SerializedTransaction {
  return {
    id: row.id,
    type: row.type,
    amountSatang: row.amountSatang,
    walletId: row.walletId,
    toWalletId: row.toWalletId,
    categoryId: row.categoryId,
    merchant: row.merchant,
    note: row.note,
    transactionDate: row.transactionDate,
    source: row.source,
    isReconciled: row.isReconciled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

type WalletOwnershipRow = { id: string; isActive: boolean };
type CategoryOwnershipRow = { id: string; type: "INCOME" | "EXPENSE" };

// Non-awaited query builders so ownership reads compose into a single Neon HTTP db.batch([...])
function buildWalletOwnershipQuery(db: Database, userId: string, walletId: string) {
  return db
    .select({ id: wallets.id, isActive: wallets.isActive })
    .from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)))
    .limit(1);
}

function buildCategoryOwnershipQuery(db: Database, userId: string, categoryId: string) {
  return db
    .select({ id: categories.id, type: categories.type })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);
}

function buildExistingTransactionOwnershipQuery(
  db: Database,
  userId: string,
  transactionId: string,
) {
  return db
    .select({
      id: transactions.id,
      walletId: transactions.walletId,
      toWalletId: transactions.toWalletId,
    })
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId)))
    .limit(1);
}

function assertOwnedWalletRow(
  found: WalletOwnershipRow | undefined,
  allowInactiveId?: string | null,
): void {
  if (!found) {
    throw new FinanceServiceError("NOT_FOUND", "Wallet not found", 404);
  }
  if (!found.isActive && found.id !== allowInactiveId) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Cannot use an archived wallet",
      400,
    );
  }
}

function assertOwnedCategoryRowForType(
  found: CategoryOwnershipRow | undefined,
  expectedType: "INCOME" | "EXPENSE" | "REFUND",
): void {
  if (!found) {
    throw new FinanceServiceError("NOT_FOUND", "Category not found", 404);
  }
  const requiredCategoryType: CategoryType =
    expectedType === "REFUND" ? "EXPENSE" : expectedType;
  if (found.type !== requiredCategoryType) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Category type does not match transaction type",
      400,
    );
  }
}

function parseValidatedTransactionRefs(input: TransactionWriteInput): {
  toWalletId: string | null;
  categoryId: string | null;
} {
  if (input.type === "TRANSFER") {
    if (!input.toWalletId || input.toWalletId === input.walletId) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Transfer requires a distinct destination wallet",
        400,
      );
    }
    return { toWalletId: input.toWalletId, categoryId: null };
  }
  return { toWalletId: null, categoryId: input.categoryId ?? null };
}

async function validateTransactionWriteOwnership(
  db: Database,
  userId: string,
  input: TransactionWriteInput,
  options?: { transactionId?: string },
): Promise<{ toWalletId: string | null; categoryId: string | null }> {
  const { toWalletId, categoryId } = parseValidatedTransactionRefs(input);

  let existing:
    | { id: string; walletId: string; toWalletId: string | null }
    | undefined;
  let walletRow: WalletOwnershipRow | undefined;
  let toWalletRow: WalletOwnershipRow | undefined;
  let categoryRow: CategoryOwnershipRow | undefined;

  if (options?.transactionId !== undefined) {
    const existingQuery = buildExistingTransactionOwnershipQuery(
      db,
      userId,
      options.transactionId,
    );
    const walletQuery = buildWalletOwnershipQuery(db, userId, input.walletId);
    if (input.type === "TRANSFER" && toWalletId) {
      const [existingRows, walletRows, toWalletRows] = await db.batch([
        existingQuery,
        walletQuery,
        buildWalletOwnershipQuery(db, userId, toWalletId),
      ]);
      existing = existingRows[0];
      walletRow = walletRows[0];
      toWalletRow = toWalletRows[0];
    } else if (input.type !== "TRANSFER" && categoryId) {
      const [existingRows, walletRows, categoryRows] = await db.batch([
        existingQuery,
        walletQuery,
        buildCategoryOwnershipQuery(db, userId, categoryId),
      ]);
      existing = existingRows[0];
      walletRow = walletRows[0];
      categoryRow = categoryRows[0];
    } else {
      const [existingRows, walletRows] = await db.batch([existingQuery, walletQuery]);
      existing = existingRows[0];
      walletRow = walletRows[0];
    }

    if (!existing) {
      throw new FinanceServiceError("NOT_FOUND", "Transaction not found", 404);
    }
  } else {
    const walletQuery = buildWalletOwnershipQuery(db, userId, input.walletId);
    if (input.type === "TRANSFER" && toWalletId) {
      const [walletRows, toWalletRows] = await db.batch([
        walletQuery,
        buildWalletOwnershipQuery(db, userId, toWalletId),
      ]);
      walletRow = walletRows[0];
      toWalletRow = toWalletRows[0];
    } else if (input.type !== "TRANSFER" && categoryId) {
      const [walletRows, categoryRows] = await db.batch([
        walletQuery,
        buildCategoryOwnershipQuery(db, userId, categoryId),
      ]);
      walletRow = walletRows[0];
      categoryRow = categoryRows[0];
    } else {
      const [walletRows] = await db.batch([walletQuery]);
      walletRow = walletRows[0];
    }
  }

  assertOwnedWalletRow(walletRow, existing?.walletId);
  if (input.type === "TRANSFER") {
    assertOwnedWalletRow(toWalletRow, existing?.toWalletId);
  } else if (categoryId) {
    assertOwnedCategoryRowForType(categoryRow, input.type);
  }

  return { toWalletId, categoryId };
}

// Non-awaited query builder so callers can compose it into a Neon HTTP db.batch([...])
export function buildListTransactionsQuery(
  db: Database,
  userId: string,
  query: Partial<LedgerQueryInput> = {},
) {
  const conditions = [eq(transactions.userId, userId)];

  if (query.month) {
    const range = getMonthRange(query.month);
    if (!range) {
      throw new FinanceServiceError("VALIDATION_ERROR", "Invalid month format", 400);
    }
    conditions.push(gte(transactions.transactionDate, range.startDate));
    conditions.push(lte(transactions.transactionDate, range.endDate));
  }

  if (query.type) {
    conditions.push(eq(transactions.type, query.type));
  }

  if (query.walletId) {
    const walletFilter = or(
      eq(transactions.walletId, query.walletId),
      eq(transactions.toWalletId, query.walletId),
    );
    if (walletFilter) {
      conditions.push(walletFilter);
    }
  }

  const limit = query.limit ?? 100;
  return db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt))
    .limit(limit);
}

export async function listTransactions(
  db: Database,
  userId: string,
  query: Partial<LedgerQueryInput> = {},
): Promise<SerializedTransaction[]> {
  const rows = await buildListTransactionsQuery(db, userId, query);
  return rows.map(serializeTransaction);
}

export async function getLedgerOverview(
  db: Database,
  userId: string,
  options: { month?: string; referenceDateIso?: string } = {},
): Promise<LedgerOverview> {
  const referenceDateIso = options.referenceDateIso ?? getBangkokTodayIso();
  const month = options.month ?? referenceDateIso.slice(0, 7);
  const monthRange = getMonthRange(month);
  if (!monthRange) {
    throw new FinanceServiceError("VALIDATION_ERROR", "Invalid month format", 400);
  }

  // SQL GROUP BY aggregates avoid loading unbounded historical transactions into serverless RAM.
  // One Neon HTTP db.batch([...]) = one HTTPS round-trip (non-interactive, read-consistent snapshot).
  const [
    walletRows,
    categoryRows,
    monthTransactionRows,
    monthAggRows,
    walletDirectAggRows,
    walletIncomingTransferAggRows,
    manualRecurringRows,
  ] = await db.batch([
    buildListWalletsQuery(db, userId, { includeInactive: true }),
    buildListCategoriesQuery(db, userId),
    buildListTransactionsQuery(db, userId, { month, limit: 500 }),
    db
      .select({
        type: transactions.type,
        total: sql<string>`COALESCE(SUM(${transactions.amountSatang}), 0)::text`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.transactionDate, monthRange.startDate),
          lte(transactions.transactionDate, monthRange.endDate),
        ),
      )
      .groupBy(transactions.type),
    db
      .select({
        walletId: transactions.walletId,
        type: transactions.type,
        total: sql<string>`COALESCE(SUM(${transactions.amountSatang}), 0)::text`,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .groupBy(transactions.walletId, transactions.type),
    db
      .select({
        toWalletId: transactions.toWalletId,
        total: sql<string>`COALESCE(SUM(${transactions.amountSatang}), 0)::text`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, "TRANSFER"),
          isNotNull(transactions.toWalletId),
        ),
      )
      .groupBy(transactions.toWalletId),
    buildListActiveManualRecurringRulesQuery(db, userId),
  ]);

  const userWallets = walletRows.map(serializeWallet);
  const userCategories = categoryRows.map(serializeCategory);
  const monthTransactions = monthTransactionRows.map(serializeTransaction);
  const upcomingManualBills = summarizeUpcomingManualBills(
    manualRecurringRows.map(serializeRecurringRule),
    referenceDateIso,
  );

  let incomeSatang = 0;
  let expenseSatang = 0;
  let transferSatang = 0;
  for (const row of monthAggRows) {
    const amount = parseBigIntSumToSafeNumber(row.total);
    if (row.type === "INCOME") {
      incomeSatang += amount;
    } else if (row.type === "EXPENSE") {
      expenseSatang += amount;
    } else if (row.type === "REFUND") {
      expenseSatang -= amount;
    } else if (row.type === "TRANSFER") {
      transferSatang += amount;
    }
  }
  if (
    !Number.isSafeInteger(incomeSatang) ||
    !Number.isSafeInteger(expenseSatang) ||
    !Number.isSafeInteger(transferSatang)
  ) {
    throw new RangeError("Monthly satang total exceeds safe integer bounds");
  }

  const walletBalancesBig = new Map<string, bigint>();
  const walletTypeMap = new Map<string, string>();
  for (const wallet of userWallets) {
    walletBalancesBig.set(wallet.id, BigInt(wallet.initialBalanceSatang));
    walletTypeMap.set(wallet.id, wallet.type);
  }

  for (const row of walletDirectAggRows) {
    const walletType = walletTypeMap.get(row.walletId);
    if (!walletType) {
      continue;
    }
    const totalBig = BigInt(row.total);
    const current = walletBalancesBig.get(row.walletId) ?? 0n;
    if (walletType === "CREDIT_CARD") {
      if (row.type === "EXPENSE" || row.type === "TRANSFER") {
        walletBalancesBig.set(row.walletId, current + totalBig);
      } else if (row.type === "INCOME" || row.type === "REFUND") {
        walletBalancesBig.set(row.walletId, current - totalBig);
      }
    } else {
      if (row.type === "INCOME" || row.type === "REFUND") {
        walletBalancesBig.set(row.walletId, current + totalBig);
      } else if (row.type === "EXPENSE" || row.type === "TRANSFER") {
        walletBalancesBig.set(row.walletId, current - totalBig);
      }
    }
  }

  for (const row of walletIncomingTransferAggRows) {
    if (!row.toWalletId) {
      continue;
    }
    const walletType = walletTypeMap.get(row.toWalletId);
    if (!walletType) {
      continue;
    }
    const totalBig = BigInt(row.total);
    const current = walletBalancesBig.get(row.toWalletId) ?? 0n;
    if (walletType === "CREDIT_CARD") {
      walletBalancesBig.set(row.toWalletId, current - totalBig);
    } else {
      walletBalancesBig.set(row.toWalletId, current + totalBig);
    }
  }

  const walletBalances: Record<string, number> = {};
  for (const [walletId, balBig] of walletBalancesBig.entries()) {
    const num = Number(balBig);
    if (!Number.isSafeInteger(num)) {
      throw new RangeError("Wallet balance exceeds safe integer bounds");
    }
    walletBalances[walletId] = num;
  }

  // Query bounded billing-cycle window only for active credit cards (max ~62 days).
  // Kept as a conditional 2nd round-trip: the window is derived in TS (domain billing-cycle math)
  // from each card's statement/due day, which is only known after the batched wallet read.
  const activeCreditCards = userWallets.filter(
    (wallet): wallet is typeof wallet & { type: "CREDIT_CARD" } =>
      wallet.type === "CREDIT_CARD" && wallet.isActive,
  );

  const creditCardSummaries: CreditCardCycleSummary[] = [];
  if (activeCreditCards.length > 0) {
    const cardWindows = activeCreditCards.map((card) => ({
      card,
      window: getCreditCardBillingCycleWindow(
        card.statementDay,
        card.dueDay,
        referenceDateIso,
      ),
    }));

    let minStart = cardWindows[0]?.window.startDate ?? referenceDateIso;
    let maxEnd = cardWindows[0]?.window.endDate ?? referenceDateIso;
    for (const item of cardWindows) {
      if (item.window.startDate < minStart) {
        minStart = item.window.startDate;
      }
      if (item.window.endDate > maxEnd) {
        maxEnd = item.window.endDate;
      }
    }

    const cardIds = activeCreditCards.map((c) => c.id);
    const cardFilter = or(
      inArray(transactions.walletId, cardIds),
      inArray(transactions.toWalletId, cardIds),
    );

    const cycleTxRows = await db
      .select({
        type: transactions.type,
        amountSatang: transactions.amountSatang,
        walletId: transactions.walletId,
        toWalletId: transactions.toWalletId,
        transactionDate: transactions.transactionDate,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          gte(transactions.transactionDate, minStart),
          lte(transactions.transactionDate, maxEnd),
          ...(cardFilter ? [cardFilter] : []),
        ),
      );

    for (const { card } of cardWindows) {
      creditCardSummaries.push(
        calculateCreditCardSummary(
          {
            id: card.id,
            alias: card.alias,
            type: "CREDIT_CARD",
            statementDay: card.statementDay,
            dueDay: card.dueDay,
            initialBalanceSatang: card.initialBalanceSatang,
          },
          cycleTxRows,
          referenceDateIso,
          walletBalances[card.id] ?? card.initialBalanceSatang,
        ),
      );
    }
  }

  return {
    month,
    referenceDateIso,
    wallets: userWallets,
    categories: userCategories,
    transactions: monthTransactions,
    monthlyTotals: {
      incomeSatang,
      expenseSatang,
      transferSatang,
      netCashFlowSatang: incomeSatang - expenseSatang,
    },
    walletBalances,
    creditCardSummaries,
    upcomingManualBills,
  };
}

export type TransactionWriteInput = Omit<TransactionPayloadInput, "source"> & {
  source?: TransactionPayloadInput["source"];
};

export async function createTransaction(
  db: Database,
  userId: string,
  input: TransactionWriteInput,
): Promise<SerializedTransaction> {
  const { toWalletId, categoryId } = await validateTransactionWriteOwnership(
    db,
    userId,
    input,
  );

  try {
    const rows = await db
      .insert(transactions)
      .values({
        userId,
        type: input.type,
        amountSatang: input.amountSatang,
        walletId: input.walletId,
        toWalletId,
        categoryId,
        merchant: input.merchant,
        note: input.note ?? null,
        transactionDate: input.transactionDate,
        source: input.source ?? "MANUAL",
        isReconciled: false,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new Error("Failed to insert transaction");
    }
    return serializeTransaction(created);
  } catch (err) {
    if (extractPgErrorCode(err) === "23503") {
      throw new FinanceServiceError(
        "NOT_FOUND",
        "Referenced wallet or category not found",
        404,
      );
    }
    throw err;
  }
}

export async function updateTransaction(
  db: Database,
  userId: string,
  transactionId: string,
  input: TransactionWriteInput,
): Promise<SerializedTransaction> {
  const { toWalletId, categoryId } = await validateTransactionWriteOwnership(
    db,
    userId,
    input,
    { transactionId },
  );

  try {
    const updatedRows = await db
      .update(transactions)
      .set({
        type: input.type,
        amountSatang: input.amountSatang,
        walletId: input.walletId,
        toWalletId,
        categoryId,
        merchant: input.merchant,
        note: input.note ?? null,
        transactionDate: input.transactionDate,
        updatedAt: new Date(),
      })
      .where(
        and(eq(transactions.id, transactionId), eq(transactions.userId, userId)),
      )
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new FinanceServiceError("NOT_FOUND", "Transaction not found", 404);
    }
    return serializeTransaction(updated);
  } catch (err) {
    if (extractPgErrorCode(err) === "23503") {
      throw new FinanceServiceError(
        "NOT_FOUND",
        "Referenced wallet or category not found",
        404,
      );
    }
    throw err;
  }
}

export async function deleteTransaction(
  db: Database,
  userId: string,
  transactionId: string,
): Promise<{ id: string }> {
  const deletedRows = await db
    .delete(transactions)
    .where(
      and(eq(transactions.id, transactionId), eq(transactions.userId, userId)),
    )
    .returning({ id: transactions.id });

  const deleted = deletedRows[0];
  if (!deleted) {
    throw new FinanceServiceError("NOT_FOUND", "Transaction not found", 404);
  }
  return deleted;
}
