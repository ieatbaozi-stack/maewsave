import type { TransactionType, WalletType } from "@/db/finance-schema";
import { formatIsoDate, parseIsoDate } from "./billing-cycle";
import type { StatementCandidateRow } from "./ledger-types";
import { parseBahtToSatang } from "./money";

const MAX_MERCHANT_LENGTH = 120;
const HEADER_SCAN_LIMIT = 30;

const EN_MONTH_MAP: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const TH_MONTH_MAP: Readonly<Record<string, number>> = {
  "ม.ค.": 1,
  "มค": 1,
  "มกราคม": 1,
  "ก.พ.": 2,
  "กพ": 2,
  "กุมภาพันธ์": 2,
  "มี.ค.": 3,
  "มีค": 3,
  "มีนาคม": 3,
  "เม.ย.": 4,
  "เมย": 4,
  "เมษายน": 4,
  "พ.ค.": 5,
  "พค": 5,
  "พฤษภาคม": 5,
  "มิ.ย.": 6,
  "มิย": 6,
  "มิถุนายน": 6,
  "ก.ค.": 7,
  "กค": 7,
  "กรกฎาคม": 7,
  "ส.ค.": 8,
  "สค": 8,
  "สิงหาคม": 8,
  "ก.ย.": 9,
  "กย": 9,
  "กันยายน": 9,
  "ต.ค.": 10,
  "ตค": 10,
  "ตุลาคม": 10,
  "พ.ย.": 11,
  "พย": 11,
  "พฤศจิกายน": 11,
  "ธ.ค.": 12,
  "ธค": 12,
  "ธันวาคม": 12,
};

interface DetectedColumns {
  headerRowIndex: number;
  dateCol: number;
  descriptionCol: number;
  debitCol: number;
  creditCol: number;
  amountCol: number;
  typeCol: number;
}

/**
 * Pure RFC-4180 CSV tokenizer supporting quoted commas, escaped quotes (""),
 * quoted newlines, BOM stripping, and CRLF/LF line endings.
 */
