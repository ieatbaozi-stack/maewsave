import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import type {
  SerializedCategory,
  SerializedTransaction,
  UpcomingManualBillItem,
} from "@/domain/ledger-types";
import { MiniSummaryWidget } from "../mini-summary-widget";

const baseProps = {
  month: "2026-12",
  locale: "en" as const,
  isLoadingMonth: false,
  monthlyTotals: {
    incomeSatang: 500_000,
    expenseSatang: 120_000,
    transferSatang: 0,
    netCashFlowSatang: 380_000,
  },
  creditCardSummaries: [],
  wallets: [],
  walletBalances: {},
  categories: [],
  transactions: [],
  onPrevMonth: vi.fn(),
  onNextMonth: vi.fn(),
};

describe("MiniSummaryWidget upcoming manual bills alert", () => {
  it("does not render the upcoming manual bills section when empty or omitted", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget {...baseProps} />
      </NextIntlClientProvider>,
    );

    expect(html).not.toContain('href="/bills"');
    expect(html).not.toContain(enMessages.ledger.viewBillsLink);
    expect(html).toContain("grid min-w-0 grid-cols-2 gap-3 border-t border-border-subtle pt-3 sm:grid-cols-3");
    expect(html).not.toContain("radial-gradient");
    expect(html).not.toContain("backdrop-blur");
    expect(html).not.toMatch(/<p class="[^"]*truncate[^"]*"[^>]*>฿5,000\.00<\/p>/);
    expect(html).not.toMatch(/<p class="[^"]*truncate[^"]*"[^>]*>\+฿3,800\.00<\/p>/);
  });

  it("renders overdue and upcoming manual bills alert with link to /bills", () => {
    const bills: UpcomingManualBillItem[] = [
      {
        id: "bill-1",
        title: "Home Internet",
        amountSatang: 59_900,
        walletId: "w-1",
        categoryId: null,
        nextRunDate: "2026-12-04",
        daysUntilDue: -2,
        status: "OVERDUE",
      },
      {
        id: "bill-2",
        title: "Mobile Plan",
        amountSatang: 39_900,
        walletId: "w-1",
        categoryId: null,
        nextRunDate: "2026-12-06",
        daysUntilDue: 0,
        status: "DUE_TODAY",
      },
    ];

    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget {...baseProps} upcomingManualBills={bills} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Upcoming manual bills (2)");
    expect(html).toContain('href="/bills"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("Home Internet");
    expect(html).toContain("฿599.00");
    expect(html).toContain("text-status-expense");
    expect(html).toContain("Mobile Plan");
    expect(html).toContain("฿399.00");
    expect(html).toContain("text-status-warning");
  });

  it("renders uncategorized category breakdown bar and label in status-warning", () => {
    const catFood: SerializedCategory = {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Food & Drink",
      type: "EXPENSE",
      icon: "utensils",
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    const transactions: SerializedTransaction[] = [
      {
        id: "tx-1",
        type: "EXPENSE",
        amountSatang: 60_000,
        walletId: "w-1",
        toWalletId: null,
        categoryId: catFood.id,
        merchant: "Lunch",
        note: null,
        transactionDate: "2026-12-05",
        source: "MANUAL",
        isReconciled: false,
        createdAt: "2026-12-05T00:00:00.000Z",
        updatedAt: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "tx-2",
        type: "EXPENSE",
        amountSatang: 40_000,
        walletId: "w-1",
        toWalletId: null,
        categoryId: null,
        merchant: "Slip Expense",
        note: null,
        transactionDate: "2026-12-06",
        source: "AI_SLIP",
        isReconciled: false,
        createdAt: "2026-12-06T00:00:00.000Z",
        updatedAt: "2026-12-06T00:00:00.000Z",
      },
    ];

    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          categories={[catFood]}
          transactions={transactions}
          defaultExpanded={true}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(enMessages.ledger.categoryBreakdownTitle);
    expect(html).toContain("Food &amp; Drink");
    expect(html).toContain(enMessages.ledger.uncategorized);
    expect(html).toContain("text-status-warning");
    expect(html).toContain("bg-status-warning");
    expect(html).toContain("bg-brand-accent");
    expect(html).not.toContain("backdrop-blur");
  });
});

