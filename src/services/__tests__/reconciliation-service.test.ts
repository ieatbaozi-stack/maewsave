import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";

const mockGetDocumentProxy = vi.fn();
const mockExtractText = vi.fn();
const mockGetServerEnv = vi.fn();
const mockExtractStatementRowsWithAi = vi.fn();

vi.mock("unpdf", () => ({
  getDocumentProxy: (...args: unknown[]) => mockGetDocumentProxy(...args),
  extractText: (...args: unknown[]) => mockExtractText(...args),
}));

vi.mock("@/lib/env", () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

vi.mock("../ai-parser", () => ({
  extractStatementRowsWithAi: (...args: unknown[]) =>
    mockExtractStatementRowsWithAi(...args),
}));

import {
  confirmReconciliation,
  parseStatementForReconciliation,
} from "../reconciliation";

const USER_1 = "user-1";
const WALLET_A = "11111111-1111-4111-8111-111111111111";
const WALLET_B = "22222222-2222-4222-8222-222222222222";
const CAT_EXPENSE = "33333333-3333-4333-8333-333333333333";
const CAT_INCOME = "44444444-4444-4444-8444-444444444444";
const TX_1 = "55555555-5555-4555-8555-555555555555";
const TX_2 = "66666666-6666-4666-8666-666666666666";

function createSelectChain(results: unknown[][]) {
  let callIndex = 0;
  return vi.fn(() => {
    const nextRows = () => results[callIndex++] ?? [];
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(async () => nextRows()),
          orderBy: vi.fn(() => ({
            limit: vi.fn(async () => nextRows()),
          })),
          then: (resolve: (value: unknown[]) => void) => resolve(nextRows()),
        })),
      })),
    };
  });
}

