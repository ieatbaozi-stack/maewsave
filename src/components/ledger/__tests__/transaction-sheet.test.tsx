import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import type {
  SerializedCategory,
  SerializedTransaction,
  SerializedWallet,
} from "@/domain/ledger-types";
import {
  getCategoryTypeForTransaction,
  resolveCategoryAfterTypeSwitch,
  resolveRadioKeyIndex,
  TransactionSheet,
} from "../transaction-sheet";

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

describe("TransactionSheet REFUND support", () => {
  it("maps REFUND to EXPENSE category type and preserves/clears categories across type switches", () => {
    const categories = [CAT_FOOD, CAT_SALARY];

    expect(getCategoryTypeForTransaction("EXPENSE")).toBe("EXPENSE");
    expect(getCategoryTypeForTransaction("REFUND")).toBe("EXPENSE");
    expect(getCategoryTypeForTransaction("INCOME")).toBe("INCOME");
    expect(getCategoryTypeForTransaction("TRANSFER")).toBeNull();

    expect(
      resolveCategoryAfterTypeSwitch(CAT_FOOD.id, "REFUND", categories),
    ).toBe(CAT_FOOD.id);
    expect(
      resolveCategoryAfterTypeSwitch(CAT_FOOD.id, "EXPENSE", categories),
    ).toBe(CAT_FOOD.id);
    expect(
      resolveCategoryAfterTypeSwitch(CAT_FOOD.id, "INCOME", categories),
    ).toBe("");
    expect(
      resolveCategoryAfterTypeSwitch(CAT_SALARY.id, "REFUND", categories),
    ).toBe("");
    expect(
      resolveCategoryAfterTypeSwitch(CAT_FOOD.id, "TRANSFER", categories),
    ).toBe("");
  });

  it("renders REFUND button, EXPENSE-only category options, and localized refundCategoryHint", () => {
    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          initialDraft={{
            type: "REFUND",
            amountSatang: 15_000,
            walletId: WALLET_BANK.id,
            toWalletId: null,
            categoryId: CAT_FOOD.id,
            merchant: "Friend Split Lunch",
            note: null,
            transactionDate: "2026-12-06",
            source: "MANUAL",
          }}
          wallets={[WALLET_BANK]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain("grid min-w-0 grid-cols-2 gap-1.5 sm:grid-cols-4");
    expect(enHtml).toContain("min-h-11 min-w-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug");
    expect(enHtml).toContain("min-w-0 space-y-3");
    expect(enHtml).toContain("text-[28px]");
    expect(enHtml).toContain("฿");
    expect(enHtml).toMatch(
      /id="tx-date"[^>]*class="[^"]*min-w-0 max-w-full appearance-none[^"]*text-base tabular-nums/,
    );
    expect(enHtml).toContain("lucide-calendar");
    expect(enHtml).toContain(enMessages.ledger.typeRefund);
    expect(enHtml).toContain(enMessages.ledger.refundCategoryHint);
    expect(enHtml).toContain("Food &amp; Drink");
    expect(enHtml).not.toContain("Salary");
    expect(enHtml).not.toContain(enMessages.ledger.categoryMissingHint);
    expect(enHtml).not.toContain("<select");
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          initialDraft={{
            type: "REFUND",
            amountSatang: 15_000,
            walletId: WALLET_BANK.id,
            toWalletId: null,
            categoryId: CAT_FOOD.id,
            merchant: "เพื่อนโอนคืนค่าข้าว",
            note: null,
            transactionDate: "2026-12-06",
            source: "MANUAL",
          }}
          wallets={[WALLET_BANK]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.ledger.typeRefund);
    expect(thHtml).toContain(thMessages.ledger.refundCategoryHint);
  });

  it("omits refundCategoryHint when type is EXPENSE", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).not.toContain(enMessages.ledger.refundCategoryHint);
    expect(html).toContain(enMessages.ledger.typeRefund);
  });

  it("renders 1-tap Wallet picker, 1-tap Category picker, and categoryMissingHint when categoryId is empty", () => {
    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain('id="tx-wallet"');
    expect(enHtml).toContain('role="radiogroup"');
    expect(enHtml).toContain('role="radio"');
    expect(enHtml).toContain("Bank A");
    expect(enHtml).toContain("Card A");
    expect(enHtml).toContain("lucide-landmark");
    expect(enHtml).toContain("lucide-credit-card");
    expect(enHtml).toContain('id="tx-category"');
    expect(enHtml).toContain(enMessages.ledger.noCategoryOption);
    expect(enHtml).toContain(enMessages.ledger.categoryMissingHint);
    expect(enHtml).toContain("border-status-warning-border bg-status-warning-surface");
    expect(enHtml).toContain("lucide-utensils");
    expect(enHtml).not.toContain("<select");
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.ledger.categoryMissingHint);
    expect(thHtml).toContain(thMessages.ledger.noCategoryOption);
  });

  it("renders 1-tap destination wallet picker and hides category picker for TRANSFER", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          initialDraft={{
            type: "TRANSFER",
            amountSatang: 250_000,
            walletId: WALLET_BANK.id,
            toWalletId: WALLET_CARD.id,
            categoryId: null,
            merchant: "Pay Card A bill",
            note: null,
            transactionDate: "2026-12-06",
            source: "MANUAL",
          }}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('id="tx-wallet"');
    expect(html).toContain('id="tx-to-wallet"');
    expect(html).toContain(enMessages.ledger.fromWalletLabel);
    expect(html).toContain(enMessages.ledger.toWalletLabel);
    expect(html).not.toContain('id="tx-category"');
    expect(html).not.toContain(enMessages.ledger.categoryMissingHint);
    expect(html).toContain("text-status-transfer");
  });

  it("supports WAI-ARIA roving tabIndex, keyboard index wrapping, and edit-mode orphaned category normalization", () => {
    expect(resolveRadioKeyIndex(0, 3, "ArrowRight")).toBe(1);
    expect(resolveRadioKeyIndex(2, 3, "ArrowRight")).toBe(0);
    expect(resolveRadioKeyIndex(0, 3, "ArrowDown")).toBe(1);
    expect(resolveRadioKeyIndex(0, 3, "ArrowLeft")).toBe(2);
    expect(resolveRadioKeyIndex(1, 3, "ArrowUp")).toBe(0);
    expect(resolveRadioKeyIndex(2, 3, "Home")).toBe(0);
    expect(resolveRadioKeyIndex(0, 3, "End")).toBe(2);
    expect(resolveRadioKeyIndex(0, 3, "Enter")).toBeNull();
    expect(resolveRadioKeyIndex(0, 0, "ArrowRight")).toBeNull();

    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={{
            id: "tx-orphan",
            type: "EXPENSE",
            amountSatang: 9500,
            walletId: WALLET_CARD.id,
            toWalletId: null,
            categoryId: "99999999-9999-4999-8999-999999999999",
            merchant: "Orphaned Category Merchant",
            note: null,
            transactionDate: "2026-12-06",
            source: "MANUAL",
            isReconciled: false,
            createdAt: "2026-12-06T00:00:00.000Z",
            updatedAt: "2026-12-06T00:00:00.000Z",
          }}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    // Exactly 1 tabindex="0" in #tx-wallet (Card A) and 1 in #tx-category (Uncategorized) = 2 radio tabindex="0", 2 radio tabindex="-1" (+1 tabindex="-1" on focusable <form>)
    expect(html.match(/role="radio"[^>]*tabindex="0"/g)).toHaveLength(2);
    expect(html.match(/role="radio"[^>]*tabindex="-1"/g)).toHaveLength(2);
    expect(html).toContain('<form tabindex="-1"');
    // Orphaned categoryId is normalized to "" in edit mode so warning cue matches LedgerView
    expect(html).toContain(enMessages.ledger.categoryMissingHint);
    // No redundant aria-label on radiogroups that already use aria-labelledby
    expect(html).not.toMatch(/role="radiogroup"[^>]*aria-label=/);
  });

  it("renders Save & Next + Save & Close only when editing an uncategorized non-transfer transaction with remaining items", () => {
    const uncategorizedTx: SerializedTransaction = {
      id: "tx-uncat-edit",
      type: "EXPENSE",
      amountSatang: 8500,
      walletId: WALLET_BANK.id,
      toWalletId: null,
      categoryId: null,
      merchant: "Corner Coffee",
      note: null,
      transactionDate: "2026-12-06",
      source: "MANUAL",
      isReconciled: false,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };

    const enTriageHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          formInstanceKey={2}
          editingTransaction={uncategorizedTx}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={3}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(enTriageHtml).toContain("Save &amp; Next (3 left)");
    expect(enTriageHtml).toContain("Save &amp; Close");
    expect(enTriageHtml).toContain("lucide-arrow-right");
    expect(enTriageHtml).toContain("min-h-12");
    expect(enTriageHtml).toContain("tabular-nums");

    const thTriageHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <TransactionSheet
          open={true}
          formInstanceKey={2}
          editingTransaction={{
            ...uncategorizedTx,
            id: "tx-uncat-refund",
            type: "REFUND",
            categoryId: "orphaned-cat-id",
          }}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={2}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(thTriageHtml).toContain("บันทึกและไปรายการถัดไป (เหลือ 2)");
    expect(thTriageHtml).toContain(thMessages.ledger.saveAndCloseButton);

    // Omitted when remainingUncategorizedCount is 0
    const zeroRemainingHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={uncategorizedTx}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={0}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(zeroRemainingHtml).not.toContain("Save &amp; Next");
    expect(zeroRemainingHtml).not.toContain("Save &amp; Close");
    expect(zeroRemainingHtml).toContain(enMessages.common.save);

    // Omitted when editing an already-categorized transaction
    const categorizedHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={{
            ...uncategorizedTx,
            id: "tx-cat-edit",
            categoryId: CAT_FOOD.id,
          }}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={4}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(categorizedHtml).not.toContain("Save &amp; Next");
    expect(categorizedHtml).not.toContain("Save &amp; Close");

    // Omitted when editing a TRANSFER transaction
    const transferHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={{
            ...uncategorizedTx,
            id: "tx-trf-edit",
            type: "TRANSFER",
            toWalletId: WALLET_CARD.id,
            categoryId: null,
          }}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={4}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(transferHtml).not.toContain("Save &amp; Next");
    expect(transferHtml).not.toContain("Save &amp; Close");

    // Omitted in create mode (editingTransaction is null)
    const createHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK, WALLET_CARD]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          remainingUncategorizedCount={4}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onSaveAndNext={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(createHtml).not.toContain("Save &amp; Next");

    // Static DESIGN.md & flicker-free inner keyed form guardrails
    const source = readFileSync(
      resolve(__dirname, "../transaction-sheet.tsx"),
      "utf8",
    );
    expect(source).not.toContain("backdrop-blur");
    expect(source).not.toMatch(/\bbg-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
    expect(source).not.toMatch(/\btext-(?:slate|gray|zinc|emerald|red|amber|blue)-\d+/);
    expect(source).toContain("<TransactionSheetForm");
    expect(source).toContain("key={resolvedFormKey}");
    expect(source).toContain("activeSubmissionsRef");
    expect(source).toContain("focus({ preventScroll: true })");
  });

  it("renders inline role=alert banner when externalError is provided and omits it when null", () => {
    const withErrorHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          externalError={enMessages.ledger.actionError}
          onDismissExternalError={vi.fn()}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(withErrorHtml).toContain('role="alert"');
    expect(withErrorHtml).toContain(enMessages.ledger.actionError);
    expect(withErrorHtml).toContain(enMessages.common.close);
    expect(withErrorHtml).toContain("min-h-11 min-w-11");
    expect(withErrorHtml).toContain("border-status-expense");
    expect(withErrorHtml).toContain('tabindex="-1"');

    const withoutErrorHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <TransactionSheet
          open={true}
          editingTransaction={null}
          wallets={[WALLET_BANK]}
          categories={[CAT_FOOD, CAT_SALARY]}
          defaultDateIso="2026-12-06"
          externalError={null}
          onDismissExternalError={vi.fn()}
          onClose={vi.fn()}
          onSave={vi.fn()}
          onDelete={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(withoutErrorHtml).not.toContain('role="alert"');
    expect(withoutErrorHtml).not.toContain(enMessages.ledger.actionError);
  });
});