describe("MiniSummaryWidget MoM spending delta pill", () => {
  it("renders DOWN delta pill in text-status-income with tabular-nums (EN & TH)", () => {
    const previousMonthlyTotals = {
      incomeSatang: 500_000,
      expenseSatang: 200_000,
      transferSatang: 0,
      netCashFlowSatang: 300_000,
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain("40% less than last month (-฿800.00)");
    expect(enHtml).toContain("text-status-income");
    expect(enHtml).toContain("tabular-nums");
    expect(enHtml).toContain("lucide-trending-down");
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          locale="th"
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain("ลดลง 40% จากเดือนก่อน (-฿800.00)");
    expect(thHtml).toContain("text-status-income");
    expect(thHtml).toContain("lucide-trending-down");
    expect(thHtml).not.toContain("backdrop-blur");
  });

  it("renders UP delta pill in text-status-expense (EN & TH)", () => {
    const previousMonthlyTotals = {
      incomeSatang: 500_000,
      expenseSatang: 100_000,
      transferSatang: 0,
      netCashFlowSatang: 400_000,
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain("20% more than last month (+฿200.00)");
    expect(enHtml).toContain("text-status-expense");
    expect(enHtml).toContain("lucide-trending-up");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          locale="th"
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain("เพิ่มขึ้น 20% จากเดือนก่อน (+฿200.00)");
    expect(thHtml).toContain("text-status-expense");
    expect(thHtml).toContain("lucide-trending-up");
  });

  it("renders FLAT delta pill in neutral text-text-secondary (EN & TH)", () => {
    const previousMonthlyTotals = {
      incomeSatang: 500_000,
      expenseSatang: 120_000,
      transferSatang: 0,
      netCashFlowSatang: 380_000,
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain(enMessages.ledger.momSpendingFlat);
    expect(enHtml).toContain("lucide-minus");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          locale="th"
          previousMonthlyTotals={previousMonthlyTotals}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.ledger.momSpendingFlat);
    expect(thHtml).toContain("lucide-minus");
  });

  it("omits MoM delta pill on NO_BASELINE, null previousMonthlyTotals, or loading state, and respects DESIGN.md tokens", () => {
    const zeroBaselineHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          previousMonthlyTotals={{
            incomeSatang: 0,
            expenseSatang: 0,
            transferSatang: 0,
            netCashFlowSatang: 0,
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(zeroBaselineHtml).not.toContain("lucide-trending-down");
    expect(zeroBaselineHtml).not.toContain("lucide-trending-up");
    expect(zeroBaselineHtml).not.toContain("lucide-minus");
    expect(zeroBaselineHtml).not.toContain(enMessages.ledger.momSpendingFlat);

    const nullBaselineHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget {...baseProps} previousMonthlyTotals={null} />
      </NextIntlClientProvider>,
    );

    expect(nullBaselineHtml).not.toContain("lucide-trending-down");
    expect(nullBaselineHtml).not.toContain("lucide-trending-up");
    expect(nullBaselineHtml).not.toContain("lucide-minus");

    const loadingHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <MiniSummaryWidget
          {...baseProps}
          isLoadingMonth={true}
          previousMonthlyTotals={{
            incomeSatang: 0,
            expenseSatang: 200_000,
            transferSatang: 0,
            netCashFlowSatang: -200_000,
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(loadingHtml).not.toContain("lucide-trending-down");
    expect(loadingHtml).not.toContain("less than last month");

    const source = readFileSync(
      resolve(__dirname, "../mini-summary-widget.tsx"),
      "utf8",
    );
    expect(source).not.toContain("backdrop-blur");
    expect(source).not.toMatch(
      /\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
    expect(source).not.toMatch(
      /\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
  });
});
