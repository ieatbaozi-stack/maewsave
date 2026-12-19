import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import type { BillsOverview, SerializedRecurringRule } from "@/domain/ledger-types";
import { BillsView, sortRecurringRulesForDisplay } from "../bills-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const ROOT = resolve(__dirname, "../../../..");

const WALLET_BANK = {
  id: "11111111-1111-4111-8111-111111111111",
  alias: "Bank A",
  type: "BANK_CASH" as const,
  statementDay: null,
  dueDay: null,
  initialBalanceSatang: 100_000,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_UTILITIES = {
  id: "dddd4444-4444-4444-8444-444444444444",
  name: "Utilities",
  type: "EXPENSE" as const,
  icon: "zap",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const RULE_MANUAL_OVERDUE: SerializedRecurringRule = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  title: "Home Internet",
  amountSatang: 59_900,
  walletId: WALLET_BANK.id,
  categoryId: CAT_UTILITIES.id,
  frequency: "MONTHLY",
  billingDay: 3,
  billingMonth: null,
  actionType: "MANUAL_PAY",
  nextRunDate: "2026-12-03",
  lastRemindedDate: null,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const RULE_AUTO_ACTIVE: SerializedRecurringRule = {
  id: "bbbb2222-2222-4222-8222-222222222222",
  title: "Cloud Storage",
  amountSatang: 9_900,
  walletId: WALLET_BANK.id,
  categoryId: null,
  frequency: "YEARLY",
  billingDay: 15,
  billingMonth: 12,
  actionType: "AUTO_CHARGE",
  nextRunDate: "2026-12-15",
  lastRemindedDate: null,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const RULE_PAUSED: SerializedRecurringRule = {
  ...RULE_AUTO_ACTIVE,
  id: "cccc3333-3333-4333-8333-333333333333",
  title: "Paused Gym",
  nextRunDate: "2026-12-01",
  isActive: false,
};

describe("BillsView and RecurringRuleSheet", () => {
  it("sorts active rules before paused rules and orders by nextRunDate ascending", () => {
    const sorted = sortRecurringRulesForDisplay([
      RULE_PAUSED,
      RULE_AUTO_ACTIVE,
      RULE_MANUAL_OVERDUE,
    ]);

    expect(sorted.map((r) => r.id)).toEqual([
      RULE_MANUAL_OVERDUE.id,
      RULE_AUTO_ACTIVE.id,
      RULE_PAUSED.id,
    ]);
  });

  it("renders empty-wallets CTA when user has no active wallets and no rules", () => {
    const overview: BillsOverview = {
      referenceDateIso: "2026-12-06",
      rules: [],
      upcomingManualBills: [],
      wallets: [],
      categories: [],
    };

    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <BillsView initialOverview={overview} locale="en" />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(enMessages.bills.emptyNoWalletsTitle);
    expect(html).toContain('href="/settings"');
    expect(html).toContain(enMessages.bills.goToSettings);
    expect(html).not.toContain(enMessages.bills.monthlyBurnLabel);
  });

  it("renders empty-bills CTA and hides Monthly Recurring Burn Summary Card when rules are empty", () => {
    const overview: BillsOverview = {
      referenceDateIso: "2026-12-06",
      rules: [],
      upcomingManualBills: [],
      wallets: [WALLET_BANK],
      categories: [],
    };

    const html = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <BillsView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(thMessages.bills.emptyTitle);
    expect(html).toContain(thMessages.bills.addFirstButton);
    expect(html).not.toContain(thMessages.bills.monthlyBurnLabel);
  });

  it("renders Monthly Recurring Burn Summary Card with active/paused counts, yearly proration hint, and CategoryIcon", () => {
    const overview: BillsOverview = {
      referenceDateIso: "2026-12-06",
      rules: [RULE_MANUAL_OVERDUE, RULE_AUTO_ACTIVE, RULE_PAUSED],
      upcomingManualBills: [],
      wallets: [WALLET_BANK],
      categories: [CAT_UTILITIES],
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <BillsView initialOverview={overview} locale="en" />
      </NextIntlClientProvider>,
    );

    // Monthly Recurring Burn Summary Card: 59_900 + (9_900 / 12 = 825) = 60_725 (฿607.25); paused excluded
    expect(enHtml).toContain(enMessages.bills.monthlyBurnLabel);
    expect(enHtml).toContain("฿607.25");
    expect(enHtml).toContain("฿599.00");
    expect(enHtml).toContain("฿8.25");
    expect(enHtml).toContain("2 active · 1 paused");
    expect(enHtml).toContain(enMessages.bills.monthlyBurnYearlyHint);
    expect(enHtml).toContain(enMessages.bills.monthlyBurnManualLabel);
    expect(enHtml).toContain(enMessages.bills.monthlyBurnAutoLabel);
    expect(enHtml).toContain("1 bill(s)");
    expect(enHtml).toContain("text-[32px] font-bold tracking-tight tabular-nums");

    // CategoryIcon rendered on rule card when category exists
    expect(enHtml).toContain("lucide-zap");
    expect(enHtml).toContain("Utilities");

    // Existing Manual Pay & Auto-Charge sections intact
    expect(enHtml).toContain(enMessages.bills.manualSectionTitle);
    expect(enHtml).toContain(enMessages.bills.autoSectionTitle);
    expect(enHtml).toContain("flex flex-wrap gap-2");
    expect(enHtml).toContain(
      "min-h-11 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-medium",
    );
    expect(enHtml).toContain("Home Internet");
    expect(enHtml).toContain("Overdue (3d)");
    expect(enHtml).toContain(enMessages.bills.markAsPaidButton);
    expect(enHtml).toContain("Cloud Storage");
    expect(enHtml).toContain("฿99.00");
    expect(enHtml).toContain("tabular-nums");
    expect(enHtml).not.toContain("backdrop-blur");

    // Thai locale parity
    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <BillsView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.bills.monthlyBurnLabel);
    expect(thHtml).toContain("เปิดใช้งาน 2 · หยุดชั่วคราว 1");
    expect(thHtml).toContain(thMessages.bills.monthlyBurnYearlyHint);
    expect(thHtml).toContain("1 รายการ");
  });

  it("omits monthlyBurnYearlyHint and paused count when only active monthly rules exist", () => {
    const overview: BillsOverview = {
      referenceDateIso: "2026-12-06",
      rules: [RULE_MANUAL_OVERDUE],
      upcomingManualBills: [],
      wallets: [WALLET_BANK],
      categories: [CAT_UTILITIES],
    };

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <BillsView initialOverview={overview} locale="en" />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain(enMessages.bills.monthlyBurnLabel);
    expect(enHtml).toContain("฿599.00");
    expect(enHtml).toContain("฿0.00");
    expect(enHtml).toContain("1 active");
    expect(enHtml).not.toContain("paused");
    expect(enHtml).not.toContain(enMessages.bills.monthlyBurnYearlyHint);
    expect(enHtml).toContain("0 bill(s)");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <BillsView initialOverview={overview} locale="th" />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain("เปิดใช้งาน 1 รายการ");
    expect(thHtml).not.toContain(thMessages.bills.monthlyBurnYearlyHint);
  });

  it("enforces P1_8 numeric input invariants, radiogroups, and non-retroactive hint in RecurringRuleSheet", () => {
    const sheetSource = readFileSync(
      resolve(ROOT, "src/components/bills/recurring-rule-sheet.tsx"),
      "utf8",
    );

    expect(sheetSource).not.toContain('type="number"');
    expect(sheetSource).toMatch(
      /id="recurring-amount"[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-\[28px\][\s\S]*?tabular-nums/,
    );
    expect(sheetSource).toMatch(
      /id="recurring-billing-day"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\*"[\s\S]*?maxLength=\{2\}[\s\S]*?text-base tabular-nums/,
    );
    expect(sheetSource).toContain("nonRetroactiveHint");
    expect(sheetSource).toContain("<BottomSheet");
    expect(sheetSource).toContain("<SelectField");
    expect(sheetSource).toContain('role="radiogroup"');
    expect(sheetSource).not.toContain("<select");
    expect(sheetSource).not.toContain("backdrop-blur");
    expect(sheetSource).toContain("grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-2");

    const viewSource = readFileSync(
      resolve(ROOT, "src/components/bills/bills-view.tsx"),
      "utf8",
    );
    expect(viewSource).not.toContain("backdrop-blur");
    expect(viewSource).not.toMatch(
      /\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
    expect(viewSource).not.toMatch(
      /\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
  });
});
