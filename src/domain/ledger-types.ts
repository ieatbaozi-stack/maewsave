import type {
  CategoryType,
  RecurringActionType,
  RecurringFrequency,
  TransactionSource,
  TransactionType,
  WalletType,
} from "@/db/finance-schema";
import type { CreditCardCycleSummary } from "./billing-cycle";
import type { MonthlyLedgerTotals } from "./money";
import type { ManualBillStatus, UpcomingManualBillItem } from "./recurring";

export type { ManualBillStatus, UpcomingManualBillItem };

export interface SerializedWallet {
  id: string;
  alias: string;
  type: WalletType;
  statementDay: number | null;
  dueDay: number | null;
  initialBalanceSatang: number;
  isActive: boolean;
  createdAt: string;
}

export interface SerializedCategory {
  id: string;
  name: string;
  type: CategoryType;
  icon: string | null;
  createdAt: string;
}

export interface SerializedTransaction {
  id: string;
  type: TransactionType;
  amountSatang: number;
  walletId: string;
  toWalletId: string | null;
  categoryId: string | null;
  merchant: string;
  note: string | null;
  transactionDate: string;
  source: TransactionSource;
  isReconciled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedRecurringRule {
  id: string;
  title: string;
  amountSatang: number;
  walletId: string;
  categoryId: string | null;
  frequency: RecurringFrequency;
  billingDay: number;
  billingMonth: number | null;
  actionType: RecurringActionType;
  nextRunDate: string;
  lastRemindedDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillsOverview {
  referenceDateIso: string;
  rules: SerializedRecurringRule[];
  upcomingManualBills: UpcomingManualBillItem[];
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
}

export interface LedgerOverview {
  month: string;
  referenceDateIso: string;
  wallets: SerializedWallet[];
  categories: SerializedCategory[];
  transactions: SerializedTransaction[];
  monthlyTotals: MonthlyLedgerTotals;
  previousMonthlyTotals?: MonthlyLedgerTotals | null;
  walletBalances: Record<string, number>;
  creditCardSummaries: CreditCardCycleSummary[];
  upcomingManualBills: UpcomingManualBillItem[];
}

export interface QuickParseDraft {
  type: TransactionType;
  amountSatang: number;
  walletId: string | null;
  toWalletId: string | null;
  categoryId: string | null;
  merchant: string;
  note: string | null;
  transactionDate: string;
  source: Extract<TransactionSource, "AI_TEXT" | "AI_SLIP">;
}

export interface StatementCandidateRow {
  rowIndex: number;
  batchIndex: number;
  type: TransactionType;
  transferDirection?: "OUTBOUND" | "INBOUND";
  amountSatang: number;
  transactionDate: string;
  merchant: string;
  note: string | null;
  suggestedCategoryId?: string | null;
}

export type ReconcileMatchStatus = "MATCHED" | "POSSIBLE_MATCH" | "NEW";

export interface ReconcileMatchedTransactionSummary {
  id: string;
  type: TransactionType;
  amountSatang: number;
  walletId: string;
  toWalletId: string | null;
  categoryId: string | null;
  merchant: string;
  note: string | null;
  transactionDate: string;
  source: TransactionSource;
  isReconciled: boolean;
}

export interface ReconcileReviewItem {
  candidateId: string;
  status: ReconcileMatchStatus;
  candidate: StatementCandidateRow;
  matchedTransactionId: string | null;
  matchedTransaction: ReconcileMatchedTransactionSummary | null;
  dateDiffDays: number | null;
  candidates: ReconcileMatchedTransactionSummary[];
}

export interface ReconcileParseResult {
  walletId: string;
  fileType: "csv" | "pdf" | "image";
  totalExtractedCount: number;
  dedupRemovedCount: number;
  summary: {
    matchedCount: number;
    possibleMatchCount: number;
    newCount: number;
  };
  items: ReconcileReviewItem[];
  usedAiFallback: boolean;
}

export type ReconcilePreviewResult = ReconcileParseResult;

export interface ReconcileConfirmResult {
  linkedCount: number;
  createdCount: number;
  skippedCount: number;
}