describe("src/services/reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerEnv.mockReturnValue({ GEMINI_API_KEY: undefined });
  });

  it("parses CSV statements without GEMINI_API_KEY and reconciles 1-to-1 against DB pool", async () => {
    const csv = [
      "Date,Description,Debit,Credit",
      "2026-11-25,Coffee House,65.50,",
      "2026-11-27,Online Shop,199.00,",
      "2026-11-28,New Merchant,320.00,",
    ].join("\n");

    const db = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [
          {
            id: TX_1,
            type: "EXPENSE",
            amountSatang: 6_550,
            walletId: WALLET_A,
            toWalletId: null,
            categoryId: CAT_EXPENSE,
            merchant: "Coffee House",
            note: null,
            transactionDate: "2026-11-25",
            source: "MANUAL",
            isReconciled: false,
          },
          {
            id: TX_2,
            type: "EXPENSE",
            amountSatang: 19_900,
            walletId: WALLET_A,
            toWalletId: null,
            categoryId: CAT_EXPENSE,
            merchant: "Online Shop",
            note: null,
            transactionDate: "2026-11-25",
            source: "MANUAL",
            isReconciled: false,
          },
        ],
      ]),
    } as unknown as Database;

    const result = await parseStatementForReconciliation(db, USER_1, {
      walletId: WALLET_A,
      files: [
        {
          name: "statement.csv",
          mimeType: "text/csv",
          bytes: new TextEncoder().encode(csv),
        },
      ],
    });

    expect(result.fileType).toBe("csv");
    expect(result.usedAiFallback).toBe(false);
    expect(result.totalExtractedCount).toBe(3);
    expect(result.dedupRemovedCount).toBe(0);
    expect(result.summary).toEqual({
      matchedCount: 1,
      possibleMatchCount: 1,
      newCount: 1,
    });
    expect(result.items[0]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: TX_1,
      dateDiffDays: 0,
    });
    expect(result.items[1]).toMatchObject({
      status: "POSSIBLE_MATCH",
      matchedTransactionId: TX_2,
      dateDiffDays: 2,
    });
    expect(result.items[2]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
    });
  });

  it("returns 401 PDF_PASSWORD_REQUIRED and INVALID_PDF_PASSWORD for locked PDFs and unlocks with valid password in RAM", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n%encrypted");

    const dbNeedPw = {
      select: createSelectChain([[{ id: WALLET_A, type: "BANK_CASH", isActive: true }]]),
    } as unknown as Database;

    mockGetDocumentProxy.mockRejectedValueOnce(
      Object.assign(new Error("No password given"), {
        name: "PasswordException",
        code: 1,
      }),
    );

    await expect(
      parseStatementForReconciliation(dbNeedPw, USER_1, {
        walletId: WALLET_A,
        files: [
          { name: "locked.pdf", mimeType: "application/pdf", bytes: pdfBytes },
        ],
      }),
    ).rejects.toMatchObject({ code: "PDF_PASSWORD_REQUIRED", status: 401 });

    const dbWrongPw = {
      select: createSelectChain([[{ id: WALLET_A, type: "BANK_CASH", isActive: true }]]),
    } as unknown as Database;

    mockGetDocumentProxy.mockRejectedValueOnce(
      Object.assign(new Error("Incorrect Password"), {
        name: "PasswordException",
        code: 2,
      }),
    );

    await expect(
      parseStatementForReconciliation(dbWrongPw, USER_1, {
        walletId: WALLET_A,
        pdfPassword: "wrong-password",
        files: [
          { name: "locked.pdf", mimeType: "application/pdf", bytes: pdfBytes },
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID_PDF_PASSWORD", status: 401 });

    // Unlocked PDF path
    const cleanupMock = vi.fn(async () => undefined);
    const loadingTaskDestroyMock = vi.fn(async () => undefined);
    mockGetDocumentProxy.mockResolvedValueOnce({
      cleanup: cleanupMock,
      loadingTask: { destroy: loadingTaskDestroyMock },
    });
    mockExtractText.mockResolvedValueOnce({
      totalPages: 1,
      text: "2026-11-25 Coffee House 65.50 THB Statement Row",
    });
    mockExtractStatementRowsWithAi.mockResolvedValueOnce([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 6_550,
        transactionDate: "2026-11-25",
        merchant: "Coffee House",
        note: null,
      },
    ]);

    const dbUnlocked = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [],
        [],
      ]),
    } as unknown as Database;

    const unlockedResult = await parseStatementForReconciliation(
      dbUnlocked,
      USER_1,
      {
        walletId: WALLET_A,
        pdfPassword: "valid-password",
        files: [
          { name: "locked.pdf", mimeType: "application/pdf", bytes: pdfBytes },
        ],
      },
    );

    expect(cleanupMock).toHaveBeenCalledTimes(1);
    expect(loadingTaskDestroyMock).toHaveBeenCalledTimes(1);
    expect(mockExtractStatementRowsWithAi).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "text",
        text: "2026-11-25 Coffee House 65.50 THB Statement Row",
      }),
    );
    expect(unlockedResult.fileType).toBe("pdf");
    expect(unlockedResult.items).toHaveLength(1);
  });

  it("rejects spoofed SVG/mixed uploads with 400 INVALID_FILE_TYPE", async () => {
    const db = {
      select: createSelectChain([[{ id: WALLET_A, type: "BANK_CASH", isActive: true }]]),
    } as unknown as Database;

    await expect(
      parseStatementForReconciliation(db, USER_1, {
        walletId: WALLET_A,
        files: [
          {
            name: "bad.png",
            mimeType: "image/png",
            bytes: new TextEncoder().encode("<svg><script>alert(1)</script></svg>"),
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_TYPE", status: 400 });
  });

  it("accepts WebP and HEIC/HEIF iPhone screenshots for statement reconciliation", async () => {
    const webpBytes = new TextEncoder().encode("RIFF\x24\x00\x00\x00WEBPVP8 ");
    const heicBytes = new Uint8Array(24);
    const view = new DataView(heicBytes.buffer);
    view.setUint32(0, 24, false);
    heicBytes.set(new TextEncoder().encode("ftypheic"), 4);
    heicBytes.set(new TextEncoder().encode("mif1heic"), 16);

    mockExtractStatementRowsWithAi.mockResolvedValueOnce([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 15_000,
        transactionDate: "2026-12-07",
        merchant: "Store X",
        note: null,
      },
    ]);

    const db = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [],
        [],
      ]),
    } as unknown as Database;

    const result = await parseStatementForReconciliation(db, USER_1, {
      walletId: WALLET_A,
      files: [
        { name: "shot1.webp", mimeType: "image/webp", bytes: webpBytes },
        { name: "shot2.heif", mimeType: "image/heif", bytes: heicBytes },
      ],
    });

    expect(result.fileType).toBe("image");
    expect(result.summary.newCount).toBe(1);
    expect(mockExtractStatementRowsWithAi).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "images",
        images: [
          expect.objectContaining({ mimeType: "image/webp", batchIndex: 0 }),
          expect.objectContaining({ mimeType: "image/heif", batchIndex: 1 }),
        ],
      }),
    );
  });

  it("executes confirmReconciliation atomically via db.batch and blocks cross-tenant/mismatched IDs", async () => {
    // Reject cross-tenant LINK transaction
    const dbForeignTx = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [],
      ]),
      batch: vi.fn(),
    } as unknown as Database;

    await expect(
      confirmReconciliation(dbForeignTx, USER_1, {
        walletId: WALLET_A,
        actions: [{ action: "LINK", candidateId: "c1", transactionId: TX_1 }],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(dbForeignTx.batch).not.toHaveBeenCalled();

    // Reject mismatched category type on CREATE
    const dbBadCat = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [{ id: CAT_INCOME, type: "INCOME" }],
      ]),
      batch: vi.fn(),
    } as unknown as Database;

    await expect(
      confirmReconciliation(dbBadCat, USER_1, {
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "c2",
            type: "EXPENSE",
            amountSatang: 5_000,
            toWalletId: null,
            categoryId: CAT_INCOME,
            merchant: "Merchant A",
            note: null,
            transactionDate: "2026-11-25",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Happy path with LINK + CREATE + SKIP via db.batch
    const insertValuesMock = vi.fn(() => "insert-stmt");
    const updateWhereMock = vi.fn(() => "update-stmt");
    const batchMock = vi.fn(async () => [[], []]);

    const dbHappy = {
      select: createSelectChain([
        [{ id: WALLET_A, type: "BANK_CASH", isActive: true }],
        [{ id: TX_1, walletId: WALLET_A, toWalletId: null }],
        [{ id: WALLET_B, isActive: true }],
        [{ id: CAT_EXPENSE, type: "EXPENSE" }],
      ]),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: updateWhereMock,
        })),
      })),
      insert: vi.fn(() => ({
        values: insertValuesMock,
      })),
      batch: batchMock,
    } as unknown as Database;

    const confirmRes = await confirmReconciliation(dbHappy, USER_1, {
      walletId: WALLET_A,
      actions: [
        { action: "LINK", candidateId: "c1", transactionId: TX_1 },
        {
          action: "CREATE",
          candidateId: "c2",
          type: "EXPENSE",
          amountSatang: 12_500,
          toWalletId: null,
          categoryId: CAT_EXPENSE,
          merchant: "Merchant A",
          note: null,
          transactionDate: "2026-11-25",
        },
        {
          action: "CREATE",
          candidateId: "c3",
          type: "TRANSFER",
          amountSatang: 50_000,
          toWalletId: WALLET_B,
          categoryId: null,
          merchant: "Pay Card B",
          note: null,
          transactionDate: "2026-11-26",
        },
        { action: "SKIP", candidateId: "c4" },
      ],
    });

    expect(confirmRes).toEqual({
      linkedCount: 1,
      createdCount: 2,
      skippedCount: 1,
    });
    expect(batchMock).toHaveBeenCalledTimes(1);
    expect(insertValuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: USER_1,
        walletId: WALLET_A,
        source: "STATEMENT",
        isReconciled: true,
        amountSatang: 12_500,
      }),
      expect.objectContaining({
        userId: USER_1,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        source: "STATEMENT",
        isReconciled: true,
        amountSatang: 50_000,
      }),
    ]);
  });

  it("passes CREDIT_CARD walletType to CSV & AI parsers and reconciles inbound bill payments", async () => {
    const csv = [
      "Date,Description,Debit,Credit",
      "2026-11-25,Payment received from Bank A,,5000.00",
      "2026-11-26,Redemption as Cashback,,200.00",
    ].join("\n");

    const dbCsv = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [
          {
            id: TX_1,
            type: "TRANSFER",
            amountSatang: 500_000,
            walletId: WALLET_A,
            toWalletId: WALLET_B,
            categoryId: null,
            merchant: "Pay Card B",
            note: null,
            transactionDate: "2026-11-25",
            source: "MANUAL",
            isReconciled: false,
          },
        ],
      ]),
    } as unknown as Database;

    const csvResult = await parseStatementForReconciliation(dbCsv, USER_1, {
      walletId: WALLET_B,
      files: [
        {
          name: "card.csv",
          mimeType: "text/csv",
          bytes: new TextEncoder().encode(csv),
        },
      ],
    });

    expect(csvResult.items[0]?.candidate).toMatchObject({
      type: "TRANSFER",
      transferDirection: "INBOUND",
      amountSatang: 500_000,
    });
    expect(csvResult.items[0]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: TX_1,
    });
    expect(csvResult.items[1]?.candidate).toMatchObject({
      type: "INCOME",
      amountSatang: 20_000,
    });
    expect(csvResult.items[1]?.status).toBe("NEW");

    // Image / AI path forwards walletType: "CREDIT_CARD"
    const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    mockExtractStatementRowsWithAi.mockResolvedValueOnce([]);
    const dbImg = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [],
      ]),
    } as unknown as Database;

    await parseStatementForReconciliation(dbImg, USER_1, {
      walletId: WALLET_B,
      files: [{ name: "shot.png", mimeType: "image/png", bytes: pngBytes }],
    });

    expect(mockExtractStatementRowsWithAi).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "images",
        walletType: "CREDIT_CARD",
      }),
    );
  });

  it("validates fromWalletId ownership/active state and persists inbound TRANSFER as fromWalletId -> walletId", async () => {
    // Reject foreign/missing fromWalletId
    const dbMissingSource = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [],
      ]),
      batch: vi.fn(),
    } as unknown as Database;

    await expect(
      confirmReconciliation(dbMissingSource, USER_1, {
        walletId: WALLET_B,
        actions: [
          {
            action: "CREATE",
            candidateId: "c-in-1",
            type: "TRANSFER",
            amountSatang: 500_000,
            fromWalletId: WALLET_A,
            toWalletId: null,
            categoryId: null,
            merchant: "Payment received",
            note: null,
            transactionDate: "2026-11-25",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    // Reject archived fromWalletId
    const dbArchivedSource = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [{ id: WALLET_A, isActive: false }],
      ]),
      batch: vi.fn(),
    } as unknown as Database;

    await expect(
      confirmReconciliation(dbArchivedSource, USER_1, {
        walletId: WALLET_B,
        actions: [
          {
            action: "CREATE",
            candidateId: "c-in-2",
            type: "TRANSFER",
            amountSatang: 500_000,
            fromWalletId: WALLET_A,
            toWalletId: null,
            categoryId: null,
            merchant: "Payment received",
            note: null,
            transactionDate: "2026-11-25",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Happy path: inbound TRANSFER writes walletId = fromWalletId, toWalletId = input.walletId
    const insertValuesMock = vi.fn(() => "insert-stmt");
    const batchMock = vi.fn(async () => [[]]);
    const dbHappyInbound = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [{ id: WALLET_A, isActive: true }],
      ]),
      insert: vi.fn(() => ({ values: insertValuesMock })),
      batch: batchMock,
    } as unknown as Database;

    const res = await confirmReconciliation(dbHappyInbound, USER_1, {
      walletId: WALLET_B,
      actions: [
        {
          action: "CREATE",
          candidateId: "c-in-3",
          type: "TRANSFER",
          amountSatang: 500_000,
          fromWalletId: WALLET_A,
          toWalletId: null,
          categoryId: null,
          merchant: "Payment received",
          note: "Bill payment",
          transactionDate: "2026-11-25",
        },
      ],
    });

    expect(res).toEqual({ linkedCount: 0, createdCount: 1, skippedCount: 0 });
    expect(batchMock).toHaveBeenCalledTimes(1);
    expect(insertValuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: USER_1,
        type: "TRANSFER",
        amountSatang: 500_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        categoryId: null,
        merchant: "Payment received",
        note: "Bill payment",
        source: "STATEMENT",
        isReconciled: true,
      }),
    ]);
  });

  it("validates REFUND CREATE actions against EXPENSE categories only and parses CREDIT_CARD CSV refunds as REFUND", async () => {
    const csv = [
      "Date,Description,Debit,Credit",
      "2026-11-26,Merchant Refund,,400.00",
    ].join("\n");

    const dbParse = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [],
      ]),
    } as unknown as Database;

    const parseRes = await parseStatementForReconciliation(dbParse, USER_1, {
      walletId: WALLET_B,
      files: [
        {
          name: "card.csv",
          mimeType: "text/csv",
          bytes: new TextEncoder().encode(csv),
        },
      ],
    });
    expect(parseRes.items[0]?.candidate).toMatchObject({
      type: "REFUND",
      amountSatang: 40_000,
      merchant: "Merchant Refund",
    });

    // Reject INCOME category on REFUND CREATE
    const dbBadCat = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [{ id: CAT_INCOME, type: "INCOME" }],
      ]),
      batch: vi.fn(),
    } as unknown as Database;

    await expect(
      confirmReconciliation(dbBadCat, USER_1, {
        walletId: WALLET_B,
        actions: [
          {
            action: "CREATE",
            candidateId: "c-refund-bad",
            type: "REFUND",
            amountSatang: 40_000,
            toWalletId: null,
            categoryId: CAT_INCOME,
            merchant: "Merchant Refund",
            note: null,
            transactionDate: "2026-11-26",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
    expect(dbBadCat.batch).not.toHaveBeenCalled();

    // Allow EXPENSE category on REFUND CREATE
    const insertValuesMock = vi.fn(() => "insert-stmt");
    const batchMock = vi.fn(async () => [[]]);
    const dbGoodRefund = {
      select: createSelectChain([
        [{ id: WALLET_B, type: "CREDIT_CARD", isActive: true }],
        [{ id: CAT_EXPENSE, type: "EXPENSE" }],
      ]),
      insert: vi.fn(() => ({ values: insertValuesMock })),
      batch: batchMock,
    } as unknown as Database;

    const confirmRes = await confirmReconciliation(dbGoodRefund, USER_1, {
      walletId: WALLET_B,
      actions: [
        {
          action: "CREATE",
          candidateId: "c-refund-ok",
          type: "REFUND",
          amountSatang: 40_000,
          toWalletId: null,
          categoryId: CAT_EXPENSE,
          merchant: "Merchant Refund",
          note: null,
          transactionDate: "2026-11-26",
        },
      ],
    });

    expect(confirmRes).toEqual({ linkedCount: 0, createdCount: 1, skippedCount: 0 });
    expect(insertValuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: USER_1,
        type: "REFUND",
        amountSatang: 40_000,
        walletId: WALLET_B,
        toWalletId: null,
        categoryId: CAT_EXPENSE,
        source: "STATEMENT",
        isReconciled: true,
      }),
    ]);
  });
});
