import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";

const mockGetServerEnv = vi.fn();

vi.mock("@/lib/env", () => ({
  getServerEnv: () => mockGetServerEnv(),
}));
import {
  createCategory,
  deleteCategory,
  MAX_CATEGORIES_PER_USER,
  seedStarterCategories,
} from "../categories";
import { getSettingsOverview } from "../settings";
import {
  createTransaction,
  deleteTransaction,
  getLedgerOverview,
  updateTransaction,
} from "../transactions";
import {
  createWallet,
  deleteWallet,
  FinanceServiceError,
  MAX_WALLETS_PER_USER,
  updateWallet,
} from "../wallets";

const USER_1 = "user-1";
const WALLET_A = "11111111-1111-4111-8111-111111111111";
const WALLET_B = "22222222-2222-4222-8222-222222222222";
const WALLET_C = "55555555-5555-4555-8555-555555555555";
const CAT_INCOME = "33333333-3333-4333-8333-333333333333";
const CAT_EXPENSE = "66666666-6666-4666-8666-666666666666";
const TX_1 = "44444444-4444-4444-8444-444444444444";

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
          groupBy: vi.fn(async () => nextRows()),
          then: (resolve: (value: unknown[]) => void) => resolve(nextRows()),
        })),
      })),
    };
  });
}

