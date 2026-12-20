import type { WalletType } from "@/db/finance-schema";
import { getMonthRange, shiftYearMonth } from "./billing-cycle";
import type { LedgerOverview, SerializedTransaction } from "./ledger-types";
import type { MonthlyLedgerTotals } from "./money";

function walletBalanceDeltaForTransaction(
  walletId: string,
  walletType: WalletType,
  tx: SerializedTransaction,
  sign: 1 | -1,
): number {
  let baseDelta = 0;

  if (walletType === "CREDIT_CARD") {
    if (tx.type === "EXPENSE" && tx.walletId === walletId) {
      baseDelta += tx.amountSatang;
    } else if (
      (tx.type === "INCOME" || tx.type === "REFUND") &&
      tx.walletId === walletId
    ) {
      baseDelta -= tx.amountSatang;
    } else if (tx.type === "TRANSFER") {
      if (tx.walletId === walletId) {
        baseDelta += tx.amountSatang;
      }
      if (tx.toWalletId === walletId) {
        baseDelta -= tx.amountSatang;
      }
    }
  } else {
    if (
      (tx.type === "INCOME" || tx.type === "REFUND") &&
      tx.walletId === walletId
    ) {
      baseDelta += tx.amountSatang;
    } else if (tx.type === "EXPENSE" && tx.walletId === walletId) {
      baseDelta -= tx.amountSatang;
    } else if (tx.type === "TRANSFER") {
      if (tx.walletId === walletId) {
        baseDelta -= tx.amountSatang;
      }
      if (tx.toWalletId === walletId) {
        baseDelta += tx.amountSatang;
      }
    }
  }

  return baseDelta * sign;
}

function isTxInRange(tx: SerializedTransaction, startDate: string, endDate: string): boolean {
  return tx.transactionDate >= startDate && tx.transactionDate <= endDate;
}

function applyMonthlyTotalsMutation(
  totals: MonthlyLedgerTotals,
  range: { startDate: string; endDate: string } | null,
  removed: SerializedTransaction | null,
  added: SerializedTransaction | null,
): MonthlyLedgerTotals {
  let { incomeSatang, expenseSatang, transferSatang } = totals;
  const applyDelta = (tx: SerializedTransaction, sign: 1 | -1) => {
    if (tx.type === "INCOME") {
      incomeSatang += tx.amountSatang * sign;
    } else if (tx.type === "EXPENSE") {
      expenseSatang += tx.amountSatang * sign;
    } else if (tx.type === "REFUND") {
      expenseSatang -= tx.amountSatang * sign;
    } else {
      transferSatang += tx.amountSatang * sign;
    }
  };
  if (removed && range && isTxInRange(removed, range.startDate, range.endDate)) {
    applyDelta(removed, -1);
  }
  if (added && range && isTxInRange(added, range.startDate, range.endDate)) {
    applyDelta(added, 1);
  }

  return {
    incomeSatang,
    expenseSatang,
    transferSatang,
    netCashFlowSatang: incomeSatang - expenseSatang,
  };
}

function sortTransactionsDesc(
  items: readonly SerializedTransaction[],
): SerializedTransaction[] {
  return [...items].sort((a, b) => {
    if (a.transactionDate !== b.transactionDate) {
      return b.transactionDate.localeCompare(a.transactionDate);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function applyTransactionMutationToOverview(
  overview: LedgerOverview,
  removed: SerializedTransaction | null,
  added: SerializedTransaction | null,
): LedgerOverview {
  const monthRange = getMonthRange(overview.month);
  let nextTransactions = overview.transactions;

  if (removed) {
    nextTransactions = nextTransactions.filter((item) => item.id !== removed.id);
  }
  if (
    added &&
    monthRange &&
    isTxInRange(added, monthRange.startDate, monthRange.endDate)
  ) {
    nextTransactions = sortTransactionsDesc([
      added,
      ...nextTransactions.filter((item) => item.id !== added.id),
    ]);
  }

  // Incremental monthlyTotals & previousMonthlyTotals updates (keeps exact totals even if month list was capped)
  const nextMonthlyTotals = applyMonthlyTotalsMutation(
    overview.monthlyTotals,
    monthRange,
    removed,
    added,
  );
  let nextPreviousMonthlyTotals = overview.previousMonthlyTotals;
  if (overview.previousMonthlyTotals) {
    const previousMonth = shiftYearMonth(overview.month, -1);
    const previousMonthRange = previousMonth ? getMonthRange(previousMonth) : null;
    nextPreviousMonthlyTotals = applyMonthlyTotalsMutation(
      overview.previousMonthlyTotals,
      previousMonthRange,
      removed,
      added,
    );
  }

  const nextWalletBalances: Record<string, number> = { ...overview.walletBalances };
  for (const wallet of overview.wallets) {
    let balance = nextWalletBalances[wallet.id] ?? wallet.initialBalanceSatang;
    if (removed) {
      balance += walletBalanceDeltaForTransaction(wallet.id, wallet.type, removed, -1);
    }
    if (added) {
      balance += walletBalanceDeltaForTransaction(wallet.id, wallet.type, added, 1);
    }
    nextWalletBalances[wallet.id] = balance;
  }

  const nextCreditCardSummaries = overview.creditCardSummaries.map((card) => {
    let currentCycleSpendSatang = card.currentCycleSpendSatang;
    let currentCyclePaymentSatang = card.currentCyclePaymentSatang;

    const applyCycleDelta = (tx: SerializedTransaction, sign: 1 | -1) => {
      if (!isTxInRange(tx, card.cycle.startDate, card.cycle.endDate)) {
        return;
      }
      if (tx.type === "EXPENSE" && tx.walletId === card.walletId) {
        currentCycleSpendSatang += tx.amountSatang * sign;
      } else if (
        (tx.type === "INCOME" || tx.type === "REFUND") &&
        tx.walletId === card.walletId
      ) {
        currentCycleSpendSatang -= tx.amountSatang * sign;
      } else if (tx.type === "TRANSFER" && tx.toWalletId === card.walletId) {
        currentCyclePaymentSatang += tx.amountSatang * sign;
      }
    };

    if (removed) {
      applyCycleDelta(removed, -1);
    }
    if (added) {
      applyCycleDelta(added, 1);
    }

    return {
      ...card,
      currentCycleSpendSatang,
      currentCyclePaymentSatang,
      outstandingBalanceSatang:
        nextWalletBalances[card.walletId] ?? card.outstandingBalanceSatang,
    };
  });

  return {
    ...overview,
    transactions: nextTransactions,
    monthlyTotals: nextMonthlyTotals,
    ...(overview.previousMonthlyTotals !== undefined
      ? { previousMonthlyTotals: nextPreviousMonthlyTotals }
      : {}),
    walletBalances: nextWalletBalances,
    creditCardSummaries: nextCreditCardSummaries,
  };
}
