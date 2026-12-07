import type {
  ReconcileMatchedTransactionSummary,
  ReconcileReviewItem,
  StatementCandidateRow,
} from "./ledger-types";
import { diffIsoDays } from "./recurring";

export const DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS = 3;

export interface DeduplicateStatementRowsResult {
  rows: StatementCandidateRow[];
  dedupRemovedCount: number;
}

export interface ReconcileStatementOptions {
  walletId: string;
  maxDateDiffDays?: number;
}

function normalizeMerchantText(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeMerchant(normalizedMerchant: string): string[] {
  if (!normalizedMerchant) {
    return [];
  }
  return normalizedMerchant.split(" ").filter((token) => token.length > 0);
}

function computeMerchantSimilarity(a: string, b: string): number {
  const normA = normalizeMerchantText(a);
  const normB = normalizeMerchantText(b);

  if (!normA && !normB) {
    return 1;
  }
  if (!normA || !normB) {
    return 0;
  }
  if (normA === normB) {
    return 1;
  }
  if (
    (normA.length >= 3 && normB.includes(normA)) ||
    (normB.length >= 3 && normA.includes(normB))
  ) {
    return 0.85;
  }

  const tokensA = new Set(tokenizeMerchant(normA));
  const tokensB = new Set(tokenizeMerchant(normB));
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) {
      intersection += 1;
    }
  }
  if (intersection === 0) {
    return 0;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function hasMerchantTokenOverlap(a: string, b: string): boolean {
  return computeMerchantSimilarity(a, b) >= 0.4;
}

/**
 * Deduplicates overlapping entries across distinct screenshot batches (`batchIndex`),
 * while preserving genuine same-day duplicate transactions within the same batch.
 */
export function deduplicateStatementRows(
  rows: readonly StatementCandidateRow[],
): DeduplicateStatementRowsResult {
  const kept: StatementCandidateRow[] = [];
  const claimedPairs = new Set<string>();
  let dedupRemovedCount = 0;

  for (const row of rows) {
    let matchedKeptIndex = -1;

    for (let i = 0; i < kept.length; i += 1) {
      const prev = kept[i];
      if (!prev) {
        continue;
      }
      // Never deduplicate rows originating from the same screenshot/file batch
      if (prev.batchIndex === row.batchIndex) {
        continue;
      }
      const claimKey = `${i}:${row.batchIndex}`;
      if (claimedPairs.has(claimKey)) {
        continue;
      }
      if (
        prev.transactionDate === row.transactionDate &&
        prev.amountSatang === row.amountSatang &&
        prev.type === row.type &&
        (prev.transferDirection ?? "OUTBOUND") ===
          (row.transferDirection ?? "OUTBOUND") &&
        hasMerchantTokenOverlap(prev.merchant, row.merchant)
      ) {
        matchedKeptIndex = i;
        break;
      }
    }

    if (matchedKeptIndex >= 0) {
      claimedPairs.add(`${matchedKeptIndex}:${row.batchIndex}`);
      dedupRemovedCount += 1;
    } else {
      kept.push(row);
    }
  }

  return {
    rows: kept,
    dedupRemovedCount,
  };
}

type WalletDirection = "INFLOW" | "OUTFLOW";

function getDbTxWalletDirection(
  tx: ReconcileMatchedTransactionSummary,
  walletId: string,
): WalletDirection | null {
  if (tx.walletId === walletId) {
    return tx.type === "INCOME" || tx.type === "REFUND" ? "INFLOW" : "OUTFLOW";
  }
  if (tx.toWalletId === walletId && tx.type === "TRANSFER") {
    return "INFLOW";
  }
  return null;
}

function getCandidateDirection(row: StatementCandidateRow): WalletDirection {
  if (row.type === "INCOME" || row.type === "REFUND") {
    return "INFLOW";
  }
  if (row.type === "TRANSFER") {
    return row.transferDirection === "INBOUND" ? "INFLOW" : "OUTFLOW";
  }
  return "OUTFLOW";
}

interface PoolCandidate {
  tx: ReconcileMatchedTransactionSummary;
  absDateDiff: number;
  merchantScore: number;
}

function comparePoolCandidates(a: PoolCandidate, b: PoolCandidate): number {
  if (a.absDateDiff !== b.absDateDiff) {
    return a.absDateDiff - b.absDateDiff;
  }
  if (a.tx.isReconciled !== b.tx.isReconciled) {
    return a.tx.isReconciled ? 1 : -1;
  }
  if (a.merchantScore !== b.merchantScore) {
    return b.merchantScore - a.merchantScore;
  }
  return a.tx.id.localeCompare(b.tx.id);
}

/**
 * 1-to-1 greedy pool matching scoped to `walletId` within `±maxDateDiffDays` (default ±3 days).
 * Exact-date matches (`MATCHED`) are claimed before date-shifted `POSSIBLE_MATCH` candidates.
 */
export function reconcileStatementEntries(
  rows: readonly StatementCandidateRow[],
  dbTransactions: readonly ReconcileMatchedTransactionSummary[],
  options: ReconcileStatementOptions,
): ReconcileReviewItem[] {
  const maxDateDiffDays =
    options.maxDateDiffDays ?? DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS;

  const walletPool = dbTransactions
    .map((tx) => ({
      tx,
      direction: getDbTxWalletDirection(tx, options.walletId),
    }))
    .filter(
      (entry): entry is { tx: ReconcileMatchedTransactionSummary; direction: WalletDirection } =>
        entry.direction !== null,
    );

  const claimedDbIds = new Set<string>();
  const resolved: Array<ReconcileReviewItem | null> = rows.map(() => null);

  const findEligibleCandidates = (
    row: StatementCandidateRow,
    minAbsDiff: number,
    maxAbsDiff: number,
  ): PoolCandidate[] => {
    const direction = getCandidateDirection(row);
    const matches: PoolCandidate[] = [];

    for (const entry of walletPool) {
      if (claimedDbIds.has(entry.tx.id)) {
        continue;
      }
      if (
        entry.direction !== direction ||
        entry.tx.amountSatang !== row.amountSatang
      ) {
        continue;
      }

      const absDateDiff = Math.abs(
        diffIsoDays(entry.tx.transactionDate, row.transactionDate),
      );
      if (absDateDiff < minAbsDiff || absDateDiff > maxAbsDiff) {
        continue;
      }

      matches.push({
        tx: entry.tx,
        absDateDiff,
        merchantScore: computeMerchantSimilarity(row.merchant, entry.tx.merchant),
      });
    }

    matches.sort(comparePoolCandidates);
    return matches;
  };

  // Pass 1: Claim exact-date matches (dateDiffDays === 0)
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) {
      continue;
    }
    const exactMatches = findEligibleCandidates(row, 0, 0);
    const best = exactMatches[0];
    if (!best) {
      continue;
    }

    claimedDbIds.add(best.tx.id);
    resolved[i] = {
      candidateId: `cand-${row.batchIndex}-${row.rowIndex}-${i}`,
      status: "MATCHED",
      candidate: row,
      matchedTransactionId: best.tx.id,
      matchedTransaction: best.tx,
      dateDiffDays: 0,
      candidates: exactMatches.map((m) => m.tx),
    };
  }

  // Pass 2: Claim ±1..maxDateDiffDays matches (POSSIBLE_MATCH)
  for (let i = 0; i < rows.length; i += 1) {
    if (resolved[i] !== null) {
      continue;
    }
    const row = rows[i];
    if (!row) {
      continue;
    }

    const nearbyMatches = findEligibleCandidates(row, 1, maxDateDiffDays);
    const best = nearbyMatches[0];
    if (best) {
      claimedDbIds.add(best.tx.id);
      resolved[i] = {
        candidateId: `cand-${row.batchIndex}-${row.rowIndex}-${i}`,
        status: "POSSIBLE_MATCH",
        candidate: row,
        matchedTransactionId: best.tx.id,
        matchedTransaction: best.tx,
        dateDiffDays: best.absDateDiff,
        candidates: nearbyMatches.map((m) => m.tx),
      };
    } else {
      resolved[i] = {
        candidateId: `cand-${row.batchIndex}-${row.rowIndex}-${i}`,
        status: "NEW",
        candidate: row,
        matchedTransactionId: null,
        matchedTransaction: null,
        dateDiffDays: null,
        candidates: [],
      };
    }
  }

  return resolved.filter((item): item is ReconcileReviewItem => item !== null);
}
