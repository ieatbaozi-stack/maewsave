import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
import {
  countRemainingUncategorized,
  filterLedgerTransactions,
  findNextUncategorizedTransaction,
  groupTransactionsByDate,
  isTransactionUncategorized,
  LedgerView,
  matchesLedgerSearch,
  triggerCsvDownload,
} from "../ledger-view";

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

const WALLET_CARD: SerializedWallet = {
  id: "22222222-2222-4222-8222-222222222222",
  alias: "Card B",
  type: "CREDIT_CARD",
  statementDay: 15,
  dueDay: 5,
  initialBalanceSatang: 0,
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
    // All rows in this fixture are categorized, so banner and badge must NOT render
    expect(enHtml).not.toContain(enMessages.ledger.needsCategoryBadge);
    expect(enHtml).not.toContain(enMessages.ledger.uncategorizedBannerReview);
    expect(enHtml).toContain("lucide-chevron-down");
    expect(enHtml).toContain("appearance-none");
  });
});

describe("LedgerView uncategorized highlighting & 1-tap triage", () => {
  it("flags EXPENSE/INCOME/REFUND without valid categoryId and NEVER flags TRANSFER", () => {
    const categoryMap = new Map<string, SerializedCategory>([
      [CAT_FOOD.id, CAT_FOOD],
      [CAT_SALARY.id, CAT_SALARY],
    ]);

    expect(
      isTransactionUncategorized(
        { type: "EXPENSE", categoryId: null },
        categoryMap,
      ),
    ).toBe(true);
    expect(
      isTransactionUncategorized(
        { type: "INCOME", categoryId: null },
        categoryMap,
      ),
    ).toBe(true);
    expect(
      isTransactionUncategorized(
        { type: "REFUND", categoryId: null },
        categoryMap,
      ),
    ).toBe(true);
    expect(
      isTransactionUncategorized(
        { type: "EXPENSE", categoryId: "missing-cat-id" },
        categoryMap,
      ),
    ).toBe(true);
    expect(
      isTransactionUncategorized(
        { type: "EXPENSE", categoryId: CAT_FOOD.id },
        categoryMap,
      ),
    ).toBe(false);
    expect(
      isTransactionUncategorized(
        { type: "INCOME", categoryId: CAT_SALARY.id },
        categoryMap,
      ),
    ).toBe(false);
    expect(
      isTransactionUncategorized(
        { type: "TRANSFER", categoryId: null },
        categoryMap,
      ),
    ).toBe(false);
    expect(
      isTransactionUncategorized({ type: "TRANSFER", categoryId: null }),
    ).toBe(false);
    expect(
      isTransactionUncategorized({ type: "EXPENSE", categoryId: CAT_FOOD.id }),
    ).toBe(false);
  });

  it("renders uncategorized attention banner, filter pill, and warning row accent without flagging TRANSFER", () => {
    const overview: LedgerOverview = {
      month: "2026-12",
      referenceDateIso: "2026-12-06",
      wallets: [WALLET_BANK],
      categories: [CAT_FOOD, CAT_SALARY],
      transactions: [
        makeTx({
          id: "tx-uncat-1",
          type: "EXPENSE",
          amountSatang: 6500,
          transactionDate: "2026-12-06",
          merchant: "AI Slip Coffee",
          categoryId: null,
        }),
        makeTx({
          id: "tx-uncat-2",
          type: "REFUND",
          amountSatang: 2000,
          transactionDate: "2026-12-06",
          merchant: "Friend Split",
          categoryId: null,
        }),
        makeTx({
          id: "tx-transfer",
          type: "TRANSFER",
          amountSatang: 50_000,
          transactionDate: "2026-12-06",
          merchant: "Card Bill Payment",
          categoryId: null,
        }),
        makeTx({
          id: "tx-cat-1",
          type: "EXPENSE",
          amountSatang: 12_000,
          transactionDate: "2026-12-05",
          merchant: "Lunch",
          categoryId: CAT_FOOD.id,
        }),
      ],
      monthlyTotals: {
        incomeSatang: 0,
        expenseSatang: 16_500,
        transferSatang: 50_000,
        netCashFlowSatang: -16_500,
      },
      walletBalances: { [WALLET_BANK.id]: 83_500 },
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

    expect(enHtml).toContain("2 uncategorized transaction(s)");
    expect(enHtml).toContain(enMessages.ledger.uncategorizedBannerReview);
    expect(enHtml).toContain("Uncategorized (2)");
    // Only the 2 uncategorized non-TRANSFER rows should render warning accent and needsCategoryBadge
    expect(
      enHtml.split("border-l-4 border-l-status-warning bg-status-warning-surface"),
    ).toHaveLength(3);
    expect(
      enHtml.split(`<span>${enMessages.ledger.needsCategoryBadge}</span>`),
    ).toHaveLength(3);
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <LedgerView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain("มี 2 รายการที่ยังไม่ระบุหมวดหมู่");
    expect(thHtml).toContain(thMessages.ledger.uncategorizedBannerReview);
    expect(thHtml).toContain("ยังไม่ระบุหมวดหมู่ (2)");
    expect(
      thHtml.split("border-l-4 border-l-status-warning bg-status-warning-surface"),
    ).toHaveLength(3);
    expect(
      thHtml.split(`<span>${thMessages.ledger.needsCategoryBadge}</span>`),
    ).toHaveLength(3);
  });
});

describe("P4_7 Ledger search, unified category filter & triage queue helpers", () => {
  const catThai: SerializedCategory = {
    id: "55555555-5555-4555-8555-555555555555",
    name: "อาหารและเครื่องดื่ม",
    type: "EXPENSE",
    icon: "coffee",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
  const categoryMap = new Map<string, SerializedCategory>([
    [CAT_FOOD.id, CAT_FOOD],
    [CAT_SALARY.id, CAT_SALARY],
    [catThai.id, catThai],
  ]);
  const walletMap = new Map<string, SerializedWallet>([
    [WALLET_BANK.id, WALLET_BANK],
    [WALLET_CARD.id, WALLET_CARD],
  ]);

  it("matchesLedgerSearch performs case-insensitive EN/TH substring checks across merchant, note, category, wallet, and toWallet", () => {
    const coffeeTx = makeTx({
      id: "tx-coffee",
      type: "EXPENSE",
      amountSatang: 6500,
      transactionDate: "2026-12-06",
      merchant: "Morning Latte",
      note: "กาแฟเย็น หวานน้อย",
      walletId: WALLET_BANK.id,
      categoryId: catThai.id,
    });
    const transferTx = makeTx({
      id: "tx-trf",
      type: "TRANSFER",
      amountSatang: 50_000,
      transactionDate: "2026-12-06",
      merchant: "Monthly Card Payment",
      note: null,
      walletId: WALLET_BANK.id,
      toWalletId: WALLET_CARD.id,
      categoryId: null,
    });

    expect(matchesLedgerSearch(coffeeTx, "", categoryMap, walletMap)).toBe(true);
    expect(matchesLedgerSearch(coffeeTx, "   ", categoryMap, walletMap)).toBe(true);
    expect(matchesLedgerSearch(coffeeTx, "  LATTE ", categoryMap, walletMap)).toBe(
      true,
    );
    expect(matchesLedgerSearch(coffeeTx, "หวานน้อย", categoryMap, walletMap)).toBe(
      true,
    );
    expect(matchesLedgerSearch(coffeeTx, "อาหาร", categoryMap, walletMap)).toBe(
      true,
    );
    expect(matchesLedgerSearch(coffeeTx, "bank a", categoryMap, walletMap)).toBe(
      true,
    );
    expect(matchesLedgerSearch(coffeeTx, "card b", categoryMap, walletMap)).toBe(
      false,
    );
    expect(matchesLedgerSearch(transferTx, "card b", categoryMap, walletMap)).toBe(
      true,
    );
    expect(matchesLedgerSearch(transferTx, "nonexistent", categoryMap, walletMap)).toBe(
      false,
    );
  });

  it("filterLedgerTransactions combines type, wallet (source or destination), unified categoryFilter, and searchQuery", () => {
    const txs: SerializedTransaction[] = [
      makeTx({
        id: "tx-1",
        type: "EXPENSE",
        amountSatang: 6500,
        transactionDate: "2026-12-06",
        merchant: "AI Slip Coffee",
        note: "oat milk",
        walletId: WALLET_BANK.id,
        categoryId: null,
      }),
      makeTx({
        id: "tx-2",
        type: "EXPENSE",
        amountSatang: 12_000,
        transactionDate: "2026-12-06",
        merchant: "Lunch Bowl",
        walletId: WALLET_CARD.id,
        categoryId: CAT_FOOD.id,
      }),
      makeTx({
        id: "tx-3",
        type: "INCOME",
        amountSatang: 500_000,
        transactionDate: "2026-12-05",
        merchant: "Payroll",
        walletId: WALLET_BANK.id,
        categoryId: CAT_SALARY.id,
      }),
      makeTx({
        id: "tx-4",
        type: "TRANSFER",
        amountSatang: 50_000,
        transactionDate: "2026-12-05",
        merchant: "Pay Card B",
        walletId: WALLET_BANK.id,
        toWalletId: WALLET_CARD.id,
        categoryId: null,
      }),
      makeTx({
        id: "tx-5",
        type: "REFUND",
        amountSatang: 3000,
        transactionDate: "2026-12-04",
        merchant: "Coffee Split",
        walletId: WALLET_CARD.id,
        categoryId: "orphaned-category-id",
      }),
    ];

    expect(
      filterLedgerTransactions(
        txs,
        {
          typeFilter: "ALL",
          walletFilter: "ALL",
          categoryFilter: "UNCATEGORIZED",
          searchQuery: "",
        },
        categoryMap,
        walletMap,
      ).map((tx) => tx.id),
    ).toEqual(["tx-1", "tx-5"]);

    expect(
      filterLedgerTransactions(
        txs,
        {
          typeFilter: "ALL",
          walletFilter: "ALL",
          categoryFilter: CAT_FOOD.id,
          searchQuery: "",
        },
        categoryMap,
        walletMap,
      ).map((tx) => tx.id),
    ).toEqual(["tx-2"]);

    expect(
      filterLedgerTransactions(
        txs,
        {
          typeFilter: "ALL",
          walletFilter: WALLET_CARD.id,
          categoryFilter: "ALL",
          searchQuery: "",
        },
        categoryMap,
        walletMap,
      ).map((tx) => tx.id),
    ).toEqual(["tx-2", "tx-4", "tx-5"]);

    expect(
      filterLedgerTransactions(
        txs,
        {
          typeFilter: "EXPENSE",
          walletFilter: WALLET_BANK.id,
          categoryFilter: "UNCATEGORIZED",
          searchQuery: "OAT",
        },
        categoryMap,
        walletMap,
      ).map((tx) => tx.id),
    ).toEqual(["tx-1"]);
  });

  it("findNextUncategorizedTransaction advances sequentially, wraps around, skips categorized & TRANSFER, and excludes currentTxId", () => {
    const txs: SerializedTransaction[] = [
      makeTx({
        id: "u-1",
        type: "EXPENSE",
        amountSatang: 5000,
        transactionDate: "2026-12-06",
        merchant: "First Uncat",
        categoryId: null,
      }),
      makeTx({
        id: "c-1",
        type: "EXPENSE",
        amountSatang: 8000,
        transactionDate: "2026-12-06",
        merchant: "Categorized",
        categoryId: CAT_FOOD.id,
      }),
      makeTx({
        id: "t-1",
        type: "TRANSFER",
        amountSatang: 10_000,
        transactionDate: "2026-12-06",
        merchant: "Transfer",
        walletId: WALLET_BANK.id,
        toWalletId: WALLET_CARD.id,
        categoryId: null,
      }),
      makeTx({
        id: "u-2",
        type: "REFUND",
        amountSatang: 2000,
        transactionDate: "2026-12-05",
        merchant: "Second Uncat",
        categoryId: "missing-cat-id",
      }),
      makeTx({
        id: "u-3",
        type: "INCOME",
        amountSatang: 15_000,
        transactionDate: "2026-12-04",
        merchant: "Third Uncat",
        categoryId: null,
      }),
    ];

    expect(findNextUncategorizedTransaction(txs, "u-1", categoryMap)?.id).toBe(
      "u-2",
    );
    expect(findNextUncategorizedTransaction(txs, "u-2", categoryMap)?.id).toBe(
      "u-3",
    );
    // Wraps around from tail to earlier item
    expect(findNextUncategorizedTransaction(txs, "u-3", categoryMap)?.id).toBe(
      "u-1",
    );
    // Unknown current id returns first uncategorized item
    expect(
      findNextUncategorizedTransaction(txs, "unknown-id", categoryMap)?.id,
    ).toBe("u-1");
    // Only one uncategorized item (matching currentTxId) -> null
    expect(
      findNextUncategorizedTransaction([txs[0]!, txs[1]!, txs[2]!], "u-1", categoryMap),
    ).toBeNull();
    // Only TRANSFER and categorized -> null
    expect(
      findNextUncategorizedTransaction([txs[1]!, txs[2]!], "c-1", categoryMap),
    ).toBeNull();
  });

  it("countRemainingUncategorized excludes both temp IDs and resolved real UUIDs while ignoring null/empty IDs and TRANSFER", () => {
    const resolvedUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const txs: SerializedTransaction[] = [
      makeTx({
        id: resolvedUuid,
        type: "EXPENSE",
        amountSatang: 6500,
        transactionDate: "2026-12-06",
        merchant: "Resolved Quick Input Coffee",
        categoryId: null,
      }),
      makeTx({
        id: "tx-other-uncat",
        type: "REFUND",
        amountSatang: 2000,
        transactionDate: "2026-12-06",
        merchant: "Other Uncat",
        categoryId: null,
      }),
      makeTx({
        id: "tx-transfer",
        type: "TRANSFER",
        amountSatang: 50_000,
        transactionDate: "2026-12-06",
        merchant: "Card Payment",
        walletId: WALLET_BANK.id,
        toWalletId: WALLET_CARD.id,
        categoryId: null,
      }),
      makeTx({
        id: "tx-categorized",
        type: "EXPENSE",
        amountSatang: 12_000,
        transactionDate: "2026-12-05",
        merchant: "Lunch",
        categoryId: CAT_FOOD.id,
      }),
    ];

    // While editing temp-1 after POST resolved to resolvedUuid, excluding both prevents off-by-one
    expect(
      countRemainingUncategorized(txs, ["temp-1", resolvedUuid], categoryMap),
    ).toBe(1);
    // If only temp-1 were excluded (stale), resolvedUuid would still be counted
    expect(
      countRemainingUncategorized(txs, ["temp-1", null, undefined, ""], categoryMap),
    ).toBe(2);
    // Excluding all uncategorized items yields 0
    expect(
      countRemainingUncategorized(
        txs,
        [resolvedUuid, "tx-other-uncat"],
        categoryMap,
      ),
    ).toBe(0);
    // Empty exclusion list counts all uncategorized non-transfer items
    expect(countRemainingUncategorized(txs, [], categoryMap)).toBe(2);
  });

  it("renders search input, paired Wallet + Category selects, filtered results summary, and isAllUncategorizedDone state", () => {
    const overview: LedgerOverview = {
      month: "2026-12",
      referenceDateIso: "2026-12-06",
      wallets: [WALLET_BANK, WALLET_CARD],
      categories: [CAT_FOOD, CAT_SALARY],
      transactions: [
        makeTx({
          id: "tx-uncat-coffee",
          type: "EXPENSE",
          amountSatang: 6500,
          transactionDate: "2026-12-06",
          merchant: "AI Slip Coffee",
          categoryId: null,
        }),
        makeTx({
          id: "tx-uncat-lunch",
          type: "EXPENSE",
          amountSatang: 9000,
          transactionDate: "2026-12-06",
          merchant: "Street Noodles",
          categoryId: null,
        }),
        makeTx({
          id: "tx-cat-food",
          type: "EXPENSE",
          amountSatang: 12_000,
          transactionDate: "2026-12-05",
          merchant: "Dinner",
          categoryId: CAT_FOOD.id,
        }),
      ],
      monthlyTotals: {
        incomeSatang: 0,
        expenseSatang: 27_500,
        transferSatang: 0,
        netCashFlowSatang: -27_500,
      },
      walletBalances: { [WALLET_BANK.id]: 72_500, [WALLET_CARD.id]: 0 },
      creditCardSummaries: [],
      upcomingManualBills: [],
    };

    const defaultEnHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView initialOverview={overview} locale="en" />
      </NextIntlClientProvider>,
    );

    expect(defaultEnHtml).toContain('id="ledger-search"');
    expect(defaultEnHtml).toContain('inputMode="search"');
    expect(defaultEnHtml).toContain('enterKeyHint="search"');
    expect(defaultEnHtml).toContain('maxLength="120"');
    expect(defaultEnHtml).toContain(`placeholder="${enMessages.ledger.searchPlaceholder}"`);
    expect(defaultEnHtml).toContain(`aria-label="${enMessages.ledger.searchLabel}"`);
    expect(defaultEnHtml).toContain("grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2");
    expect(defaultEnHtml).toContain(enMessages.ledger.filterAllCategories);
    expect(defaultEnHtml).not.toContain(`aria-label="${enMessages.ledger.clearSearch}"`);
    expect(defaultEnHtml).not.toContain(enMessages.ledger.clearFilters);

    const activeEnHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView
          initialOverview={overview}
          locale="en"
          initialFilters={{
            categoryFilter: "UNCATEGORIZED",
            searchQuery: "coffee",
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(activeEnHtml).toContain(`aria-label="${enMessages.ledger.clearSearch}"`);
    expect(activeEnHtml).toContain("Showing 1 of 3 transactions");
    expect(activeEnHtml).toContain(enMessages.ledger.clearFilters);
    expect(activeEnHtml).toContain(enMessages.ledger.uncategorizedBannerShowAll);
    expect(activeEnHtml).toContain("AI Slip Coffee");
    expect(activeEnHtml).not.toContain("Street Noodles");

    const activeThHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <LedgerView
          initialOverview={overview}
          locale="th"
          initialFilters={{
            categoryFilter: "UNCATEGORIZED",
            searchQuery: "coffee",
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(activeThHtml).toContain("แสดง 1 จาก 3 รายการ");
    expect(activeThHtml).toContain(thMessages.ledger.filterAllCategories);
    expect(activeThHtml).toContain(thMessages.ledger.clearFilters);

    // All categorized + UNCATEGORIZED filter active -> encouraging empty state when search is empty
    const allCategorizedOverview: LedgerOverview = {
      ...overview,
      transactions: [overview.transactions[2]!],
    };

    const doneHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView
          initialOverview={allCategorizedOverview}
          locale="en"
          initialFilters={{ categoryFilter: "UNCATEGORIZED" }}
        />
      </NextIntlClientProvider>,
    );
    expect(doneHtml).toContain(enMessages.ledger.emptyUncategorizedDoneTitle);

    // Same overview but with an active search query -> standard filtered empty state
    const searchedEmptyHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView
          initialOverview={allCategorizedOverview}
          locale="en"
          initialFilters={{
            categoryFilter: "UNCATEGORIZED",
            searchQuery: "coffee",
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(searchedEmptyHtml).toContain(enMessages.ledger.emptyFilteredTitle);
    expect(searchedEmptyHtml).not.toContain(
      enMessages.ledger.emptyUncategorizedDoneTitle,
    );

    // Static DESIGN.md & flicker-free mount check on ledger-view.tsx
    const source = readFileSync(resolve(__dirname, "../ledger-view.tsx"), "utf8");
    expect(source).not.toContain("backdrop-blur");
    expect(source).not.toContain('type="number"');
    expect(source).not.toMatch(/\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
    expect(source).not.toMatch(/\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
    expect(source).toContain("formInstanceKey={sheetKey}");
    expect(source).not.toMatch(/<TransactionSheet\s+key=\{sheetKey\}/);
  });
});

describe("P5_1 MoM insights wiring & RAM-only bilingual CSV export", () => {
  it("passes previousMonthlyTotals to MiniSummaryWidget and renders Export CSV button (unfiltered & filtered, EN & TH)", () => {
    const overview: LedgerOverview = {
      month: "2026-12",
      referenceDateIso: "2026-12-06",
      wallets: [WALLET_BANK],
      categories: [CAT_FOOD],
      transactions: [
        makeTx({
          id: "tx-1",
          type: "EXPENSE",
          amountSatang: 80_000,
          transactionDate: "2026-12-06",
          merchant: "Coffee Roaster",
          categoryId: CAT_FOOD.id,
        }),
        makeTx({
          id: "tx-2",
          type: "EXPENSE",
          amountSatang: 40_000,
          transactionDate: "2026-12-05",
          merchant: "Noodle Bar",
          categoryId: CAT_FOOD.id,
        }),
      ],
      monthlyTotals: {
        incomeSatang: 500_000,
        expenseSatang: 120_000,
        transferSatang: 0,
        netCashFlowSatang: 380_000,
      },
      previousMonthlyTotals: {
        incomeSatang: 500_000,
        expenseSatang: 150_000,
        transferSatang: 0,
        netCashFlowSatang: 350_000,
      },
      walletBalances: { [WALLET_BANK.id]: 480_000 },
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

    expect(enHtml).toContain("20% less than last month (-฿300.00)");
    expect(enHtml).toContain("Export CSV (2)");
    expect(enHtml).toContain("lucide-download");
    expect(enHtml).toContain("min-h-11");
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <LedgerView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain("ลดลง 20% จากเดือนก่อน (-฿300.00)");
    expect(thHtml).toContain("ส่งออก CSV (2)");
    expect(thHtml).toContain("lucide-download");

    const filteredEnHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView
          initialOverview={overview}
          locale="en"
          initialFilters={{ searchQuery: "coffee" }}
        />
      </NextIntlClientProvider>,
    );

    expect(filteredEnHtml).toContain("Export filtered CSV (1)");

    const filteredThHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <LedgerView
          initialOverview={overview}
          locale="th"
          initialFilters={{ searchQuery: "coffee" }}
        />
      </NextIntlClientProvider>,
    );

    expect(filteredThHtml).toContain("ส่งออก CSV ที่กรอง (1)");
  });

  it("omits Export CSV button when there are no transactions or when filters return zero matches", () => {
    const emptyOverview: LedgerOverview = {
      month: "2026-12",
      referenceDateIso: "2026-12-06",
      wallets: [WALLET_BANK],
      categories: [CAT_FOOD],
      transactions: [],
      monthlyTotals: {
        incomeSatang: 0,
        expenseSatang: 0,
        transferSatang: 0,
        netCashFlowSatang: 0,
      },
      previousMonthlyTotals: null,
      walletBalances: { [WALLET_BANK.id]: 100_000 },
      creditCardSummaries: [],
      upcomingManualBills: [],
    };

    const emptyHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView initialOverview={emptyOverview} locale="en" />
      </NextIntlClientProvider>,
    );

    expect(emptyHtml).not.toContain("lucide-download");
    expect(emptyHtml).not.toContain("Export CSV");

    const filteredEmptyOverview: LedgerOverview = {
      ...emptyOverview,
      transactions: [
        makeTx({
          id: "tx-1",
          type: "EXPENSE",
          amountSatang: 5000,
          transactionDate: "2026-12-06",
          merchant: "Coffee",
          categoryId: CAT_FOOD.id,
        }),
      ],
    };

    const filteredEmptyHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <LedgerView
          initialOverview={filteredEmptyOverview}
          locale="en"
          initialFilters={{ searchQuery: "no-such-merchant" }}
        />
      </NextIntlClientProvider>,
    );

    expect(filteredEmptyHtml).not.toContain("lucide-download");
    expect(filteredEmptyHtml).not.toContain("Export filtered CSV");
  });

  it("triggerCsvDownload defers object URL revocation for 1000ms on success (iOS WebKit) and revokes synchronously on failure", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => "blob:maewsave-test-url");
    const revokeObjectURL = vi.fn();
    const clickMock = vi.fn();
    const createdAnchor = {
      href: "",
      download: "",
      rel: "",
      click: clickMock,
    };
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    const createElement = vi.fn(() => createdAnchor);

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "document",
    );
    const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "window",
    );

    try {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
      Object.defineProperty(globalThis, "window", {
        value: {
          setTimeout: (...args: Parameters<typeof setTimeout>) =>
            globalThis.setTimeout(...args),
        },
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, "document", {
        value: {
          createElement,
          body: { appendChild, removeChild },
        },
        configurable: true,
        writable: true,
      });

      triggerCsvDownload(
        "\uFEFFDate,Amount\r\n2026-12-06,65.00",
        "maewsave-2026-12.csv",
      );

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = (createObjectURL.mock.calls as unknown[][])[0]?.[0];
      expect(blobArg).toBeInstanceOf(Blob);
      expect((blobArg as Blob).type).toBe("text/csv;charset=utf-8;");
      expect(createElement).toHaveBeenCalledWith("a");
      expect(createdAnchor.href).toBe("blob:maewsave-test-url");
      expect(createdAnchor.download).toBe("maewsave-2026-12.csv");
      expect(createdAnchor.rel).toBe("noopener");
      expect(appendChild).toHaveBeenCalledWith(createdAnchor);
      expect(clickMock).toHaveBeenCalledTimes(1);
      expect(removeChild).toHaveBeenCalledWith(createdAnchor);

      // Must NOT revoke synchronously so iOS Safari / WebKit can read the Blob stream
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:maewsave-test-url");

      // If click() throws before downloadInitiated = true, DOM node and object URL are cleaned up synchronously
      clickMock.mockImplementationOnce(() => {
        throw new Error("Simulated download failure");
      });
      expect(() =>
        triggerCsvDownload("\uFEFFDate\r\n2026-12-06", "maewsave-2026-12.csv"),
      ).toThrow("Simulated download failure");
      expect(removeChild).toHaveBeenCalledTimes(2);
      expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      if (originalDocumentDescriptor) {
        Object.defineProperty(globalThis, "document", originalDocumentDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, "document");
      }
      if (originalWindowDescriptor) {
        Object.defineProperty(globalThis, "window", originalWindowDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    }
  });
});
