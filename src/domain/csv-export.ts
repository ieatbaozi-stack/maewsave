import type { TransactionSource, TransactionType } from "@/db/finance-schema";
import { getMonthRange } from "./billing-cycle";
import type {
  SerializedCategory,
  SerializedTransaction,
  SerializedWallet,
} from "./ledger-types";
import { satangToInputString } from "./money";

export const CSV_UTF8_BOM = "\uFEFF";

export interface LedgerCsvHeaderLabels {
  date: string;
  type: string;
  merchant: string;
  amount: string;
  wallet: string;
  toWallet: string;
  category: string;
  note: string;
  reconciled: string;
  source: string;
}

export interface LedgerCsvLabels {
  headers: LedgerCsvHeaderLabels;
  types: Record<TransactionType, string>;
  sources: Record<TransactionSource, string>;
  reconciledYes: string;
  reconciledNo: string;
  uncategorized: string;
}

export interface BuildLedgerCsvInput {
  transactions: readonly SerializedTransaction[];
  wallets: readonly Pick<SerializedWallet, "id" | "alias">[];
  categories: readonly Pick<SerializedCategory, "id" | "name">[];
  labels: LedgerCsvLabels;
}

const LEADING_FORMULA_CHAR_RE = /^[=+\-@\t\r]/;
const WHITESPACE_OR_CTRL_THEN_FORMULA_RE = /^[\s\u0000-\u001f\u007f]+[=+\-@]/;
const NEEDS_CSV_QUOTING_RE = /[,"\n\r]/;

export function sanitizeCsvCell(raw: string): string {
  if (raw.length === 0) {
    return "";
  }

  const neutralized =
    LEADING_FORMULA_CHAR_RE.test(raw) || WHITESPACE_OR_CTRL_THEN_FORMULA_RE.test(raw)
      ? `'${raw}`
      : raw;

  if (!NEEDS_CSV_QUOTING_RE.test(neutralized)) {
    return neutralized;
  }

  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function buildLedgerCsvFilename(month: string): string {
  return getMonthRange(month) !== null ? `maewsave-${month}.csv` : "maewsave-ledger.csv";
}

export function buildLedgerCsv(input: BuildLedgerCsvInput): string {
  const { transactions, wallets, categories, labels } = input;
  const walletAliasById = new Map<string, string>(
    wallets.map((wallet) => [wallet.id, wallet.alias]),
  );
  const categoryNameById = new Map<string, string>(
    categories.map((category) => [category.id, category.name]),
  );

  const headerRow = [
    labels.headers.date,
    labels.headers.type,
    labels.headers.merchant,
    labels.headers.amount,
    labels.headers.wallet,
    labels.headers.toWallet,
    labels.headers.category,
    labels.headers.note,
    labels.headers.reconciled,
    labels.headers.source,
  ]
    .map(sanitizeCsvCell)
    .join(",");

  const dataRows = transactions.map((tx) => {
    const walletAlias = walletAliasById.get(tx.walletId) ?? "";
    const toWalletAlias =
      tx.type === "TRANSFER" && tx.toWalletId
        ? (walletAliasById.get(tx.toWalletId) ?? "")
        : "";
    const categoryLabel =
      tx.type === "TRANSFER"
        ? ""
        : tx.categoryId
          ? (categoryNameById.get(tx.categoryId) ?? labels.uncategorized)
          : labels.uncategorized;

    return [
      sanitizeCsvCell(tx.transactionDate),
      sanitizeCsvCell(labels.types[tx.type]),
      sanitizeCsvCell(tx.merchant),
      satangToInputString(tx.amountSatang),
      sanitizeCsvCell(walletAlias),
      sanitizeCsvCell(toWalletAlias),
      sanitizeCsvCell(categoryLabel),
      sanitizeCsvCell(tx.note ?? ""),
      sanitizeCsvCell(tx.isReconciled ? labels.reconciledYes : labels.reconciledNo),
      sanitizeCsvCell(labels.sources[tx.source]),
    ].join(",");
  });

  return `${CSV_UTF8_BOM}${[headerRow, ...dataRows].join("\r\n")}`;
}
