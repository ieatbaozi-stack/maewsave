import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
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
