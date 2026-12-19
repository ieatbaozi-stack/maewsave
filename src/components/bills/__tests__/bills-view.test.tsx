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

const RULE_MANUAL_OVERDUE: SerializedRecurringRule = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  title: "Home Internet",
  amountSatang: 59_900,
  walletId: WALLET_BANK.id,
  categoryId: null,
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
  });

  it("renders empty-bills CTA when wallets exist but rules are empty", () => {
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
  });

  it("renders separated Manual Pay (with overdue badge + Mark as Paid) and Auto-Charge sections", () => {
    const overview: BillsOverview = {
      referenceDateIso: "2026-12-06",
      rules: [RULE_MANUAL_OVERDUE, RULE_AUTO_ACTIVE],
      upcomingManualBills: [],
      wallets: [WALLET_BANK],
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

    expect(html).toContain(enMessages.bills.manualSectionTitle);
    expect(html).toContain(enMessages.bills.autoSectionTitle);
    expect(html).toContain("flex flex-wrap gap-2");
    expect(html).toContain("min-h-11 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-medium");
    expect(html).toContain("Home Internet");
    expect(html).toContain("Overdue (3d)");
    expect(html).toContain("฿599.00");
    expect(html).toContain(enMessages.bills.markAsPaidButton);
    expect(html).toContain("Cloud Storage");
    expect(html).toContain("฿99.00");
    expect(html).toContain("tabular-nums");
    expect(html).not.toContain("backdrop-blur");
  });

  it("enforces P1_8 numeric input invariants and non-retroactive hint in RecurringRuleSheet", () => {
    const sheetSource = readFileSync(
      resolve(ROOT, "src/components/bills/recurring-rule-sheet.tsx"),
      "utf8",
    );

    expect(sheetSource).not.toContain('type="number"');
    expect(sheetSource).toMatch(
      /id="recurring-amount"[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-\[24px\][\s\S]*?tabular-nums/,
    );
    expect(sheetSource).toMatch(
      /id="recurring-billing-day"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\*"[\s\S]*?maxLength=\{2\}[\s\S]*?text-base tabular-nums/,
    );
    expect(sheetSource).toContain("nonRetroactiveHint");
    expect(sheetSource).toContain("<BottomSheet");
    expect(sheetSource).toContain("<SelectField");
    expect(sheetSource).not.toContain("<select");
    expect(sheetSource).toContain("grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2");
  });
});
