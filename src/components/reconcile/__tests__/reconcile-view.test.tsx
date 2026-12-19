import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import enMessages from "../../../../messages/en.json";
import thMessages from "../../../../messages/th.json";
import {
  AppShell,
  getMainContainerMaxWidthClass,
} from "@/components/layout/app-shell";
import {
  mapQuickParseErrorCode,
  QuickInputBar,
} from "@/components/ledger/quick-input-bar";
import type {
  ReconcileReviewItem,
  SerializedCategory,
  SerializedWallet,
} from "@/domain/ledger-types";
import {
  applyConfirmedBatchToState,
  buildInitialReviewDrafts,
  classifySelectedFiles,
  countUncategorizedCreateDrafts,
  EditableReconcileFields,
  mapReconcileParseError,
  ReconcileView,
  resolveReconcileParseError,
  validateAndBuildConfirmActions,
} from "../reconcile-view";

let mockPathname = "/reconcile";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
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
  icon: "coffee",
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("AppShell reconciliation width & QuickInputBar", () => {
  it("expands main container to max-w-4xl only on /reconcile routes", () => {
    expect(getMainContainerMaxWidthClass("/")).toBe("max-w-[480px]");
    expect(getMainContainerMaxWidthClass("/bills")).toBe("max-w-[480px]");
    expect(getMainContainerMaxWidthClass("/settings")).toBe("max-w-[480px]");
    expect(getMainContainerMaxWidthClass("/reconcile")).toBe("max-w-4xl");
    expect(getMainContainerMaxWidthClass("/reconcile/review")).toBe(
      "max-w-4xl",
    );

    mockPathname = "/reconcile";
    const reconcileHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <AppShell>
          <div>Reconcile content</div>
        </AppShell>
      </NextIntlClientProvider>,
    );
    expect(reconcileHtml).toContain("max-w-4xl");

    mockPathname = "/";
    const ledgerHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <AppShell>
          <div>Ledger content</div>
        </AppShell>
      </NextIntlClientProvider>,
    );
    expect(ledgerHtml).toContain("max-w-[480px]");
    expect(ledgerHtml).not.toContain("max-w-4xl");
    expect(ledgerHtml).not.toContain("radial-gradient");
    expect(ledgerHtml).not.toContain("backdrop-blur");
  });

  it("renders QuickInputBar with bilingual keys, generic placeholder, slip picker, and /reconcile link", () => {
    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <QuickInputBar onParsedDraft={vi.fn()} onManualFallback={vi.fn()} />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain(enMessages.ledger.quickInputPlaceholder);
    expect(enHtml).toContain('href="/reconcile"');
    expect(enHtml).toContain(
      'accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"',
    );
    expect(enHtml).toContain("min-h-11");
    expect(enHtml).toContain("text-base");
    expect(enHtml).not.toContain("backdrop-blur");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <QuickInputBar onParsedDraft={vi.fn()} onManualFallback={vi.fn()} />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.ledger.quickInputPlaceholder);
    expect(thHtml).toContain(thMessages.ledger.quickInputReconcileLink);
  });

  it("maps Quick Input API status and error codes cleanly", () => {
    expect(mapQuickParseErrorCode(503, "AI_NOT_CONFIGURED")).toBe(
      "quickInputAiNotConfigured",
    );
    expect(mapQuickParseErrorCode(429, "RATE_LIMITED")).toBe(
      "quickInputRateLimited",
    );
    expect(mapQuickParseErrorCode(422, "AI_PARSE_FAILED")).toBe(
      "quickInputParseFailed",
    );
    expect(mapQuickParseErrorCode(413, "PAYLOAD_TOO_LARGE")).toBe(
      "quickInputFileTooLarge",
    );
    expect(mapQuickParseErrorCode(400, "INVALID_FILE_TYPE")).toBe(
      "quickInputUnsupportedFile",
    );
    expect(mapQuickParseErrorCode(400, "EMPTY_FILE")).toBe(
      "quickInputUnsupportedFile",
    );
    expect(mapQuickParseErrorCode(502, "AI_PROVIDER_ERROR")).toBe(
      "quickInputAiProviderError",
    );
    expect(mapQuickParseErrorCode(400, "VALIDATION_ERROR")).toBe(
      "quickInputGenericError",
    );
  });
});

