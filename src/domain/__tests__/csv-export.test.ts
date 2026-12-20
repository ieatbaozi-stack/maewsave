import { describe, expect, it } from "vitest";
import {
  buildLedgerCsv,
  buildLedgerCsvFilename,
  CSV_UTF8_BOM,
  sanitizeCsvCell,
  type LedgerCsvLabels,
} from "../csv-export";
import type { SerializedTransaction } from "../ledger-types";

const enLabels: LedgerCsvLabels = {
  headers: {
    date: "Date",
    type: "Type",
    merchant: "Merchant",
    amount: "Amount (THB)",
    wallet: "Wallet",
    toWallet: "Destination Wallet",
    category: "Category",
    note: "Note",
    reconciled: "Reconciled",
    source: "Source",
  },
  types: {
    INCOME: "Income",
    EXPENSE: "Expense",
    TRANSFER: "Transfer",
    REFUND: "Refund",
  },
  sources: {
    MANUAL: "Manual",
    AI_TEXT: "AI Text",
    AI_SLIP: "AI Slip",
    RECURRING: "Recurring",
    STATEMENT: "Statement",
  },
  reconciledYes: "Yes",
  reconciledNo: "No",
  uncategorized: "Uncategorized",
};

const thLabels: LedgerCsvLabels = {
  headers: {
    date: "วันที่",
    type: "ประเภท",
    merchant: "ร้านค้า / รายการ",
    amount: "จำนวนเงิน (บาท)",
    wallet: "กระเป๋าเงิน",
    toWallet: "กระเป๋าปลายทาง",
    category: "หมวดหมู่",
    note: "หมายเหตุ",
    reconciled: "กระทบยอดแล้ว",
    source: "แหล่งที่มา",
  },
  types: {
    INCOME: "รายรับ",
    EXPENSE: "รายจ่าย",
    TRANSFER: "โอนเงิน",
    REFUND: "เงินคืน",
  },
  sources: {
    MANUAL: "กรอกเอง",
    AI_TEXT: "AI ข้อความ",
    AI_SLIP: "AI สลิป",
    RECURRING: "รายการประจำ",
    STATEMENT: "Statement",
  },
  reconciledYes: "ใช่",
  reconciledNo: "ไม่ใช่",
  uncategorized: "ไม่ระบุหมวดหมู่",
};

function makeTx(
  overrides: Partial<SerializedTransaction> &
    Pick<SerializedTransaction, "id" | "type" | "amountSatang" | "walletId">,
): SerializedTransaction {
  return {
    toWalletId: null,
    categoryId: null,
    merchant: "Coffee Shop",
    note: null,
    transactionDate: "2026-12-20",
    source: "MANUAL",
    isReconciled: false,
    createdAt: "2026-12-20T09:00:00.000Z",
    updatedAt: "2026-12-20T09:00:00.000Z",
    ...overrides,
  };
}

