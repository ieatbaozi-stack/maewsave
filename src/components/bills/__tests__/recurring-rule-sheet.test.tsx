import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import {
  getActiveRadioIndex,
  resolveRadioKeyIndex,
} from "@/components/ui/radio-group-keyboard";
import type {
  SerializedCategory,
  SerializedRecurringRule,
  SerializedWallet,
} from "@/domain/ledger-types";
import { RecurringRuleSheet } from "../recurring-rule-sheet";

vi.mock("@/components/ui/bottom-sheet", () => ({
  BottomSheet: ({
    open,
    title,
    children,
  }: {
    open: boolean;
    title: string;
    children?: ReactNode;
  }) =>
    open ? (
      <div data-testid="mock-bottom-sheet" aria-label={title}>
        {children}
      </div>
    ) : null,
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
  alias: "Card A",
  type: "CREDIT_CARD",
  statementDay: 15,
  dueDay: 5,
  initialBalanceSatang: 0,
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const WALLET_ARCHIVED_EWALLET: SerializedWallet = {
  id: "33333333-3333-4333-8333-333333333333",
  alias: "Wallet Old",
  type: "EWALLET",
  statementDay: null,
  dueDay: null,
  initialBalanceSatang: 0,
  isActive: false,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_UTILITIES: SerializedCategory = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Utilities",
  type: "EXPENSE",
  icon: "zap",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_STREAMING: SerializedCategory = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Streaming",
  type: "EXPENSE",
  icon: "tv",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const CAT_SALARY: SerializedCategory = {
  id: "66666666-6666-4666-8666-666666666666",
  name: "Salary",
  type: "INCOME",
  icon: "briefcase",
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("RecurringRuleSheet", () => {
  it("renders Hero Amount card, unified segmented trays, and 1-tap Wallet & Category pickers in create mode (EN & TH)", () => {
    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <RecurringRuleSheet
          open={true}
          editingRule={null}
          wallets={[WALLET_BANK, WALLET_CARD, WALLET_ARCHIVED_EWALLET]}
          categories={[CAT_UTILITIES, CAT_STREAMING, CAT_SALARY]}
          locale="en"
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    // Hero Amount Card
    expect(enHtml).toContain("฿");
    expect(enHtml).toMatch(
      /id="recurring-amount"[^>]*type="text"[^>]*inputMode="decimal"[^>]*class="[^"]*text-\[28px\][^"]*tabular-nums/,
    );
    expect(enHtml).not.toContain('type="number"');

    // Segmented Action Type & Frequency trays
    expect(enHtml).toContain("grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-2");
    expect(enHtml).toContain("grid min-w-0 grid-cols-2 gap-1.5");
    expect(enHtml).toContain(enMessages.bills.actionManualPay);
    expect(enHtml).toContain(enMessages.bills.actionAutoCharge);
    expect(enHtml).toContain(enMessages.bills.frequencyMonthly);
    expect(enHtml).toContain(enMessages.bills.frequencyYearly);

    // 1-Tap Visual Wallet Picker (active wallets only in create mode)
    expect(enHtml).toContain('id="recurring-wallet"');
    expect(enHtml).toContain('aria-labelledby="recurring-wallet-label"');
    expect(enHtml).toContain(`data-wallet-id="${WALLET_BANK.id}"`);
    expect(enHtml).toContain(`data-wallet-id="${WALLET_CARD.id}"`);
    expect(enHtml).not.toContain(`data-wallet-id="${WALLET_ARCHIVED_EWALLET.id}"`);
    expect(enHtml).toContain("lucide-landmark");
    expect(enHtml).toContain("lucide-credit-card");

    // 1-Tap Visual Category Picker (EXPENSE-only + Uncategorized)
    expect(enHtml).toContain('id="recurring-category"');
    expect(enHtml).toContain('aria-labelledby="recurring-category-label"');
    expect(enHtml).toContain('data-category-id=""');
    expect(enHtml).toContain(enMessages.bills.noCategoryOption);
    expect(enHtml).toContain(`data-category-id="${CAT_UTILITIES.id}"`);
    expect(enHtml).toContain(`data-category-id="${CAT_STREAMING.id}"`);
    expect(enHtml).toContain("lucide-zap");
    expect(enHtml).toContain("lucide-tv");
    expect(enHtml).not.toContain("Salary");

    // WAI-ARIA roving tabIndex: 1 active wallet + 1 active category = 2 tabindex="0"
    expect(enHtml.match(/role="radio"[^>]*tabindex="0"/g)).toHaveLength(2);
    // 1 inactive wallet + 2 inactive categories = 3 tabindex="-1"
    expect(enHtml.match(/role="radio"[^>]*tabindex="-1"/g)).toHaveLength(3);
    // No redundant aria-label on radiogroups using aria-labelledby
    expect(enHtml).not.toMatch(/role="radiogroup"[^>]*aria-label=/);

    // MONTHLY default hides yearly billingMonth select
    expect(enHtml).not.toContain('id="recurring-billing-month"');
    expect(enHtml).not.toContain("<select");
    expect(enHtml).not.toContain("backdrop-blur");

    // Thai locale rendering
    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <RecurringRuleSheet
          open={true}
          editingRule={null}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_UTILITIES]}
          locale="th"
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.bills.createTitle);
    expect(thHtml).toContain(thMessages.bills.amountLabel);
    expect(thHtml).toContain(thMessages.bills.actionManualPay);
    expect(thHtml).toContain(thMessages.bills.actionAutoCharge);
    expect(thHtml).toContain(thMessages.bills.noCategoryOption);
  });

  it("renders yearly SelectField, archived wallet badge, non-retroactive hint, and normalizes orphaned categoryId in edit mode", () => {
    const yearlyOrphanRule: SerializedRecurringRule = {
      id: "aaaa1111-1111-4111-8111-111111111111",
      title: "Annual Cloud Plan",
      amountSatang: 119_900,
      walletId: WALLET_ARCHIVED_EWALLET.id,
      categoryId: "99999999-9999-4999-8999-999999999999",
      frequency: "YEARLY",
      billingDay: 15,
      billingMonth: 6,
      actionType: "AUTO_CHARGE",
      nextRunDate: "2027-06-15",
      lastRemindedDate: null,
      isActive: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <RecurringRuleSheet
          open={true}
          editingRule={yearlyOrphanRule}
          wallets={[WALLET_BANK, WALLET_ARCHIVED_EWALLET]}
          categories={[CAT_UTILITIES, CAT_SALARY]}
          locale="en"
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    // Non-retroactive hint, switch, and delete button
    expect(html).toContain(enMessages.bills.nonRetroactiveHint);
    expect(html).toContain('role="switch"');
    expect(html).toContain(enMessages.common.delete);

    // Yearly billingMonth SelectField rendered with ChevronDown
    expect(html).toContain('id="recurring-billing-month"');
    expect(html).toContain("6 · June");
    expect(html).toContain("lucide-chevron-down");

    // Archived wallet remains selectable with Smartphone icon and archived badge
    expect(html).toContain(`data-wallet-id="${WALLET_ARCHIVED_EWALLET.id}"`);
    expect(html).toContain("lucide-smartphone");
    expect(html).toContain(enMessages.bills.archivedWalletBadge);

    // Orphaned categoryId normalized to "" so Uncategorized chip is checked & tabindex="0"
    expect(html).toMatch(
      /role="radio"[^>]*aria-checked="true"[^>]*tabindex="0"[^>]*data-radio-value=""[^>]*data-category-id=""/,
    );
    expect(html.match(/role="radio"[^>]*tabindex="0"/g)).toHaveLength(2);
    expect(html.match(/role="radio"[^>]*tabindex="-1"/g)).toHaveLength(2);
  });

  it("renders empty wallet fallback and disables submit when no active wallets exist", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <RecurringRuleSheet
          open={true}
          editingRule={null}
          wallets={[]}
          categories={[CAT_UTILITIES]}
          locale="en"
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(enMessages.bills.selectWalletPlaceholder);
    expect(html).not.toContain('id="recurring-wallet"');
    expect(html).toMatch(/type="submit"[^>]*disabled=""/);
  });

  it("reuses shared radio-group-keyboard helpers and enforces DESIGN.md semantic token guardrails", () => {
    expect(resolveRadioKeyIndex(0, 3, "ArrowRight")).toBe(1);
    expect(resolveRadioKeyIndex(0, 3, "ArrowLeft")).toBe(2);
    expect(resolveRadioKeyIndex(2, 3, "Home")).toBe(0);
    expect(resolveRadioKeyIndex(0, 3, "End")).toBe(2);
    expect(getActiveRadioIndex(["a", "b", "c"], "b")).toBe(1);
    expect(getActiveRadioIndex(["a", "b", "c"], "missing")).toBe(0);

    const source = readFileSync(
      resolve(__dirname, "../recurring-rule-sheet.tsx"),
      "utf8",
    );
    expect(source).toContain("@/components/ui/radio-group-keyboard");
    expect(source).not.toContain("backdrop-blur");
    expect(source).not.toMatch(
      /\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
    expect(source).not.toMatch(
      /\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/,
    );
  });
});
