import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import type { SerializedCategory, SerializedWallet } from "@/domain/ledger-types";
import {
  getCategoryTypeForTransaction,
  resolveCategoryAfterTypeSwitch,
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

    expect(enHtml).toContain("grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4");
    expect(enHtml).toContain("min-h-11 min-w-0 rounded-xl px-3 py-2 text-center text-[13px] font-semibold leading-snug");
    expect(enHtml).toContain("min-w-0 space-y-3");
    expect(enHtml).toMatch(
      /id="tx-date"[^>]*class="[^"]*min-w-0 max-w-full appearance-none[^"]*text-base tabular-nums/,
    );
    expect(enHtml).toContain(enMessages.ledger.typeRefund);
    expect(enHtml).toContain(enMessages.ledger.refundCategoryHint);
    expect(enHtml).toContain("Food &amp; Drink");
    expect(enHtml).not.toContain("Salary");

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
});