describe("finance services tenant isolation, caps & invariants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerEnv.mockImplementation(() => {
      throw new Error("env not configured in unit test");
    });
  });

  it("enforces MAX_WALLETS_PER_USER cap on createWallet (409 LIMIT_REACHED)", async () => {
    const db = {
      select: createSelectChain([[{ total: MAX_WALLETS_PER_USER }]]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createWallet(db, USER_1, {
        alias: "Wallet Overflow",
        type: "BANK_CASH",
        statementDay: null,
        dueDay: null,
        initialBalanceSatang: 0,
      }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED", status: 409 });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("blocks deleting a wallet that still has transactions (409 IN_USE)", async () => {
    const db = {
      select: createSelectChain([
        [{ id: WALLET_A }],
        [{ id: TX_1 }],
        [],
      ]),
      delete: vi.fn(),
    } as unknown as Database;

    await expect(deleteWallet(db, USER_1, WALLET_A)).rejects.toMatchObject({
      code: "IN_USE",
      status: 409,
    });
    expect(db.delete).not.toHaveBeenCalled();
  });

  it("maps concurrent PG 23503 FK violations in deleteWallet to 409 IN_USE", async () => {
    const db = {
      select: createSelectChain([[{ id: WALLET_A }], [], []]),
      delete: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi.fn(async () => {
            throw Object.assign(new Error("fk violation"), { code: "23503" });
          }),
        })),
      })),
    } as unknown as Database;

    await expect(deleteWallet(db, USER_1, WALLET_A)).rejects.toMatchObject({
      code: "IN_USE",
      status: 409,
    });
  });

  it("returns 404 when updating another user's wallet", async () => {
    const db = {
      select: createSelectChain([[]]),
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateWallet(db, USER_1, WALLET_A, { alias: "Hijacked" }),
    ).rejects.toBeInstanceOf(FinanceServiceError);
  });

  it("enforces MAX_CATEGORIES_PER_USER cap and maps PG 23505 to 409 CONFLICT", async () => {
    const cappedDb = {
      select: createSelectChain([[{ total: MAX_CATEGORIES_PER_USER }]]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createCategory(cappedDb, USER_1, {
        name: "Food",
        type: "EXPENSE",
        icon: "utensils",
      }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED", status: 409 });

    const duplicateDb = {
      select: createSelectChain([[{ total: 2 }]]),
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          returning: vi.fn(async () => {
            throw Object.assign(new Error("dup"), { cause: { code: "23505" } });
          }),
        })),
      })),
    } as unknown as Database;

    await expect(
      createCategory(duplicateDb, USER_1, {
        name: "Food",
        type: "EXPENSE",
        icon: "utensils",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
  });

  it("seeds all 13 starter categories idempotently in EN and TH with ON CONFLICT DO NOTHING", async () => {
    const onConflictDoNothing = vi.fn(async () => undefined);
    const valuesMock = vi.fn(() => ({ onConflictDoNothing }));
    const db = {
      select: createSelectChain([[], [], [], []]),
      insert: vi.fn(() => ({
        values: valuesMock,
      })),
    } as unknown as Database;

    await seedStarterCategories(db, USER_1, "en");
    await seedStarterCategories(db, USER_1, "th");

    expect(onConflictDoNothing).toHaveBeenCalledTimes(2);

    const enSeeded = (valuesMock.mock.calls[0] as unknown as [Array<{ name: string; type: string; icon: string }>])[0];
    const thSeeded = (valuesMock.mock.calls[1] as unknown as [Array<{ name: string; type: string; icon: string }>])[0];

    expect(enSeeded).toHaveLength(13);
    expect(enSeeded.filter((c) => c.type === "EXPENSE")).toHaveLength(11);
    expect(enSeeded.filter((c) => c.type === "INCOME")).toHaveLength(2);
    expect(enSeeded.map((c) => c.name)).toEqual([
      "Food & Drink",
      "Coffee & Snacks",
      "Transport & Auto",
      "Shopping",
      "Housing & Utilities",
      "Health",
      "Subscriptions & Fun",
      "Pets",
      "Maintenance & Gear",
      "Donations & Gifts",
      "Savings & Investment",
      "Salary",
      "Other Income & Cashback",
    ]);

    expect(thSeeded).toHaveLength(13);
    expect(thSeeded.map((c) => c.name)).toEqual([
      "อาหารและเครื่องดื่ม",
      "กาแฟและของว่าง",
      "เดินทางและรถ",
      "ช้อปปิ้ง",
      "ที่พักและสาธารณูปโภค",
      "สุขภาพ",
      "ความบันเทิงและสมาชิก",
      "สัตว์เลี้ยง",
      "ซ่อมบำรุงและอุปกรณ์",
      "ทำบุญและของขวัญ",
      "ออมและลงทุน",
      "เงินเดือน",
      "รายได้เสริมและคืนเงิน",
    ]);
  });

  it("executes category cleanup + deletion atomically via db.batch", async () => {
    const batch = vi.fn(async () => [undefined, undefined, [{ id: CAT_INCOME }]]);
    const db = {
      select: createSelectChain([[{ id: CAT_INCOME }]]),
      update: vi.fn(() => ({
        set: vi.fn(() => ({ where: vi.fn(() => "update-stmt") })),
      })),
      delete: vi.fn(() => ({
        where: vi.fn(() => ({ returning: vi.fn(() => "delete-stmt") })),
      })),
      batch,
    } as unknown as Database;

    const result = await deleteCategory(db, USER_1, CAT_INCOME);
    expect(result).toEqual({ id: CAT_INCOME });
    expect(batch).toHaveBeenCalledTimes(1);
  });

  it("rejects creating a transaction on an archived wallet (400) via db.batch", async () => {
    const batch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const db = {
      select: createSelectChain([[{ id: WALLET_A, isActive: false }]]),
      batch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(db, USER_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: null,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Cannot use an archived wallet",
      status: 400,
    });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0]).toHaveLength(1);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects transfer with missing or identical destination wallet BEFORE any DB call", async () => {
    const db = {
      select: vi.fn(),
      batch: vi.fn(),
      insert: vi.fn(),
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(db, USER_1, {
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_A,
        categoryId: null,
        merchant: "Self Transfer",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Transfer requires a distinct destination wallet",
      status: 400,
    });

    await expect(
      updateTransaction(db, USER_1, TX_1, {
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: null,
        merchant: "Missing Dest",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Transfer requires a distinct destination wallet",
      status: 400,
    });

    expect(db.select).not.toHaveBeenCalled();
    expect(db.batch).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("rejects mismatched category type on expense creation (400) in 1 db.batch call", async () => {
    const batch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const db = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [{ id: CAT_INCOME, type: "INCOME" }],
      ]),
      batch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(db, USER_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: CAT_INCOME,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Category type does not match transaction type",
      status: 400,
    });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0]).toHaveLength(2);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant wallet or category on createTransaction (404) in 1 db.batch call", async () => {
    const walletBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const missingWalletDb = {
      select: createSelectChain([[], [{ id: CAT_EXPENSE, type: "EXPENSE" }]]),
      batch: walletBatch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(missingWalletDb, USER_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: CAT_EXPENSE,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Wallet not found",
      status: 404,
    });
    expect(walletBatch).toHaveBeenCalledTimes(1);
    expect(walletBatch.mock.calls[0]?.[0]).toHaveLength(2);

    const categoryBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const missingCategoryDb = {
      select: createSelectChain([[{ id: WALLET_A, isActive: true }], []]),
      batch: categoryBatch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(missingCategoryDb, USER_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: CAT_EXPENSE,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Category not found",
      status: 404,
    });
    expect(categoryBatch).toHaveBeenCalledTimes(1);
    expect(categoryBatch.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("rejects transfer when destination wallet belongs to another user (404) or is archived (400)", async () => {
    const batch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const db = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [],
      ]),
      batch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(db, USER_1, {
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        categoryId: null,
        merchant: "Pay Card",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Wallet not found",
      status: 404,
    });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0]).toHaveLength(2);

    const archivedDestBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const archivedDestDb = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [{ id: WALLET_B, isActive: false }],
      ]),
      batch: archivedDestBatch,
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(archivedDestDb, USER_1, {
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        categoryId: null,
        merchant: "Pay Card",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Cannot use an archived wallet",
      status: 400,
    });
    expect(archivedDestBatch).toHaveBeenCalledTimes(1);
    expect(archivedDestBatch.mock.calls[0]?.[0]).toHaveLength(2);
  });

  it("rejects updateTransaction when transaction belongs to another user (404) in 1 db.batch call", async () => {
    const batch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const db = {
      select: createSelectChain([[], [{ id: WALLET_A, isActive: false }]]),
      batch,
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateTransaction(db, USER_1, TX_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: null,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Transaction not found",
      status: 404,
    });
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch.mock.calls[0]?.[0]).toHaveLength(2);
    expect(db.update).not.toHaveBeenCalled();
  });

  it("batches updateTransaction ownership checks, allows existing archived wallets, and rejects switching to a different archived wallet or mismatched category", async () => {
    const now = new Date("2026-11-25T00:00:00.000Z");
    const allowExistingBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const allowExistingDb = {
      select: createSelectChain([
        [{ id: TX_1, walletId: WALLET_A, toWalletId: WALLET_B }],
        [{ id: WALLET_A, isActive: false }],
        [{ id: WALLET_B, isActive: false }],
      ]),
      batch: allowExistingBatch,
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => [
              {
                id: TX_1,
                userId: USER_1,
                type: "TRANSFER",
                amountSatang: 12_000,
                walletId: WALLET_A,
                toWalletId: WALLET_B,
                categoryId: null,
                merchant: "Pay Card",
                note: "Adjusted",
                transactionDate: "2026-11-25",
                source: "MANUAL",
                isReconciled: false,
                recurringRuleId: null,
                createdAt: now,
                updatedAt: now,
              },
            ]),
          })),
        })),
      })),
    } as unknown as Database;

    const updatedTransfer = await updateTransaction(allowExistingDb, USER_1, TX_1, {
      type: "TRANSFER",
      amountSatang: 12_000,
      walletId: WALLET_A,
      toWalletId: WALLET_B,
      categoryId: null,
      merchant: "Pay Card",
      note: "Adjusted",
      transactionDate: "2026-11-25",
    });
    expect(updatedTransfer.amountSatang).toBe(12_000);
    expect(allowExistingBatch).toHaveBeenCalledTimes(1);
    expect(allowExistingBatch.mock.calls[0]?.[0]).toHaveLength(3);

    const switchArchivedBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const switchArchivedDb = {
      select: createSelectChain([
        [{ id: TX_1, walletId: WALLET_A, toWalletId: WALLET_B }],
        [{ id: WALLET_A, isActive: true }],
        [{ id: WALLET_C, isActive: false }],
      ]),
      batch: switchArchivedBatch,
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateTransaction(switchArchivedDb, USER_1, TX_1, {
        type: "TRANSFER",
        amountSatang: 12_000,
        walletId: WALLET_A,
        toWalletId: WALLET_C,
        categoryId: null,
        merchant: "Pay Card",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Cannot use an archived wallet",
      status: 400,
    });
    expect(switchArchivedBatch).toHaveBeenCalledTimes(1);
    expect(switchArchivedBatch.mock.calls[0]?.[0]).toHaveLength(3);
    expect(switchArchivedDb.update).not.toHaveBeenCalled();

    const mismatchCatBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const mismatchCatDb = {
      select: createSelectChain([
        [{ id: TX_1, walletId: WALLET_A, toWalletId: null }],
        [{ id: WALLET_A, isActive: true }],
        [{ id: CAT_INCOME, type: "INCOME" }],
      ]),
      batch: mismatchCatBatch,
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateTransaction(mismatchCatDb, USER_1, TX_1, {
        type: "EXPENSE",
        amountSatang: 5000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: CAT_INCOME,
        merchant: "Cafe",
        note: null,
        transactionDate: "2026-11-25",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Category type does not match transaction type",
      status: 400,
    });
    expect(mismatchCatBatch).toHaveBeenCalledTimes(1);
    expect(mismatchCatBatch.mock.calls[0]?.[0]).toHaveLength(3);
    expect(mismatchCatDb.update).not.toHaveBeenCalled();
  });

  it("computes SQL-aggregated overview balances and credit card cycles without full-table scan", async () => {
    const now = new Date("2026-11-01T00:00:00.000Z");
    const db = {
      select: createSelectChain([
        // 1. listWallets
        [
          {
            id: WALLET_A,
            userId: USER_1,
            alias: "Bank A",
            type: "BANK_CASH",
            statementDay: null,
            dueDay: null,
            initialBalanceSatang: 1_000_000,
            isActive: true,
            createdAt: now,
          },
          {
            id: WALLET_B,
            userId: USER_1,
            alias: "Card A",
            type: "CREDIT_CARD",
            statementDay: 15,
            dueDay: 5,
            initialBalanceSatang: 0,
            isActive: true,
            createdAt: now,
          },
        ],
        // 2. listCategories
        [],
        // 3. listTransactions (month)
        [],
        // 4. monthAggRows
        [
          { type: "EXPENSE", total: "50000" },
          { type: "TRANSFER", total: "50000" },
        ],
        // 5. walletDirectAggRows
        [
          { walletId: WALLET_B, type: "EXPENSE", total: "50000" },
          { walletId: WALLET_A, type: "TRANSFER", total: "50000" },
        ],
        // 6. walletIncomingTransferAggRows
        [{ toWalletId: WALLET_B, total: "50000" }],
        // 7. active MANUAL_PAY recurring rules
        [],
        // 8. previousMonthAggRows (2026-10)
        [
          { type: "INCOME", total: "100000" },
          { type: "EXPENSE", total: "80000" },
          { type: "REFUND", total: "10000" },
          { type: "TRANSFER", total: "25000" },
        ],
        // 9. bounded credit card cycle rows
        [
          {
            type: "EXPENSE",
            amountSatang: 50_000,
            walletId: WALLET_B,
            toWalletId: null,
            transactionDate: "2026-11-20",
          },
          {
            type: "TRANSFER",
            amountSatang: 50_000,
            walletId: WALLET_A,
            toWalletId: WALLET_B,
            transactionDate: "2026-11-25",
          },
        ],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    const overview = await getLedgerOverview(db, USER_1, {
      month: "2026-11",
      referenceDateIso: "2026-11-25",
    });

    expect(overview.monthlyTotals).toEqual({
      incomeSatang: 0,
      expenseSatang: 50_000,
      transferSatang: 50_000,
      netCashFlowSatang: -50_000,
    });
    expect(overview.previousMonthlyTotals).toEqual({
      incomeSatang: 100_000,
      expenseSatang: 70_000, // 80_000 - 10_000 REFUND
      transferSatang: 25_000,
      netCashFlowSatang: 30_000,
    });
    expect(overview.walletBalances[WALLET_A]).toBe(950_000);
    expect(overview.walletBalances[WALLET_B]).toBe(0);
    expect(overview.creditCardSummaries[0]?.currentCycleSpendSatang).toBe(50_000);
    expect(overview.creditCardSummaries[0]?.outstandingBalanceSatang).toBe(0);
    expect(overview.wallets.map((w) => w.id)).toEqual([WALLET_A, WALLET_B]);
    expect(overview.wallets[0]?.createdAt).toBe(now.toISOString());

    // 8 parallel reads (including previousMonthAggRows) collapse into ONE Neon HTTP batch;
    // only the dependent card-cycle read is separate.
    expect(overview.upcomingManualBills).toEqual([]);
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.batch).mock.calls[0]?.[0]).toHaveLength(8);
    expect(db.select).toHaveBeenCalledTimes(9);
  });

  it("skips the credit-card cycle round-trip when no active credit cards exist", async () => {
    const now = new Date("2026-11-01T00:00:00.000Z");
    const db = {
      select: createSelectChain([
        [
          {
            id: WALLET_A,
            userId: USER_1,
            alias: "Bank A",
            type: "BANK_CASH",
            statementDay: null,
            dueDay: null,
            initialBalanceSatang: 9_007_199_254_740_000,
            isActive: true,
            createdAt: now,
          },
        ],
        [],
        [],
        [{ type: "INCOME", total: "991" }],
        [{ walletId: WALLET_A, type: "INCOME", total: "991" }],
        [],
        [],
        // 8. previousMonthAggRows
        [{ type: "EXPENSE", total: "42000" }],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    const overview = await getLedgerOverview(db, USER_1, {
      month: "2026-11",
      referenceDateIso: "2026-11-25",
    });

    // BIGINT satang precision preserved near Number.MAX_SAFE_INTEGER
    expect(overview.walletBalances[WALLET_A]).toBe(9_007_199_254_740_991);
    expect(overview.monthlyTotals.incomeSatang).toBe(991);
    expect(overview.previousMonthlyTotals).toEqual({
      incomeSatang: 0,
      expenseSatang: 42_000,
      transferSatang: 0,
      netCashFlowSatang: -42_000,
    });
    expect(overview.creditCardSummaries).toEqual([]);
    expect(overview.upcomingManualBills).toEqual([]);
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.batch).mock.calls[0]?.[0]).toHaveLength(8);
    expect(db.select).toHaveBeenCalledTimes(8);
  });

  it("returns previousMonthlyTotals: null and runs the 7-query batch at the MIN_FINANCE_YEAR (1900-01) boundary", async () => {
    const now = new Date("1900-01-15T00:00:00.000Z");
    const db = {
      select: createSelectChain([
        [
          {
            id: WALLET_A,
            userId: USER_1,
            alias: "Bank A",
            type: "BANK_CASH",
            statementDay: null,
            dueDay: null,
            initialBalanceSatang: 50_000,
            isActive: true,
            createdAt: now,
          },
        ],
        [],
        [],
        [{ type: "EXPENSE", total: "12500" }],
        [{ walletId: WALLET_A, type: "EXPENSE", total: "12500" }],
        [],
        [],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    const overview = await getLedgerOverview(db, USER_1, {
      month: "1900-01",
      referenceDateIso: "1900-01-15",
    });

    expect(overview.monthlyTotals).toEqual({
      incomeSatang: 0,
      expenseSatang: 12_500,
      transferSatang: 0,
      netCashFlowSatang: -12_500,
    });
    expect(overview.previousMonthlyTotals).toBeNull();
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.batch).mock.calls[0]?.[0]).toHaveLength(7);
    expect(db.select).toHaveBeenCalledTimes(7);
  });

  it("getSettingsOverview batches super admin, wallets, categories, and push status into ONE round-trip", async () => {
    const now = new Date("2026-11-01T00:00:00.000Z");
    const walletRow = {
      id: WALLET_A,
      userId: USER_1,
      alias: "Bank A",
      type: "BANK_CASH",
      statementDay: null,
      dueDay: null,
      initialBalanceSatang: 6550,
      isActive: false,
      createdAt: now,
    };
    const categoryRow = {
      id: CAT_INCOME,
      userId: USER_1,
      name: "Salary",
      type: "INCOME",
      icon: "briefcase",
      createdAt: now,
    };

    mockGetServerEnv.mockReturnValueOnce({
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "test-vapid-public-key",
      VAPID_PRIVATE_KEY: "test-vapid-private-key",
      VAPID_SUBJECT: "mailto:security@example.test",
    });

    const adminDb = {
      select: createSelectChain([
        [{ userId: USER_1 }],
        [walletRow],
        [categoryRow],
        [{ total: 2 }],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    await expect(getSettingsOverview(adminDb, USER_1)).resolves.toEqual({
      isSuperAdmin: true,
      wallets: [
        {
          id: WALLET_A,
          alias: "Bank A",
          type: "BANK_CASH",
          statementDay: null,
          dueDay: null,
          initialBalanceSatang: 6550,
          isActive: false,
          createdAt: now.toISOString(),
        },
      ],
      categories: [
        {
          id: CAT_INCOME,
          name: "Salary",
          type: "INCOME",
          icon: "briefcase",
          createdAt: now.toISOString(),
        },
      ],
      pushStatus: {
        configured: true,
        vapidPublicKey: "test-vapid-public-key",
        subscriptionCount: 2,
        hasSubscription: true,
      },
    });
    expect(adminDb.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(adminDb.batch).mock.calls[0]?.[0]).toHaveLength(4);
    expect(adminDb.select).toHaveBeenCalledTimes(4);

    const memberDb = {
      select: createSelectChain([[], [], [], [{ total: 0 }]]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    await expect(getSettingsOverview(memberDb, USER_1)).resolves.toEqual({
      isSuperAdmin: false,
      wallets: [],
      categories: [],
      pushStatus: {
        configured: false,
        vapidPublicKey: null,
        subscriptionCount: 0,
        hasSubscription: false,
      },
    });
    expect(memberDb.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(memberDb.batch).mock.calls[0]?.[0]).toHaveLength(4);
  });

  it("returns 404 when deleting a non-existent or cross-tenant transaction", async () => {
    const db = {
      delete: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi.fn(async () => []),
        })),
      })),
    } as unknown as Database;

    await expect(deleteTransaction(db, USER_1, TX_1)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("persists provided AI_TEXT/AI_SLIP source on createTransaction and defaults to MANUAL", async () => {
    const now = new Date("2026-11-25T00:00:00.000Z");
    const valuesMock = vi.fn((vals: Record<string, unknown>) => ({
      returning: vi.fn(async () => [
        {
          id: TX_1,
          userId: USER_1,
          type: "EXPENSE",
          amountSatang: 6550,
          walletId: WALLET_A,
          toWalletId: null,
          categoryId: null,
          merchant: "Cafe",
          note: null,
          transactionDate: "2026-11-25",
          source: vals.source,
          isReconciled: false,
          recurringRuleId: null,
          createdAt: now,
          updatedAt: now,
        },
      ]),
    }));

    const db = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [{ id: WALLET_A, isActive: true }],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
      insert: vi.fn(() => ({ values: valuesMock })),
    } as unknown as Database;

    const aiTx = await createTransaction(db, USER_1, {
      type: "EXPENSE",
      amountSatang: 6550,
      walletId: WALLET_A,
      toWalletId: null,
      categoryId: null,
      merchant: "Cafe",
      note: null,
      transactionDate: "2026-11-25",
      source: "AI_TEXT",
    });
    expect(aiTx.source).toBe("AI_TEXT");

    const manualTx = await createTransaction(db, USER_1, {
      type: "EXPENSE",
      amountSatang: 6550,
      walletId: WALLET_A,
      toWalletId: null,
      categoryId: null,
      merchant: "Cafe",
      note: null,
      transactionDate: "2026-11-25",
    });
    expect(manualTx.source).toBe("MANUAL");
    expect(db.batch).toHaveBeenCalledTimes(2);
  });

  it("validates REFUND transactions against EXPENSE categories only and computes SQL overview balances/totals for REFUND", async () => {
    const now = new Date("2026-12-07T00:00:00.000Z");

    // 1. REFUND with EXPENSE category succeeds
    const refundBatch = vi.fn(async (queries: unknown[]) => Promise.all(queries));
    const refundDb = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [{ id: CAT_EXPENSE, type: "EXPENSE" }],
      ]),
      batch: refundBatch,
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          returning: vi.fn(async () => [
            {
              id: TX_1,
              userId: USER_1,
              type: "REFUND",
              amountSatang: 25_000,
              walletId: WALLET_A,
              toWalletId: null,
              categoryId: CAT_EXPENSE,
              merchant: "Friend Split Payback",
              note: null,
              transactionDate: "2026-12-07",
              source: "MANUAL",
              isReconciled: false,
              recurringRuleId: null,
              createdAt: now,
              updatedAt: now,
            },
          ]),
        })),
      })),
    } as unknown as Database;

    const createdRefund = await createTransaction(refundDb, USER_1, {
      type: "REFUND",
      amountSatang: 25_000,
      walletId: WALLET_A,
      toWalletId: null,
      categoryId: CAT_EXPENSE,
      merchant: "Friend Split Payback",
      note: null,
      transactionDate: "2026-12-07",
    });
    expect(createdRefund.type).toBe("REFUND");
    expect(createdRefund.categoryId).toBe(CAT_EXPENSE);

    // 2. REFUND with INCOME category rejected (400 VALIDATION_ERROR)
    const badCatDb = {
      select: createSelectChain([
        [{ id: WALLET_A, isActive: true }],
        [{ id: CAT_INCOME, type: "INCOME" }],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createTransaction(badCatDb, USER_1, {
        type: "REFUND",
        amountSatang: 25_000,
        walletId: WALLET_A,
        toWalletId: null,
        categoryId: CAT_INCOME,
        merchant: "Invalid Income Category",
        note: null,
        transactionDate: "2026-12-07",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Category type does not match transaction type",
      status: 400,
    });
    expect(badCatDb.insert).not.toHaveBeenCalled();

    // 3. getLedgerOverview aggregates REFUND across SQL monthAggRows, walletDirectAggRows, and card cycle
    const overviewDb = {
      select: createSelectChain([
        [
          {
            id: WALLET_A,
            userId: USER_1,
            alias: "Bank A",
            type: "BANK_CASH",
            statementDay: null,
            dueDay: null,
            initialBalanceSatang: 100_000,
            isActive: true,
            createdAt: now,
          },
          {
            id: WALLET_B,
            userId: USER_1,
            alias: "Card A",
            type: "CREDIT_CARD",
            statementDay: 15,
            dueDay: 5,
            initialBalanceSatang: 0,
            isActive: true,
            createdAt: now,
          },
        ],
        [],
        [],
        // monthAggRows
        [
          { type: "INCOME", total: "300000" },
          { type: "EXPENSE", total: "120000" },
          { type: "REFUND", total: "45000" },
        ],
        // walletDirectAggRows
        [
          { walletId: WALLET_A, type: "EXPENSE", total: "40000" },
          { walletId: WALLET_A, type: "REFUND", total: "15000" },
          { walletId: WALLET_B, type: "EXPENSE", total: "80000" },
          { walletId: WALLET_B, type: "REFUND", total: "30000" },
        ],
        // walletIncomingTransferAggRows
        [],
        // recurringRules
        [],
        // previousMonthAggRows (with REFUND netting)
        [
          { type: "EXPENSE", total: "60000" },
          { type: "REFUND", total: "20000" },
        ],
        // credit card cycle rows
        [
          {
            type: "EXPENSE",
            amountSatang: 80_000,
            walletId: WALLET_B,
            toWalletId: null,
            transactionDate: "2026-11-20",
          },
          {
            type: "REFUND",
            amountSatang: 30_000,
            walletId: WALLET_B,
            toWalletId: null,
            transactionDate: "2026-11-22",
          },
        ],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    const overview = await getLedgerOverview(overviewDb, USER_1, {
      month: "2026-11",
      referenceDateIso: "2026-11-25",
    });

    expect(overview.monthlyTotals).toEqual({
      incomeSatang: 300_000,
      expenseSatang: 75_000,
      transferSatang: 0,
      netCashFlowSatang: 225_000,
    });
    expect(overview.previousMonthlyTotals).toEqual({
      incomeSatang: 0,
      expenseSatang: 40_000, // 60_000 - 20_000 REFUND
      transferSatang: 0,
      netCashFlowSatang: -40_000,
    });
    expect(overviewDb.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(overviewDb.batch).mock.calls[0]?.[0]).toHaveLength(8);
    expect(overview.walletBalances[WALLET_A]).toBe(75_000); // 100k - 40k + 15k
    expect(overview.walletBalances[WALLET_B]).toBe(50_000); // 80k - 30k owed
    expect(overview.creditCardSummaries[0]?.currentCycleSpendSatang).toBe(50_000);
    expect(overview.creditCardSummaries[0]?.outstandingBalanceSatang).toBe(50_000);
  });
});
