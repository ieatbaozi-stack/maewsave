import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import type {
  LedgerOverview,
  SerializedCategory,
  SerializedTransaction,
  SerializedWallet,
} from "@/domain/ledger-types";
import { groupTransactionsByDate, LedgerView } from "../ledger-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const WALLET_BANK: SerializedWallet = {
  id: "11111111-1111-4111-8111-111111111111",
  alias: "Bank A",
  type: "BANK_CASH",
  statementDay: null,
  dueDay: null,
  initialBalanceSatang: 100_000,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_FOOD: SerializedCategory = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Food & Drink",
  type: "EXPENSE",
  icon: "utensils",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_SALARY: SerializedCategory = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Salary",
  type: "INCOME",
  icon: "briefcase",
  createdAt: "2026-12-01T00:00:00.000Z",
};

function makeTx(
  overrides: Partial<SerializedTransaction> & Pick<SerializedTransaction, "id" | "type" | "amountSatang" | "transactionDate" | "merchant">,
): SerializedTransaction {
  return {
    walletId: WALLET_BANK.id,
    toWalletId: null,
    categoryId: null,
    note: null,
    source: "MANUAL",
    isReconciled: false,
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
    ...overrides,
  };
}

describe("LedgerView REFUND rendering & daily netting", () => {
  it("subtracts REFUND from dailyExpenseSatang in groupTransactionsByDate", () => {
    const txs: SerializedTransaction[] = [
      makeTx({
        id: "tx-1",
        type: "EXPENSE",
        amountSatang: 10_000,
        transactionDate: "2026-12-06",
        merchant: "Dinner",
        categoryId: CAT_FOOD.id,
      }),
      makeTx({
        id: "tx-2",
        type: "REFUND",
        amountSatang: 3_000,
        transactionDate: "2026-12-06",
        merchant: "Friend Split",
        categoryId: CAT_FOOD.id,
      }),
      makeTx({
        id: "tx-3",
        type: "INCOME",
        amountSatang: 500_000,
        transactionDate: "2026-12-06",
        merchant: "Payroll",
        categoryId: CAT_SALARY.id,
      }),
      makeTx({
        id: "tx-4",
        type: "REFUND",
        amountSatang: 2_500,
        transactionDate: "2026-12-05",
        merchant: "Merchant Refund",
        categoryId: CAT_FOOD.id,
      }),
    ];

    const groups = groupTransactionsByDate(txs);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.date).toBe("2026-12-06");
    expect(groups[0]?.dailyExpenseSatang).toBe(7_000);
    expect(groups[1]?.date).toBe("2026-12-05");
    expect(groups[1]?.dailyExpenseSatang).toBe(-2_500);
  });

  it("renders REFUND filter pill, +฿ amount, refundBadge, and netted daily subtotal", () => {
    const overview: LedgerOverview = {
      month: "2026-12",
      referenceDateIso: "2026-12-06",
      wallets: [WALLET_BANK],
      categories: [CAT_FOOD, CAT_SALARY],
      transactions: [
        makeTx({
          id: "tx-exp",
          type: "EXPENSE",
          amountSatang: 10_000,
          transactionDate: "2026-12-06",
          merchant: "Dinner",
          categoryId: CAT_FOOD.id,
        }),
        makeTx({
          id: "tx-ref",
          type: "REFUND",
          amountSatang: 3_000,
          transactionDate: "2026-12-06",
          merchant: "Friend Split",
          categoryId: CAT_FOOD.id,
        }),
        makeTx({
          id: "tx-inc",
          type: "INCOME",
          amountSatang: 50_000,
          transactionDate: "2026-12-06",
          merchant: "Bonus",
          categoryId: CAT_SALARY.id,
        }),
        makeTx({
          id: "tx-ref-only",
          type: "REFUND",
          amountSatang: 2_500,
          transactionDate: "2026-12-05",
          merchant: "Merchant Refund",
          categoryId: CAT_FOOD.id,
        }),
      ],
      monthlyTotals: {
        incomeSatang: 50_000,
        expenseSatang: 4_500,
        transferSatang: 0,
        netCashFlowSatang: 45_500,
      },
      walletBalances: { [WALLET_BANK.id]: 145_500 },
      creditCardSummaries: [],
      upcomingManualBills: [],
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView initialOverview={overview} locale="en" />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain("flex flex-wrap gap-2");
    expect(enHtml).toContain("min-h-11 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-medium");
    expect(enHtml).toContain(enMessages.ledger.filterRefund);
    expect(enHtml).toContain(enMessages.ledger.refundBadge);
    expect(enHtml).toContain("+฿30.00");
    expect(enHtml).toContain("+฿500.00");
    expect(enHtml).toContain("-฿70.00");
    expect(enHtml).not.toContain("--฿");
    expect(enHtml).toContain("text-status-income");
    expect(enHtml).not.toContain("backdrop-blur");
    // INCOME row must not display the refundBadge (only the 2 REFUND rows should)
    expect(enHtml.split(enMessages.ledger.refundBadge)).toHaveLength(3);

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <LedgerView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.ledger.filterRefund);
    expect(thHtml).toContain(thMessages.ledger.refundBadge);
  });
});