export function tokenizeCsv(csvText: string): string[][] {
  const input = csvText.startsWith("\uFEFF") ? csvText.slice(1) : csvText;
  if (input.length === 0) {
    return [];
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i] ?? "";

    if (inQuotes) {
      if (ch === '"') {
        const next = input[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (input[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim().length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim().length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function normalizeYear(rawYear: number): number {
  return rawYear >= 2500 ? rawYear - 543 : rawYear;
}

function toValidatedIso(year: number, month: number, day: number): string | null {
  const normalizedYear = normalizeYear(year);
  const candidate = `${String(normalizedYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = parseIsoDate(candidate);
  return parsed ? formatIsoDate(parsed) : null;
}

/**
 * Normalizes YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, and DD MMM YYYY (EN/TH, CE/BE) to YYYY-MM-DD.
 */
export function normalizeStatementDate(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/i, "")
    .replace(/\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?$/i, "")
    .trim();

  if (!cleaned) {
    return null;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(cleaned);
  if (isoMatch) {
    const year = Number.parseInt(isoMatch[1] ?? "", 10);
    const month = Number.parseInt(isoMatch[2] ?? "", 10);
    const day = Number.parseInt(isoMatch[3] ?? "", 10);
    return toValidatedIso(year, month, day);
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyNumericMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(cleaned);
  if (dmyNumericMatch) {
    const day = Number.parseInt(dmyNumericMatch[1] ?? "", 10);
    const month = Number.parseInt(dmyNumericMatch[2] ?? "", 10);
    const year = Number.parseInt(dmyNumericMatch[3] ?? "", 10);
    return toValidatedIso(year, month, day);
  }

  // DD MMM YYYY or DD-MMM-YYYY (English or Thai month names)
  const dmyNamedMatch = /^(\d{1,2})[\s-]+([^\s\d-]+)[\s-]+(\d{4})$/.exec(cleaned);
  if (dmyNamedMatch) {
    const day = Number.parseInt(dmyNamedMatch[1] ?? "", 10);
    const monthToken = (dmyNamedMatch[2] ?? "").trim();
    const year = Number.parseInt(dmyNamedMatch[3] ?? "", 10);
    const month =
      EN_MONTH_MAP[monthToken.toLowerCase()] ?? TH_MONTH_MAP[monthToken];
    if (month !== undefined) {
      return toValidatedIso(year, month, day);
    }
  }

  return null;
}

function normalizeHeaderCell(cell: string): string {
  return cell.trim().toLowerCase().replace(/\s+/g, " ");
}

const NON_DIRECTION_HEADER_TERMS = [
  "credit card",
  "debit card",
  "card",
  "รายการ",
  "ผู้รับ",
  "description",
  "merchant",
  "detail",
] as const;

function hasExactHeaderAlias(
  normalized: string,
  exactAliases: readonly string[],
): boolean {
  return exactAliases.includes(normalized);
}

function hasSubstringHeaderAlias(
  normalized: string,
  containsAliases: readonly string[],
): boolean {
  return containsAliases.some((alias) => normalized.includes(alias));
}

function isExcludedFromDirectionMatch(normalized: string): boolean {
  return NON_DIRECTION_HEADER_TERMS.some((term) => normalized.includes(term));
}

function detectStatementColumns(rows: readonly string[][]): DetectedColumns | null {
  const scanLimit = Math.min(rows.length, HEADER_SCAN_LIMIT);

  for (let rowIdx = 0; rowIdx < scanLimit; rowIdx += 1) {
    const row = rows[rowIdx] ?? [];
    let dateCol = -1;
    let descriptionCol = -1;
    let debitCol = -1;
    let creditCol = -1;
    let amountCol = -1;
    let typeCol = -1;
    const claimedCols = new Set<number>();

    // Pass 1: Evaluate exact alias matches across all columns first
    for (let colIdx = 0; colIdx < row.length; colIdx += 1) {
      const h = normalizeHeaderCell(row[colIdx] ?? "");
      if (!h) {
        continue;
      }

      if (
        dateCol === -1 &&
        hasExactHeaderAlias(h, [
          "date",
          "trans date",
          "transaction date",
          "posting date",
          "วันที่",
          "วัน/เวลา",
          "วันที่ทำรายการ",
        ])
      ) {
        dateCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (
        debitCol === -1 &&
        hasExactHeaderAlias(h, [
          "debit",
          "withdrawal",
          "withdraw",
          "paid out",
          "dr",
          "ถอน",
          "จ่าย",
          "เดบิต",
        ])
      ) {
        debitCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (
        creditCol === -1 &&
        hasExactHeaderAlias(h, [
          "credit",
          "deposit",
          "paid in",
          "cr",
          "ฝาก",
          "รับ",
          "เครดิต",
        ])
      ) {
        creditCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (
        amountCol === -1 &&
        hasExactHeaderAlias(h, [
          "amount",
          "transaction amount",
          "amt",
          "จำนวนเงิน",
          "ยอดเงิน",
          "มูลค่า",
        ])
      ) {
        amountCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (
        descriptionCol === -1 &&
        hasExactHeaderAlias(h, [
          "description",
          "merchant",
          "details",
          "detail",
          "particulars",
          "memo",
          "narrative",
          "รายการ",
          "รายละเอียด",
          "ชื่อร้าน",
        ])
      ) {
        descriptionCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (typeCol === -1 && hasExactHeaderAlias(h, ["type", "dr/cr", "ประเภท"])) {
        typeCol = colIdx;
        claimedCols.add(colIdx);
      }
    }

    // Pass 2: Fallback to substring aliases on unclaimed columns with description priority & compound guards
    for (let colIdx = 0; colIdx < row.length; colIdx += 1) {
      if (claimedCols.has(colIdx)) {
        continue;
      }
      const h = normalizeHeaderCell(row[colIdx] ?? "");
      if (!h) {
        continue;
      }

      if (
        dateCol === -1 &&
        hasSubstringHeaderAlias(h, ["transaction date", "posting date", "วันที่"])
      ) {
        dateCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (
        descriptionCol === -1 &&
        hasSubstringHeaderAlias(h, [
          "description",
          "merchant",
          "detail",
          "รายการ",
          "รายละเอียด",
        ])
      ) {
        descriptionCol = colIdx;
        claimedCols.add(colIdx);
        continue;
      }

      if (!isExcludedFromDirectionMatch(h)) {
        if (
          debitCol === -1 &&
          hasSubstringHeaderAlias(h, ["withdrawal", "debit", "ยอดถอน", "ถอน", "จ่าย"])
        ) {
          debitCol = colIdx;
          claimedCols.add(colIdx);
          continue;
        }

        if (
          creditCol === -1 &&
          hasSubstringHeaderAlias(h, ["deposit", "credit", "ยอดฝาก", "ฝาก", "รับ"])
        ) {
          creditCol = colIdx;
          claimedCols.add(colIdx);
          continue;
        }
      }

      if (
        amountCol === -1 &&
        hasSubstringHeaderAlias(h, ["amount", "จำนวนเงิน", "ยอดเงิน"])
      ) {
        amountCol = colIdx;
        claimedCols.add(colIdx);
      }
    }

    const hasAmountColumns =
      amountCol !== -1 || debitCol !== -1 || creditCol !== -1;

    if (dateCol !== -1 && hasAmountColumns) {
      return {
        headerRowIndex: rowIdx,
        dateCol,
        descriptionCol,
        debitCol,
        creditCol,
        amountCol,
        typeCol,
      };
    }
  }

  return null;
}

interface ParsedAmountCell {
  satang: number;
  explicitDirection: "EXPENSE" | "INCOME" | null;
  hasExplicitSign: boolean;
}

function parseAmountCell(raw: string): ParsedAmountCell | null {
  let trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let explicitDirection: "EXPENSE" | "INCOME" | null = null;
  let hasExplicitSign = false;

  if (/^\(.*\)$/.test(trimmed)) {
    trimmed = `-${trimmed.slice(1, -1).trim()}`;
    explicitDirection = "EXPENSE";
    hasExplicitSign = true;
  }

  if (/\bCR$/i.test(trimmed)) {
    trimmed = trimmed.replace(/\bCR$/i, "").trim();
    explicitDirection = "INCOME";
    hasExplicitSign = true;
  } else if (/\bDR$/i.test(trimmed)) {
    trimmed = trimmed.replace(/\bDR$/i, "").trim();
    explicitDirection = "EXPENSE";
    hasExplicitSign = true;
  }

  if (trimmed.startsWith("-") || trimmed.startsWith("฿-")) {
    explicitDirection = "EXPENSE";
    hasExplicitSign = true;
  } else if (trimmed.startsWith("+") || trimmed.startsWith("฿+")) {
    explicitDirection = "INCOME";
    hasExplicitSign = true;
  }

  const parsed = parseBahtToSatang(trimmed, {
    allowNegative: true,
    allowZero: false,
  });
  if (parsed === null) {
    return null;
  }

  return {
    satang: Math.abs(parsed),
    explicitDirection,
    hasExplicitSign,
  };
}

function parseTypeColumnDirection(raw: string): "EXPENSE" | "INCOME" | null {
  const norm = raw.trim().toLowerCase();
  if (!norm) {
    return null;
  }
  if (
    norm === "cr" ||
    norm === "credit" ||
    norm === "deposit" ||
    norm === "income" ||
    norm.includes("รับ") ||
    norm.includes("ฝาก")
  ) {
    return "INCOME";
  }
  if (
    norm === "dr" ||
    norm === "debit" ||
    norm === "withdrawal" ||
    norm === "expense" ||
    norm.includes("จ่าย") ||
    norm.includes("ถอน")
  ) {
    return "EXPENSE";
  }
  return null;
}

function sanitizeMerchant(raw: string): string {
  const collapsed = raw.replace(/\s+/g, " ").trim();
  if (!collapsed) {
    return "Statement Entry";
  }
  return collapsed.slice(0, MAX_MERCHANT_LENGTH);
}

const CREDIT_CARD_BILL_PAYMENT_RE =
  /\b(?:payment\s+received|payment\s*-\s*thank\s*you|thank\s*you\s*payment|autopay|direct\s+debit\s+payment)\b/i;
const CREDIT_CARD_BILL_PAYMENT_TH_RE = /ชำระค่าบัตร|รับชำระค่าบัตร|รับชำระเงิน/;
const CREDIT_CARD_REWARD_RE =
  /\b(?:cash\s*back|redemption|rewards?|points?)\b/i;
const CREDIT_CARD_REWARD_TH_RE = /แลกคะแนน|แคชแบ็ก|เครดิตเงินคืน/;
const CREDIT_CARD_REFUND_RE = /\b(?:refund|reversal)\b/i;
const CREDIT_CARD_REFUND_TH_RE = /คืนเงิน/;

function isCreditCardRewardDescription(description: string): boolean {
  return (
    CREDIT_CARD_REWARD_RE.test(description) ||
    CREDIT_CARD_REWARD_TH_RE.test(description)
  );
}

function isCreditCardMerchantRefundDescription(description: string): boolean {
  if (isCreditCardRewardDescription(description)) {
    return false;
  }
  return (
    CREDIT_CARD_REFUND_RE.test(description) ||
    CREDIT_CARD_REFUND_TH_RE.test(description)
  );
}

function isCreditCardBillPaymentDescription(description: string): boolean {
  if (
    isCreditCardRewardDescription(description) ||
    CREDIT_CARD_REFUND_RE.test(description) ||
    CREDIT_CARD_REFUND_TH_RE.test(description)
  ) {
    return false;
  }
  return (
    CREDIT_CARD_BILL_PAYMENT_RE.test(description) ||
    CREDIT_CARD_BILL_PAYMENT_TH_RE.test(description)
  );
}

export interface ParseCsvStatementOptions {
  walletType?: WalletType;
}

/**
 * Parses CSV statement text into integer-satang StatementCandidateRow items.
 * Returns [] if the CSV lacks recognizable statement columns.
 */
export function parseCsvStatementTransactions(
  csvText: string,
  options?: ParseCsvStatementOptions,
): StatementCandidateRow[] {
  const rows = tokenizeCsv(csvText);
  if (rows.length < 2) {
    return [];
  }

  const cols = detectStatementColumns(rows);
  if (!cols) {
    return [];
  }

  const dataRows = rows.slice(cols.headerRowIndex + 1);

  // Detect whether single-amount statements use signed numbers (+/-) or unsigned charges
  let statementUsesSignedAmounts = false;
  if (cols.amountCol !== -1 && cols.debitCol === -1 && cols.creditCol === -1) {
    for (const row of dataRows) {
      const dateIso = normalizeStatementDate(row[cols.dateCol] ?? "");
      if (!dateIso) {
        continue;
      }
      const parsedAmount = parseAmountCell(row[cols.amountCol] ?? "");
      if (parsedAmount && (parsedAmount.hasExplicitSign && parsedAmount.explicitDirection === "EXPENSE")) {
        statementUsesSignedAmounts = true;
        break;
      }
    }
  }

  const results: StatementCandidateRow[] = [];

  for (const row of dataRows) {
    const transactionDate = normalizeStatementDate(row[cols.dateCol] ?? "");
    if (!transactionDate) {
      continue;
    }

    const rawDesc =
      cols.descriptionCol !== -1 ? (row[cols.descriptionCol] ?? "") : "";
    const merchant = sanitizeMerchant(rawDesc);

    let type: TransactionType | null = null;
    let amountSatang: number | null = null;

    if (cols.debitCol !== -1 || cols.creditCol !== -1) {
      const debit =
        cols.debitCol !== -1
          ? parseAmountCell(row[cols.debitCol] ?? "")
          : null;
      const credit =
        cols.creditCol !== -1
          ? parseAmountCell(row[cols.creditCol] ?? "")
          : null;

      if (debit && !credit) {
        type = "EXPENSE";
        amountSatang = debit.satang;
      } else if (credit && !debit) {
        type = "INCOME";
        amountSatang = credit.satang;
      } else if (debit && credit) {
        // Skip ambiguous rows where both columns are non-zero
        continue;
      }
    } else if (cols.amountCol !== -1) {
      const parsed = parseAmountCell(row[cols.amountCol] ?? "");
      if (!parsed) {
        continue;
      }
      amountSatang = parsed.satang;

      const typeColDir =
        cols.typeCol !== -1
          ? parseTypeColumnDirection(row[cols.typeCol] ?? "")
          : null;

      if (typeColDir) {
        type = typeColDir;
      } else if (parsed.explicitDirection) {
        type = parsed.explicitDirection;
      } else {
        type = statementUsesSignedAmounts ? "INCOME" : "EXPENSE";
      }
    }

    if (!type || amountSatang === null || amountSatang <= 0) {
      continue;
    }

    let transferDirection: "OUTBOUND" | "INBOUND" | undefined;
    if (options?.walletType === "CREDIT_CARD" && type === "INCOME") {
      if (isCreditCardBillPaymentDescription(merchant)) {
        type = "TRANSFER";
        transferDirection = "INBOUND";
      } else if (isCreditCardMerchantRefundDescription(merchant)) {
        type = "REFUND";
      }
    }

    results.push({
      rowIndex: results.length,
      batchIndex: 0,
      type,
      ...(transferDirection ? { transferDirection } : {}),
      amountSatang,
      transactionDate,
      merchant,
      note: null,
    });
  }

  return results;
}