describe("ReconcileView SSR and pure review helpers", () => {
  it("renders empty-wallets CTA when user has no active wallets", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <ReconcileView
          initialWallets={[]}
          initialCategories={[CAT_FOOD]}
          locale="en"
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(enMessages.reconcile.emptyNoWalletsTitle);
    expect(html).toContain('href="/settings"');
    expect(html).toContain(enMessages.reconcile.goToSettings);
  });

  it("renders unified statement upload UI when active wallets exist", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <ReconcileView
          initialWallets={[WALLET_BANK, WALLET_CARD]}
          initialCategories={[CAT_FOOD]}
          locale="th"
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(thMessages.reconcile.pageTitle);
    expect(html).toContain("Bank A");
    expect(html).toContain("Card A");
    expect(html).toContain(
      'accept=".csv,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,text/csv,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"',
    );
    expect(html).toContain("min-h-12");
    expect(html).toContain("text-base");
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain("backdrop-blur");
  });

  it("classifies selected upload files and rejects invalid mixes or excessive counts", () => {
    expect(
      classifySelectedFiles([{ name: "statement.csv", type: "text/csv" }]),
    ).toEqual({ ok: true, kind: "csv" });

    expect(
      classifySelectedFiles([{ name: "statement.pdf", type: "application/pdf" }]),
    ).toEqual({ ok: true, kind: "pdf" });

    expect(
      classifySelectedFiles([
        { name: "s1.jpg", type: "image/jpeg" },
        { name: "s2.png", type: "image/png" },
        { name: "s3.webp", type: "image/webp" },
        { name: "s4.heic", type: "image/heic" },
        { name: "s5.heif", type: "image/heif" },
      ]),
    ).toEqual({ ok: true, kind: "image" });

    expect(
      classifySelectedFiles([
        { name: "ios-shot.HEIC", type: "" },
        { name: "seq-1", type: "image/heic-sequence" },
        { name: "seq-2", type: "image/heif-sequence" },
      ]),
    ).toEqual({ ok: true, kind: "image" });

    expect(
      classifySelectedFiles([
        { name: "statement.csv", type: "text/csv" },
        { name: "s1.png", type: "image/png" },
      ]),
    ).toEqual({ ok: false, errorKey: "clientErrorMixedFiles" });

    expect(
      classifySelectedFiles([
        { name: "a.pdf", type: "application/pdf" },
        { name: "b.pdf", type: "application/pdf" },
      ]),
    ).toEqual({ ok: false, errorKey: "clientErrorMixedFiles" });

    expect(
      classifySelectedFiles(
        Array.from({ length: 7 }, (_, i) => ({
          name: `s${i}.jpg`,
          type: "image/jpeg",
        })),
      ),
    ).toEqual({ ok: false, errorKey: "clientErrorTooManyFiles" });

    expect(
      classifySelectedFiles([{ name: "bad.svg", type: "image/svg+xml" }]),
    ).toEqual({ ok: false, errorKey: "clientErrorUnsupportedFile" });
  });

  it("maps PDF password and AI/rate-limit errors cleanly", () => {
    expect(mapReconcileParseError(401, "PDF_PASSWORD_REQUIRED")).toEqual({
      errorKey: "errorPdfPasswordRequired",
      revealPassword: true,
    });
    expect(mapReconcileParseError(401, "INVALID_PDF_PASSWORD")).toEqual({
      errorKey: "errorInvalidPdfPassword",
      revealPassword: true,
    });
    expect(mapReconcileParseError(503, "AI_NOT_CONFIGURED")).toEqual({
      errorKey: "errorAiNotConfigured",
      revealPassword: false,
    });
    expect(mapReconcileParseError(429, "RATE_LIMITED")).toEqual({
      errorKey: "errorRateLimited",
      revealPassword: false,
    });

    expect(
      resolveReconcileParseError(502, {
        error: "AI_PROVIDER_ERROR",
        detail: "UPSTREAM_400_INVALID_ARGUMENT",
      }),
    ).toEqual({
      errorKey: "errorGeneric",
      errorDetail: "UPSTREAM_400_INVALID_ARGUMENT",
      revealPassword: false,
    });

    expect(
      resolveReconcileParseError(502, {
        error: "AI_PROVIDER_ERROR",
        detail: "secret key <script>",
      }),
    ).toEqual({
      errorKey: "errorGeneric",
      errorDetail: null,
      revealPassword: false,
    });

    const alertHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <ReconcileView
          initialWallets={[WALLET_BANK]}
          initialCategories={[CAT_FOOD]}
          locale="en"
          initialParseErrorKey="errorGeneric"
          initialParseErrorDetail="UPSTREAM_400_INVALID_ARGUMENT"
        />
      </NextIntlClientProvider>,
    );
    expect(alertHtml).toContain('role="alert"');
    expect(alertHtml).toContain(
      `${enMessages.reconcile.errorGeneric} (UPSTREAM_400_INVALID_ARGUMENT)`,
    );
  });

  it("builds initial drafts and validates confirm actions for MATCHED, POSSIBLE_MATCH, and NEW", () => {
    const items: ReconcileReviewItem[] = [
      {
        candidateId: "cand-matched",
        status: "MATCHED",
        candidate: {
          rowIndex: 0,
          batchIndex: 0,
          type: "EXPENSE",
          amountSatang: 6500,
          transactionDate: "2026-12-01",
          merchant: "Coffee Shop A",
          note: null,
        },
        matchedTransactionId: "aaaa1111-1111-4111-8111-111111111111",
        matchedTransaction: {
          id: "aaaa1111-1111-4111-8111-111111111111",
          type: "EXPENSE",
          amountSatang: 6500,
          walletId: WALLET_BANK.id,
          toWalletId: null,
          categoryId: CAT_FOOD.id,
          merchant: "Coffee Shop A",
          note: null,
          transactionDate: "2026-12-01",
          source: "MANUAL",
          isReconciled: false,
        },
        dateDiffDays: 0,
        candidates: [],
      },
      {
        candidateId: "cand-possible",
        status: "POSSIBLE_MATCH",
        candidate: {
          rowIndex: 1,
          batchIndex: 0,
          type: "EXPENSE",
          amountSatang: 12000,
          transactionDate: "2026-12-03",
          merchant: "Merchant A",
          note: null,
        },
        matchedTransactionId: "bbbb2222-2222-4222-8222-222222222222",
        matchedTransaction: null,
        dateDiffDays: 1,
        candidates: [
          {
            id: "bbbb2222-2222-4222-8222-222222222222",
            type: "EXPENSE",
            amountSatang: 12000,
            walletId: WALLET_BANK.id,
            toWalletId: null,
            categoryId: null,
            merchant: "Merchant A",
            note: null,
            transactionDate: "2026-12-02",
            source: "MANUAL",
            isReconciled: false,
          },
        ],
      },
      {
        candidateId: "cand-new",
        status: "NEW",
        candidate: {
          rowIndex: 2,
          batchIndex: 0,
          type: "EXPENSE",
          amountSatang: 4550,
          transactionDate: "2026-12-05",
          merchant: "Transit Pass",
          note: "Gate B",
          suggestedCategoryId: CAT_FOOD.id,
        },
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      },
    ];

    const drafts = buildInitialReviewDrafts(items);
    expect(drafts.map((d) => d.action)).toEqual(["SKIP", "LINK", "CREATE"]);
    expect(drafts[2]?.amountInput).toBe("45.50");
    expect(drafts[2]?.categoryId).toBe(CAT_FOOD.id);

    const validCheck = validateAndBuildConfirmActions(drafts, WALLET_BANK.id);
    expect(validCheck.valid).toBe(true);
    expect(validCheck.actions).toEqual([
      { action: "SKIP", candidateId: "cand-matched" },
      {
        action: "LINK",
        candidateId: "cand-possible",
        transactionId: "bbbb2222-2222-4222-8222-222222222222",
      },
      {
        action: "CREATE",
        candidateId: "cand-new",
        type: "EXPENSE",
        amountSatang: 4550,
        fromWalletId: null,
        toWalletId: null,
        categoryId: CAT_FOOD.id,
        merchant: "Transit Pass",
        note: "Gate B",
        transactionDate: "2026-12-05",
      },
    ]);

    const invalidDrafts = drafts.map((d) =>
      d.candidateId === "cand-new" ? { ...d, amountInput: "0" } : d,
    );
    const invalidCheck = validateAndBuildConfirmActions(
      invalidDrafts,
      WALLET_BANK.id,
    );
    expect(invalidCheck.valid).toBe(false);
    expect(invalidCheck.errorKey).toBe("validationRowError");
    expect(invalidCheck.invalidCandidateIds.has("cand-new")).toBe(true);
  });

  it("rejects duplicate LINK actions targeting the same ledger transactionId and filters confirmed chunks idempotently", () => {
    const sharedTxId = "bbbb2222-2222-4222-8222-222222222222";
    const dupDrafts = [
      {
        candidateId: "cand-1",
        status: "POSSIBLE_MATCH" as const,
        action: "LINK" as const,
        selectedTransactionId: sharedTxId,
        type: "EXPENSE" as const,
        transferDirection: "OUTBOUND" as const,
        amountInput: "120.00",
        merchant: "Merchant A",
        transactionDate: "2026-12-03",
        categoryId: "",
        fromWalletId: "",
        toWalletId: "",
        note: "",
      },
      {
        candidateId: "cand-2",
        status: "POSSIBLE_MATCH" as const,
        action: "LINK" as const,
        selectedTransactionId: sharedTxId,
        type: "EXPENSE" as const,
        transferDirection: "OUTBOUND" as const,
        amountInput: "120.00",
        merchant: "Merchant A",
        transactionDate: "2026-12-04",
        categoryId: "",
        fromWalletId: "",
        toWalletId: "",
        note: "",
      },
      {
        candidateId: "cand-3",
        status: "NEW" as const,
        action: "CREATE" as const,
        selectedTransactionId: "",
        type: "EXPENSE" as const,
        transferDirection: "OUTBOUND" as const,
        amountInput: "50.00",
        merchant: "Coffee",
        transactionDate: "2026-12-05",
        categoryId: "",
        fromWalletId: "",
        toWalletId: "",
        note: "",
      },
    ];

    const dupResult = validateAndBuildConfirmActions(dupDrafts, WALLET_BANK.id);
    expect(dupResult.valid).toBe(false);
    expect(dupResult.errorKey).toBe("validationDuplicateLinkError");
    expect(Array.from(dupResult.invalidCandidateIds)).toEqual([
      "cand-1",
      "cand-2",
    ]);

    const { nextPreview, nextDrafts } = applyConfirmedBatchToState(
      {
        walletId: WALLET_BANK.id,
        fileType: "csv",
        totalExtractedCount: 3,
        dedupRemovedCount: 0,
        summary: { matchedCount: 0, possibleMatchCount: 2, newCount: 1 },
        items: [
          {
            candidateId: "cand-1",
            status: "POSSIBLE_MATCH",
            candidate: {
              rowIndex: 0,
              batchIndex: 0,
              type: "EXPENSE",
              amountSatang: 12000,
              transactionDate: "2026-12-03",
              merchant: "Merchant A",
              note: null,
            },
            matchedTransactionId: sharedTxId,
            matchedTransaction: null,
            dateDiffDays: 1,
            candidates: [],
          },
          {
            candidateId: "cand-3",
            status: "NEW",
            candidate: {
              rowIndex: 2,
              batchIndex: 0,
              type: "EXPENSE",
              amountSatang: 5000,
              transactionDate: "2026-12-05",
              merchant: "Coffee",
              note: null,
            },
            matchedTransactionId: null,
            matchedTransaction: null,
            dateDiffDays: null,
            candidates: [],
          },
        ],
        usedAiFallback: false,
      },
      dupDrafts,
      new Set(["cand-1", "cand-2"]),
    );

    expect(nextPreview?.items.map((item) => item.candidateId)).toEqual([
      "cand-3",
    ]);
    expect(nextDrafts.map((draft) => draft.candidateId)).toEqual(["cand-3"]);
  });

  it("initializes inbound/outbound transferDirection and defaults TRANSFER rows to SKIP when canTransfer is false", () => {
    const transferItems: ReconcileReviewItem[] = [
      {
        candidateId: "cand-inbound",
        status: "NEW",
        candidate: {
          rowIndex: 0,
          batchIndex: 0,
          type: "TRANSFER",
          transferDirection: "INBOUND",
          amountSatang: 500_000,
          transactionDate: "2026-12-05",
          merchant: "Payment received - Thank you",
          note: null,
        },
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      },
      {
        candidateId: "cand-outbound",
        status: "NEW",
        candidate: {
          rowIndex: 1,
          batchIndex: 0,
          type: "TRANSFER",
          amountSatang: 120_000,
          transactionDate: "2026-12-06",
          merchant: "Transfer to Wallet B",
          note: null,
        },
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      },
      {
        candidateId: "cand-expense",
        status: "NEW",
        candidate: {
          rowIndex: 2,
          batchIndex: 0,
          type: "EXPENSE",
          amountSatang: 6500,
          transactionDate: "2026-12-06",
          merchant: "Coffee Shop A",
          note: null,
        },
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      },
    ];

    const multiWalletDrafts = buildInitialReviewDrafts(transferItems, {
      canTransfer: true,
    });
    expect(multiWalletDrafts[0]?.transferDirection).toBe("INBOUND");
    expect(multiWalletDrafts[0]?.fromWalletId).toBe("");
    expect(multiWalletDrafts[0]?.toWalletId).toBe("");
    expect(multiWalletDrafts[0]?.action).toBe("CREATE");
    expect(multiWalletDrafts[1]?.transferDirection).toBe("OUTBOUND");
    expect(multiWalletDrafts[1]?.action).toBe("CREATE");

    const singleWalletDrafts = buildInitialReviewDrafts(transferItems, {
      canTransfer: false,
    });
    expect(singleWalletDrafts.map((d) => d.action)).toEqual([
      "SKIP",
      "SKIP",
      "CREATE",
    ]);
  });

  it("validates INBOUND (fromWalletId) and OUTBOUND (toWalletId) transfers cleanly", () => {
    const validTransfers = validateAndBuildConfirmActions(
      [
        {
          candidateId: "cand-in",
          status: "NEW",
          action: "CREATE",
          selectedTransactionId: "",
          type: "TRANSFER",
          transferDirection: "INBOUND",
          amountInput: "5000.00",
          merchant: "Bill payment",
          transactionDate: "2026-12-05",
          categoryId: "",
          fromWalletId: WALLET_BANK.id,
          toWalletId: "",
          note: "",
        },
        {
          candidateId: "cand-out",
          status: "NEW",
          action: "CREATE",
          selectedTransactionId: "",
          type: "TRANSFER",
          transferDirection: "OUTBOUND",
          amountInput: "1200.00",
          merchant: "Top up",
          transactionDate: "2026-12-06",
          categoryId: "",
          fromWalletId: "",
          toWalletId: WALLET_BANK.id,
          note: "",
        },
      ],
      WALLET_CARD.id,
    );

    expect(validTransfers.valid).toBe(true);
    expect(validTransfers.actions).toEqual([
      {
        action: "CREATE",
        candidateId: "cand-in",
        type: "TRANSFER",
        amountSatang: 500_000,
        fromWalletId: WALLET_BANK.id,
        toWalletId: null,
        categoryId: null,
        merchant: "Bill payment",
        note: null,
        transactionDate: "2026-12-05",
      },
      {
        action: "CREATE",
        candidateId: "cand-out",
        type: "TRANSFER",
        amountSatang: 120_000,
        fromWalletId: null,
        toWalletId: WALLET_BANK.id,
        categoryId: null,
        merchant: "Top up",
        note: null,
        transactionDate: "2026-12-06",
      },
    ]);

    const invalidTransfers = validateAndBuildConfirmActions(
      [
        {
          candidateId: "cand-in-empty",
          status: "NEW",
          action: "CREATE",
          selectedTransactionId: "",
          type: "TRANSFER",
          transferDirection: "INBOUND",
          amountInput: "500.00",
          merchant: "Bill payment",
          transactionDate: "2026-12-05",
          categoryId: "",
          fromWalletId: "",
          toWalletId: "",
          note: "",
        },
        {
          candidateId: "cand-in-same",
          status: "NEW",
          action: "CREATE",
          selectedTransactionId: "",
          type: "TRANSFER",
          transferDirection: "INBOUND",
          amountInput: "500.00",
          merchant: "Bill payment",
          transactionDate: "2026-12-05",
          categoryId: "",
          fromWalletId: WALLET_CARD.id,
          toWalletId: "",
          note: "",
        },
        {
          candidateId: "cand-out-same",
          status: "NEW",
          action: "CREATE",
          selectedTransactionId: "",
          type: "TRANSFER",
          transferDirection: "OUTBOUND",
          amountInput: "500.00",
          merchant: "Top up",
          transactionDate: "2026-12-05",
          categoryId: "",
          fromWalletId: "",
          toWalletId: WALLET_CARD.id,
          note: "",
        },
      ],
      WALLET_CARD.id,
    );

    expect(invalidTransfers.valid).toBe(false);
    expect(invalidTransfers.errorKey).toBe("validationRowError");
    expect(Array.from(invalidTransfers.invalidCandidateIds)).toEqual([
      "cand-in-empty",
      "cand-in-same",
      "cand-out-same",
    ]);
  });

  it("renders EditableReconcileFields for INBOUND and OUTBOUND transfers with bilingual labels and iOS PWA sizing", () => {
    const inboundHtmlEn = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <EditableReconcileFields
          draft={{
            candidateId: "cand-in-ui",
            status: "NEW",
            action: "CREATE",
            selectedTransactionId: "",
            type: "TRANSFER",
            transferDirection: "INBOUND",
            amountInput: "5000.00",
            merchant: "Payment received",
            transactionDate: "2026-12-05",
            categoryId: "",
            fromWalletId: WALLET_BANK.id,
            toWalletId: "",
            note: "",
          }}
          categories={[CAT_FOOD]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(inboundHtmlEn).toContain(enMessages.reconcile.transferDirectionLabel);
    expect(inboundHtmlEn).toContain(enMessages.reconcile.transferDirectionInbound);
    expect(inboundHtmlEn).toContain(enMessages.reconcile.transferDirectionOutbound);
    expect(inboundHtmlEn).toContain(enMessages.reconcile.fromWalletLabel);
    expect(inboundHtmlEn).not.toContain(enMessages.reconcile.toWalletLabel);
    expect(inboundHtmlEn).toContain("min-h-12");
    expect(inboundHtmlEn).toContain("lg:grid-cols-12");
    expect(inboundHtmlEn).toContain("lg:col-span-4");
    expect(inboundHtmlEn).toContain("lg:col-span-2");
    expect(inboundHtmlEn).toContain("lg:col-span-3");
    expect(inboundHtmlEn).toContain("lg:col-span-12");
    expect(inboundHtmlEn).toContain("text-base");
    expect(inboundHtmlEn).toContain("lucide-calendar");
    expect(inboundHtmlEn).toContain("lucide-chevron-down");
    expect(inboundHtmlEn).not.toContain(enMessages.reconcile.needsCategoryBadge);
    expect(inboundHtmlEn).toMatch(
      /id="reconcile-date-cand-in-ui"[^>]*class="[^"]*min-w-0 max-w-full appearance-none[^"]*text-base tabular-nums/,
    );

    const inboundHtmlTh = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <EditableReconcileFields
          draft={{
            candidateId: "cand-in-ui-th",
            status: "NEW",
            action: "CREATE",
            selectedTransactionId: "",
            type: "TRANSFER",
            transferDirection: "INBOUND",
            amountInput: "5000.00",
            merchant: "รับชำระค่าบัตร",
            transactionDate: "2026-12-05",
            categoryId: "",
            fromWalletId: "",
            toWalletId: "",
            note: "",
          }}
          categories={[CAT_FOOD]}
          destinationWallets={[]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={false}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(inboundHtmlTh).toContain(thMessages.reconcile.fromWalletLabel);
    expect(inboundHtmlTh).toContain(thMessages.reconcile.transferDirectionInbound);
    expect(inboundHtmlTh).toContain(thMessages.reconcile.needTwoWalletsHint);

    const outboundHtmlEn = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <EditableReconcileFields
          draft={{
            candidateId: "cand-out-ui",
            status: "NEW",
            action: "CREATE",
            selectedTransactionId: "",
            type: "TRANSFER",
            transferDirection: "OUTBOUND",
            amountInput: "1000.00",
            merchant: "Transfer out",
            transactionDate: "2026-12-06",
            categoryId: "",
            fromWalletId: "",
            toWalletId: WALLET_BANK.id,
            note: "",
          }}
          categories={[CAT_FOOD]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="BANK_CASH"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(outboundHtmlEn).toContain(enMessages.reconcile.toWalletLabel);
    expect(outboundHtmlEn).not.toContain(enMessages.reconcile.fromWalletLabel);
  });

  it("supports REFUND type option, EXPENSE category filtering, and CREATE payload emission", () => {
    const catIncome: SerializedCategory = {
      id: "44444444-4444-4444-8444-444444444444",
      name: "Salary",
      type: "INCOME",
      icon: "briefcase",
      createdAt: "2026-12-01T00:00:00.000Z",
    };

    const refundItems: ReconcileReviewItem[] = [
      {
        candidateId: "cand-refund",
        status: "NEW",
        candidate: {
          rowIndex: 0,
          batchIndex: 0,
          type: "REFUND",
          amountSatang: 35_000,
          transactionDate: "2026-12-06",
          merchant: "Hotel Refund",
          note: "Partial cancellation",
          suggestedCategoryId: CAT_FOOD.id,
        },
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      },
    ];

    const drafts = buildInitialReviewDrafts(refundItems);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.type).toBe("REFUND");
    expect(drafts[0]?.categoryId).toBe(CAT_FOOD.id);

    const validated = validateAndBuildConfirmActions(drafts, WALLET_CARD.id);
    expect(validated.valid).toBe(true);
    expect(validated.actions).toEqual([
      {
        action: "CREATE",
        candidateId: "cand-refund",
        type: "REFUND",
        amountSatang: 35_000,
        fromWalletId: null,
        toWalletId: null,
        categoryId: CAT_FOOD.id,
        merchant: "Hotel Refund",
        note: "Partial cancellation",
        transactionDate: "2026-12-06",
      },
    ]);

    const draft = drafts[0];
    if (!draft) {
      throw new Error("Expected refund draft");
    }

    const enHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <EditableReconcileFields
          draft={draft}
          categories={[CAT_FOOD, catIncome]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(enHtml).toContain('<option value="REFUND"');
    expect(enHtml).toContain(enMessages.reconcile.typeRefund);
    expect(enHtml).toContain("Food &amp; Drink");
    expect(enHtml).not.toContain("Salary");

    const thHtml = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <EditableReconcileFields
          draft={draft}
          categories={[CAT_FOOD, catIncome]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(thHtml).toContain(thMessages.reconcile.typeRefund);
  });

  it("highlights uncategorized non-TRANSFER drafts and counts uncategorized CREATE rows accurately", () => {
    expect(
      countUncategorizedCreateDrafts([
        { action: "CREATE", type: "EXPENSE", categoryId: "" },
        { action: "CREATE", type: "REFUND", categoryId: "" },
        { action: "CREATE", type: "EXPENSE", categoryId: CAT_FOOD.id },
        { action: "CREATE", type: "TRANSFER", categoryId: "" },
        { action: "LINK", type: "EXPENSE", categoryId: "" },
        { action: "SKIP", type: "EXPENSE", categoryId: "" },
      ]),
    ).toBe(2);

    const uncatDraft = {
      candidateId: "cand-uncat",
      status: "NEW" as const,
      action: "CREATE" as const,
      selectedTransactionId: "",
      type: "EXPENSE" as const,
      transferDirection: "OUTBOUND" as const,
      amountInput: "95.00",
      merchant: "Corner Cafe",
      transactionDate: "2026-12-06",
      categoryId: "",
      fromWalletId: "",
      toWalletId: "",
      note: "",
    };

    const uncatHtmlEn = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <EditableReconcileFields
          draft={uncatDraft}
          categories={[CAT_FOOD]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(uncatHtmlEn).toContain(enMessages.reconcile.needsCategoryBadge);
    expect(uncatHtmlEn).toContain(
      "border-status-warning-border bg-status-warning-surface",
    );
    expect(uncatHtmlEn).not.toContain("backdrop-blur");

    const uncatHtmlTh = renderToString(
      <NextIntlClientProvider
        locale="th"
        timeZone="Asia/Bangkok"
        messages={thMessages}
      >
        <EditableReconcileFields
          draft={uncatDraft}
          categories={[CAT_FOOD]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(uncatHtmlTh).toContain(thMessages.reconcile.needsCategoryBadge);

    const categorizedHtml = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={enMessages}
      >
        <EditableReconcileFields
          draft={{ ...uncatDraft, categoryId: CAT_FOOD.id }}
          categories={[CAT_FOOD]}
          destinationWallets={[WALLET_BANK]}
          selectedWalletType="CREDIT_CARD"
          canTransfer={true}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(categorizedHtml).not.toContain(enMessages.reconcile.needsCategoryBadge);
    expect(categorizedHtml).not.toContain("bg-status-warning-surface");
  });
});