describe("src/domain/csv-export", () => {
  describe("sanitizeCsvCell", () => {
    it("leaves plain English and Thai strings intact and handles empty strings", () => {
      expect(sanitizeCsvCell("")).toBe("");
      expect(sanitizeCsvCell("Coffee Shop")).toBe("Coffee Shop");
      expect(sanitizeCsvCell("ร้านกาแฟ")).toBe("ร้านกาแฟ");
      expect(sanitizeCsvCell("   leading spaces ok")).toBe("   leading spaces ok");
    });

    it("applies RFC-4180 escaping for commas, quotes, and line breaks", () => {
      expect(sanitizeCsvCell("Cafe, Bar")).toBe('"Cafe, Bar"');
      expect(sanitizeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
      expect(sanitizeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
      expect(sanitizeCsvCell("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
    });

    it("neutralizes CSV formula injection at start and after leading whitespace or control characters", () => {
      expect(sanitizeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
      expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
      expect(sanitizeCsvCell("-2+3")).toBe("'-2+3");
      expect(sanitizeCsvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
      expect(sanitizeCsvCell("\t=1+1")).toBe("'\t=1+1");
      expect(sanitizeCsvCell("\tplain")).toBe("'\tplain");
      expect(sanitizeCsvCell("\rplain")).toBe('"\'\rplain"');
      expect(sanitizeCsvCell("\r=1+1")).toBe('"\'\r=1+1"');
      expect(sanitizeCsvCell("\n=1+1")).toBe('"\'\n=1+1"');
      expect(sanitizeCsvCell("  =HYPERLINK(\"http://evil.test\",\"click\")")).toBe(
        '"\'  =HYPERLINK(""http://evil.test"",""click"")"',
      );
      expect(sanitizeCsvCell(" \t +1+1")).toBe("' \t +1+1");
      expect(sanitizeCsvCell("\u0000=1+1")).toBe("'\u0000=1+1");
      expect(sanitizeCsvCell("\u00A0@SUM(A1)")).toBe("'\u00A0@SUM(A1)");
    });
  });

  describe("buildLedgerCsvFilename", () => {
    it("returns month-scoped filename for valid YYYY-MM months", () => {
      expect(buildLedgerCsvFilename("2026-12")).toBe("maewsave-2026-12.csv");
      expect(buildLedgerCsvFilename("2026-01")).toBe("maewsave-2026-01.csv");
    });

    it("falls back to maewsave-ledger.csv for malformed or traversal inputs", () => {
      expect(buildLedgerCsvFilename("../etc/passwd")).toBe("maewsave-ledger.csv");
      expect(buildLedgerCsvFilename("bad")).toBe("maewsave-ledger.csv");
      expect(buildLedgerCsvFilename("2026-13")).toBe("maewsave-ledger.csv");
      expect(buildLedgerCsvFilename("2026-12\r\nX-Injected")).toBe("maewsave-ledger.csv");
      expect(buildLedgerCsvFilename("")).toBe("maewsave-ledger.csv");
    });
  });

  describe("buildLedgerCsv", () => {
    it("returns UTF-8 BOM plus localized header row only for empty transactions", () => {
      const csv = buildLedgerCsv({
        transactions: [],
        wallets: [],
        categories: [],
        labels: enLabels,
      });

      expect(csv.startsWith(CSV_UTF8_BOM)).toBe(true);
      expect(csv).toBe(
        `${CSV_UTF8_BOM}Date,Type,Merchant,Amount (THB),Wallet,Destination Wallet,Category,Note,Reconciled,Source`,
      );
    });

    it("formats satang cleanly without floats, resolves aliases/categories/transfers, uses CRLF, and neutralizes malicious cells", () => {
      const csv = buildLedgerCsv({
        transactions: [
          makeTx({
            id: "tx-1",
            type: "EXPENSE",
            amountSatang: 6550,
            walletId: "w-bank",
            categoryId: "c-coffee",
            merchant: '=HYPERLINK("http://evil.test","Cafe, Shop")',
            note: "+2+3\nsecond line",
            transactionDate: "2026-12-20",
            source: "AI_SLIP",
            isReconciled: true,
          }),
          makeTx({
            id: "tx-2",
            type: "TRANSFER",
            amountSatang: 120_000,
            walletId: "w-bank",
            toWalletId: "w-card",
            categoryId: "c-coffee", // ignored for transfers
            merchant: "Pay Card A",
            note: null,
            transactionDate: "2026-12-19",
            source: "MANUAL",
            isReconciled: false,
          }),
          makeTx({
            id: "tx-3",
            type: "REFUND",
            amountSatang: 5,
            walletId: "w-missing",
            categoryId: null,
            merchant: "Friend Split",
            note: 'Quote "ok"',
            transactionDate: "2026-12-18",
            source: "STATEMENT",
            isReconciled: true,
          }),
          makeTx({
            id: "tx-4",
            type: "TRANSFER",
            amountSatang: 100,
            walletId: "w-bank",
            toWalletId: "w-deleted",
            categoryId: null,
            merchant: "Transfer Unknown Dest",
            note: null,
            transactionDate: "2026-12-17",
            source: "MANUAL",
            isReconciled: false,
          }),
        ],
        wallets: [
          { id: "w-bank", alias: "Bank A" },
          { id: "w-card", alias: "=Card,A" },
        ],
        categories: [{ id: "c-coffee", name: "Coffee & Snacks" }],
        labels: enLabels,
      });

      expect(csv.startsWith(CSV_UTF8_BOM)).toBe(true);
      const lines = csv.slice(CSV_UTF8_BOM.length).split("\r\n");
      expect(lines).toHaveLength(5);
      expect(lines[0]).toBe(
        "Date,Type,Merchant,Amount (THB),Wallet,Destination Wallet,Category,Note,Reconciled,Source",
      );
      expect(lines[1]).toBe(
        '2026-12-20,Expense,"\'=HYPERLINK(""http://evil.test"",""Cafe, Shop"")",65.50,Bank A,,Coffee & Snacks,"\'+2+3\nsecond line",Yes,AI Slip',
      );
      expect(lines[2]).toBe(
        '2026-12-19,Transfer,Pay Card A,1200.00,Bank A,"\'=Card,A",,,No,Manual',
      );
      expect(lines[3]).toBe(
        '2026-12-18,Refund,Friend Split,0.05,,,Uncategorized,"Quote ""ok""",Yes,Statement',
      );
      expect(lines[4]).toBe(
        "2026-12-17,Transfer,Transfer Unknown Dest,1.00,Bank A,,,,No,Manual",
      );
    });

    it("supports full Thai bilingual labels cleanly with UTF-8 BOM", () => {
      const csv = buildLedgerCsv({
        transactions: [
          makeTx({
            id: "tx-th",
            type: "INCOME",
            amountSatang: 250_005,
            walletId: "w-th",
            categoryId: "c-unknown",
            merchant: "โบนัสสิ้นปี",
            note: "เข้าบัญชีหลัก",
            transactionDate: "2026-12-15",
            source: "RECURRING",
            isReconciled: false,
          }),
        ],
        wallets: [{ id: "w-th", alias: "บัญชีหลัก" }],
        categories: [],
        labels: thLabels,
      });

      expect(csv.startsWith(CSV_UTF8_BOM)).toBe(true);
      const lines = csv.slice(CSV_UTF8_BOM.length).split("\r\n");
      expect(lines).toEqual([
        "วันที่,ประเภท,ร้านค้า / รายการ,จำนวนเงิน (บาท),กระเป๋าเงิน,กระเป๋าปลายทาง,หมวดหมู่,หมายเหตุ,กระทบยอดแล้ว,แหล่งที่มา",
        "2026-12-15,รายรับ,โบนัสสิ้นปี,2500.05,บัญชีหลัก,,ไม่ระบุหมวดหมู่,เข้าบัญชีหลัก,ไม่ใช่,รายการประจำ",
      ]);
    });
  });
});
