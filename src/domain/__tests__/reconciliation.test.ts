import { describe, expect, it } from "vitest";
import type {
  ReconcileMatchedTransactionSummary,
  StatementCandidateRow,
} from "../ledger-types";
import {
  deduplicateStatementRows,
  reconcileStatementEntries,
} from "../reconciliation";

const WALLET_A = "11111111-1111-4111-8111-111111111111";
const WALLET_B = "22222222-2222-4222-8222-222222222222";

function makeRow(
  overrides: Partial<StatementCandidateRow> & {
    rowIndex: number;
    amountSatang: number;
    transactionDate: string;
    merchant: string;
  },
): StatementCandidateRow {
  return {
    batchIndex: 0,
    type: "EXPENSE",
    note: null,
    ...overrides,
  };
}

function makeDbTx(
  overrides: Partial<ReconcileMatchedTransactionSummary> & {
    id: string;
    amountSatang: number;
    transactionDate: string;
    merchant: string;
  },
): ReconcileMatchedTransactionSummary {
  return {
    type: "EXPENSE",
    walletId: WALLET_A,
    toWalletId: null,
    categoryId: null,
    note: null,
    source: "MANUAL",
    isReconciled: false,
    ...overrides,
  };
}

describe("src/domain/reconciliation", () => {
  it("deduplicates overlapping screenshot rows across distinct batchIndex while keeping genuine same-batch duplicates", () => {
    const rows: StatementCandidateRow[] = [
      // Batch 0: two genuine same-day transit rides of equal amount + 1 overlapping coffee
      makeRow({
        rowIndex: 0,
        batchIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
      makeRow({
        rowIndex: 1,
        batchIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
      makeRow({
        rowIndex: 2,
        batchIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 6_500,
        merchant: "Coffee House",
      }),
      // Batch 1: overlaps Coffee House (same date/amount/type + token overlap) + 1 new item
      makeRow({
        rowIndex: 0,
        batchIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 6_500,
        merchant: "Coffee House Branch 2",
      }),
      makeRow({
        rowIndex: 1,
        batchIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 6_500,
        merchant: "Bakery Shop",
      }),
      makeRow({
        rowIndex: 2,
        batchIndex: 1,
        transactionDate: "2026-11-26",
        amountSatang: 12_000,
        merchant: "Bookstore A",
      }),
    ];

    const dedup = deduplicateStatementRows(rows);
    expect(dedup.dedupRemovedCount).toBe(1);
    expect(dedup.rows).toHaveLength(5);
    expect(dedup.rows.map((r) => r.merchant)).toEqual([
      "Metro Transit",
      "Metro Transit",
      "Coffee House",
      "Bakery Shop",
      "Bookstore A",
    ]);
  });

  it("matches 1-to-1 within ±3 days without double-claiming a single DB transaction", () => {
    const rows: StatementCandidateRow[] = [
      // Two identical same-day rides on statement, but only ONE exists in DB
      makeRow({
        rowIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
      makeRow({
        rowIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
      // Posting date shifted +2 days from DB transaction date
      makeRow({
        rowIndex: 2,
        transactionDate: "2026-11-27",
        amountSatang: 19_900,
        merchant: "Online Store A",
      }),
      // Out of ±3 day window (+4 days) -> NEW
      makeRow({
        rowIndex: 3,
        transactionDate: "2026-11-29",
        amountSatang: 8_800,
        merchant: "Pharmacy A",
      }),
    ];

    const dbTxs: ReconcileMatchedTransactionSummary[] = [
      makeDbTx({
        id: "tx-metro-1",
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
      makeDbTx({
        id: "tx-online-1",
        transactionDate: "2026-11-25",
        amountSatang: 19_900,
        merchant: "Online Store A",
      }),
      makeDbTx({
        id: "tx-pharmacy-too-old",
        transactionDate: "2026-11-25",
        amountSatang: 8_800,
        merchant: "Pharmacy A",
      }),
      // Different wallet must be ignored
      makeDbTx({
        id: "tx-other-wallet",
        walletId: WALLET_B,
        transactionDate: "2026-11-25",
        amountSatang: 4_500,
        merchant: "Metro Transit",
      }),
    ];

    const items = reconcileStatementEntries(rows, dbTxs, { walletId: WALLET_A });
    expect(items).toHaveLength(4);

    expect(items[0]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: "tx-metro-1",
      dateDiffDays: 0,
    });
    expect(items[1]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
      dateDiffDays: null,
    });
    expect(items[2]).toMatchObject({
      status: "POSSIBLE_MATCH",
      matchedTransactionId: "tx-online-1",
      dateDiffDays: 2,
    });
    expect(items[2]?.candidates.map((c) => c.id)).toEqual(["tx-online-1"]);
    expect(items[3]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
    });
  });

  it("matches TRANSFER transactions consistently for source (outflow) and destination (inflow) wallets", () => {
    const dbTransfer = makeDbTx({
      id: "tx-transfer-bill",
      type: "TRANSFER",
      walletId: WALLET_A,
      toWalletId: WALLET_B,
      transactionDate: "2026-11-25",
      amountSatang: 500_000,
      merchant: "Pay Card B",
    });

    const bankStatementItem = makeRow({
      rowIndex: 0,
      type: "EXPENSE",
      transactionDate: "2026-11-25",
      amountSatang: 500_000,
      merchant: "Bill Payment",
    });

    const cardStatementItem = makeRow({
      rowIndex: 0,
      type: "INCOME",
      transactionDate: "2026-11-26",
      amountSatang: 500_000,
      merchant: "Payment Received",
    });

    const bankRes = reconcileStatementEntries([bankStatementItem], [dbTransfer], {
      walletId: WALLET_A,
    });
    expect(bankRes[0]?.status).toBe("MATCHED");
    expect(bankRes[0]?.matchedTransactionId).toBe("tx-transfer-bill");

    const cardRes = reconcileStatementEntries([cardStatementItem], [dbTransfer], {
      walletId: WALLET_B,
    });
    expect(cardRes[0]?.status).toBe("POSSIBLE_MATCH");
    expect(cardRes[0]?.matchedTransactionId).toBe("tx-transfer-bill");
    expect(cardRes[0]?.dateDiffDays).toBe(1);
  });

  it("prioritizes exact-date MATCHED before greedy POSSIBLE_MATCH steals a shared DB transaction", () => {
    const rows: StatementCandidateRow[] = [
      makeRow({
        rowIndex: 0,
        transactionDate: "2026-11-23",
        amountSatang: 10_000,
        merchant: "Shop A",
      }),
      makeRow({
        rowIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "Shop A",
      }),
    ];

    const dbTxs: ReconcileMatchedTransactionSummary[] = [
      makeDbTx({
        id: "tx-exact",
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "Shop A",
      }),
    ];

    const items = reconcileStatementEntries(rows, dbTxs, { walletId: WALLET_A });
    expect(items[0]?.status).toBe("NEW");
    expect(items[1]?.status).toBe("MATCHED");
    expect(items[1]?.matchedTransactionId).toBe("tx-exact");
  });

  it("preserves Thai combining vowels and tone marks so distinct Thai merchants are not falsely deduplicated", () => {
    const rows: StatementCandidateRow[] = [
      makeRow({
        rowIndex: 0,
        batchIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "ซื้อ กาแฟ",
      }),
      makeRow({
        rowIndex: 1,
        batchIndex: 0,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "ปู ทะเล",
      }),
      // Distinct merchant in batch 1 ("ซื้อ ตั๋ว" != "ซื้อ กาแฟ", "ปู่ ใจดี" != "ปู ทะเล") -> must NOT dedup
      makeRow({
        rowIndex: 0,
        batchIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "ซื้อ ตั๋ว",
      }),
      makeRow({
        rowIndex: 1,
        batchIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "ปู่ ใจดี",
      }),
      // True overlapping Thai merchant in batch 1 -> MUST dedup
      makeRow({
        rowIndex: 2,
        batchIndex: 1,
        transactionDate: "2026-11-25",
        amountSatang: 10_000,
        merchant: "ซื้อ กาแฟ สด",
      }),
    ];

    const dedup = deduplicateStatementRows(rows);
    expect(dedup.dedupRemovedCount).toBe(1);
    expect(dedup.rows.map((r) => r.merchant)).toEqual([
      "ซื้อ กาแฟ",
      "ปู ทะเล",
      "ซื้อ ตั๋ว",
      "ปู่ ใจดี",
    ]);
  });

  it("matches TRANSFER candidates with transferDirection INBOUND against toWalletId and OUTBOUND against walletId", () => {
    const dbInboundTransfer = makeDbTx({
      id: "tx-inbound-card-pay",
      type: "TRANSFER",
      walletId: WALLET_A,
      toWalletId: WALLET_B,
      transactionDate: "2026-11-25",
      amountSatang: 500_000,
      merchant: "Pay Card B",
    });

    const dbOutboundTransfer = makeDbTx({
      id: "tx-outbound-from-b",
      type: "TRANSFER",
      walletId: WALLET_B,
      toWalletId: WALLET_A,
      transactionDate: "2026-11-26",
      amountSatang: 200_000,
      merchant: "Transfer Out",
    });

    // Inbound transfer on WALLET_B matches tx.toWalletId === WALLET_B (exact & ±1d possible)
    const inboundExact = makeRow({
      rowIndex: 0,
      type: "TRANSFER",
      transferDirection: "INBOUND",
      transactionDate: "2026-11-25",
      amountSatang: 500_000,
      merchant: "Payment Received",
    });
    const inboundPossible = makeRow({
      rowIndex: 1,
      type: "TRANSFER",
      transferDirection: "INBOUND",
      transactionDate: "2026-11-26",
      amountSatang: 500_000,
      merchant: "Payment Received",
    });
    // Inbound transfer of 200_000 must NOT match dbOutboundTransfer (walletId === WALLET_B)
    const inboundWrongDirection = makeRow({
      rowIndex: 2,
      type: "TRANSFER",
      transferDirection: "INBOUND",
      transactionDate: "2026-11-26",
      amountSatang: 200_000,
      merchant: "Transfer Out",
    });
    // Outbound transfer on WALLET_B matches dbOutboundTransfer (walletId === WALLET_B), NOT dbInboundTransfer
    const outboundMatch = makeRow({
      rowIndex: 3,
      type: "TRANSFER",
      transferDirection: "OUTBOUND",
      transactionDate: "2026-11-26",
      amountSatang: 200_000,
      merchant: "Transfer Out",
    });
    // Omitted transferDirection defaults to OUTBOUND -> must NOT match toWalletId === WALLET_B
    const omittedDirNoMatch = makeRow({
      rowIndex: 4,
      type: "TRANSFER",
      transactionDate: "2026-11-25",
      amountSatang: 500_000,
      merchant: "Payment Received",
    });

    const exactRes = reconcileStatementEntries(
      [inboundExact, inboundWrongDirection, outboundMatch, omittedDirNoMatch],
      [dbInboundTransfer, dbOutboundTransfer],
      { walletId: WALLET_B },
    );

    expect(exactRes[0]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: "tx-inbound-card-pay",
      dateDiffDays: 0,
    });
    expect(exactRes[1]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
    });
    expect(exactRes[2]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: "tx-outbound-from-b",
      dateDiffDays: 0,
    });
    expect(exactRes[3]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
    });

    // Separate run for ±1 day POSSIBLE_MATCH on INBOUND transfer
    const possibleRes = reconcileStatementEntries(
      [inboundPossible],
      [dbInboundTransfer],
      { walletId: WALLET_B },
    );
    expect(possibleRes[0]).toMatchObject({
      status: "POSSIBLE_MATCH",
      matchedTransactionId: "tx-inbound-card-pay",
      dateDiffDays: 1,
    });
  });

  it("preserves distinct transferDirection across batches and deduplicates matching INBOUND rows across batches", () => {
    const rows: StatementCandidateRow[] = [
      makeRow({
        rowIndex: 0,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        transactionDate: "2026-11-25",
        amountSatang: 500_000,
        merchant: "Payment Received",
      }),
      // Same batchIndex, different direction -> kept
      makeRow({
        rowIndex: 0,
        batchIndex: 1,
        type: "TRANSFER",
        transferDirection: "OUTBOUND",
        transactionDate: "2026-11-25",
        amountSatang: 500_000,
        merchant: "Payment Received",
      }),
      // Cross-batch duplicate INBOUND transfer -> deduplicated
      makeRow({
        rowIndex: 1,
        batchIndex: 1,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        transactionDate: "2026-11-25",
        amountSatang: 500_000,
        merchant: "Payment Received From Bank",
      }),
    ];

    const dedup = deduplicateStatementRows(rows);
    expect(dedup.dedupRemovedCount).toBe(1);
    expect(dedup.rows).toHaveLength(2);
    expect(dedup.rows.map((r) => r.transferDirection)).toEqual([
      "INBOUND",
      "OUTBOUND",
    ]);
  });

  it("treats REFUND as INFLOW on both statement candidates and DB transactions without matching OUTFLOW expenses", () => {
    const dbRefund = makeDbTx({
      id: "tx-db-refund",
      type: "REFUND",
      walletId: WALLET_A,
      transactionDate: "2026-11-25",
      amountSatang: 30_000,
      merchant: "Friend Split Payback",
    });
    const dbExpenseSameAmount = makeDbTx({
      id: "tx-db-expense",
      type: "EXPENSE",
      walletId: WALLET_A,
      transactionDate: "2026-11-25",
      amountSatang: 15_000,
      merchant: "Store Charge",
    });

    const rows: StatementCandidateRow[] = [
      makeRow({
        rowIndex: 0,
        type: "REFUND",
        transactionDate: "2026-11-25",
        amountSatang: 30_000,
        merchant: "Friend Split Payback",
      }),
      makeRow({
        rowIndex: 1,
        type: "REFUND",
        transactionDate: "2026-11-25",
        amountSatang: 15_000,
        merchant: "Store Charge Refund",
      }),
    ];

    const res = reconcileStatementEntries(
      rows,
      [dbRefund, dbExpenseSameAmount],
      { walletId: WALLET_A },
    );

    expect(res[0]).toMatchObject({
      status: "MATCHED",
      matchedTransactionId: "tx-db-refund",
      dateDiffDays: 0,
    });
    expect(res[1]).toMatchObject({
      status: "NEW",
      matchedTransactionId: null,
    });
  });
});
