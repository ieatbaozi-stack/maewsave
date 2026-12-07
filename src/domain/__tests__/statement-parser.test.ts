import { describe, expect, it } from "vitest";
import { parseCsvStatementTransactions, tokenizeCsv } from "../statement-parser";

describe("src/domain/statement-parser", () => {
  it("tokenizes RFC-4180 CSV with quoted commas, escaped quotes, and CRLF/LF", () => {
    const raw =
      '\uFEFF"Date","Description","Amount"\r\n' +
      '"2026-11-25","Coffee ""Specialty"", Shop","-1,250.50"\r\n' +
      '2026-11-26,"Line 1\nLine 2",500.00\n';

    const rows = tokenizeCsv(raw);
    expect(rows).toEqual([
      ["Date", "Description", "Amount"],
      ["2026-11-25", 'Coffee "Specialty", Shop', "-1,250.50"],
      ["2026-11-26", "Line 1\nLine 2", "500.00"],
    ]);
  });

  it("skips preamble/summary rows, parses English headers with debit/credit columns, and converts to integer satang", () => {
    const csv = [
      "Account Statement Export",
      "Account,Bank A",
      "Period,01/11/2026 - 30/11/2026",
      "",
      "Date,Details,Withdrawal,Deposit,Balance",
      '25/11/2026,"Merchant A, Branch 1","1,250.75",,"48,749.25"',
      '26/11/2026,"Salary Payout",,"25,000.00","73,749.25"',
      '27-11-2026,"Transit Pass",45.00,,',
      '28 Nov 2026,"Refund Credit",,120.50,',
      "Total,,1295.75,25120.50,",
    ].join("\r\n");

    const parsed = parseCsvStatementTransactions(csv);
    expect(parsed).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 125_075,
        transactionDate: "2026-11-25",
        merchant: "Merchant A, Branch 1",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 2_500_000,
        transactionDate: "2026-11-26",
        merchant: "Salary Payout",
        note: null,
      },
      {
        rowIndex: 2,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 4_500,
        transactionDate: "2026-11-27",
        merchant: "Transit Pass",
        note: null,
      },
      {
        rowIndex: 3,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 12_050,
        transactionDate: "2026-11-28",
        merchant: "Refund Credit",
        note: null,
      },
    ]);
  });

  it("parses Thai headers, Buddhist Era years (>= 2500 -> - 543), and signed/parenthesized amount columns", () => {
    const csv = [
      "รายงานรายการเดินบัญชี",
      "วันที่ทำรายการ,รายการ,จำนวนเงิน",
      "25/11/2569 14:20,กาแฟสด,-65.50",
      '26/11/2569,"ค่าเช่าบ้าน","(12,500.00)"',
      "2569-11-27,โอนรับเงิน,+3000.00",
      "28 พ.ย. 2569,ซื้อของใช้,-19.99",
    ].join("\n");

    const parsed = parseCsvStatementTransactions(csv);
    expect(parsed).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 6_550,
        transactionDate: "2026-11-25",
        merchant: "กาแฟสด",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 1_250_000,
        transactionDate: "2026-11-26",
        merchant: "ค่าเช่าบ้าน",
        note: null,
      },
      {
        rowIndex: 2,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 300_000,
        transactionDate: "2026-11-27",
        merchant: "โอนรับเงิน",
        note: null,
      },
      {
        rowIndex: 3,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 1_999,
        transactionDate: "2026-11-28",
        merchant: "ซื้อของใช้",
        note: null,
      },
    ]);
  });

  it("parses Thai debit/credit columns and handles unsigned card statements as EXPENSE", () => {
    const cardCsv = [
      "Date,Merchant,Amount",
      "2026-11-01,Merchant B,199.90",
      "2026-11-02,Merchant C,450.00",
      "2026-11-03,Card Cashback,50.00 CR",
    ].join("\n");

    expect(parseCsvStatementTransactions(cardCsv)).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 19_990,
        transactionDate: "2026-11-01",
        merchant: "Merchant B",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 45_000,
        transactionDate: "2026-11-02",
        merchant: "Merchant C",
        note: null,
      },
      {
        rowIndex: 2,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 5_000,
        transactionDate: "2026-11-03",
        merchant: "Card Cashback",
        note: null,
      },
    ]);
  });

  it("returns empty array when CSV headers cannot be recognized", () => {
    expect(parseCsvStatementTransactions("foo,bar,baz\n1,2,3\n")).toEqual([]);
    expect(parseCsvStatementTransactions("")).toEqual([]);
  });

  it("handles Thai debit/credit columns, BE leap years, invalid dates, and zero rows safely", () => {
    const csv = [
      "วันที่,รายการ,ถอน,ฝาก",
      "29/02/2567,โบนัส,,1500.00",
      "31/02/2569,Invalid Leap Date,100.00,",
      "01/03/2567,Zero Entry,0.00,",
      `02/03/2567,${"M".repeat(150)},42.50,`,
    ].join("\n");

    const parsed = parseCsvStatementTransactions(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      type: "INCOME",
      amountSatang: 150_000,
      transactionDate: "2024-02-29",
      merchant: "โบนัส",
    });
    expect(parsed[1]).toMatchObject({
      type: "EXPENSE",
      amountSatang: 4_250,
      transactionDate: "2024-03-02",
    });
    expect(parsed[1]?.merchant).toHaveLength(120);
  });

  it("handles compound headers like Credit Card and Thai รายการใช้จ่าย without misclassifying as debit/credit columns", () => {
    const enCompoundCsv = [
      "Date,Credit Card,Description,Amount",
      "2026-11-25,Card A,Coffee House,65.50",
      "2026-11-26,Card A,Refund,-10.00",
    ].join("\n");

    expect(parseCsvStatementTransactions(enCompoundCsv)).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 6_550,
        transactionDate: "2026-11-25",
        merchant: "Coffee House",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 1_000,
        transactionDate: "2026-11-26",
        merchant: "Refund",
        note: null,
      },
    ]);

    const thCompoundCsv = [
      "วันที่,รายการใช้จ่าย,จำนวนเงิน",
      "25/11/2569,กาแฟเย็น,-75.00",
      "26/11/2569,โอนเข้า,+500.00",
    ].join("\n");

    expect(parseCsvStatementTransactions(thCompoundCsv)).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 7_500,
        transactionDate: "2026-11-25",
        merchant: "กาแฟเย็น",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 50_000,
        transactionDate: "2026-11-26",
        merchant: "โอนเข้า",
        note: null,
      },
    ]);
  });

  it("classifies CREDIT_CARD bill payments as TRANSFER INBOUND, cashback/redemptions as INCOME, and merchant refunds/reversals as REFUND", () => {
    const creditCardCsv = [
      "Date,Description,Amount",
      "2026-11-05,Coffee Shop A,180.00",
      "2026-11-10,Payment received from Bank A,5000.00 CR",
      "2026-11-11,Payment - Thank You,2500.00 CR",
      "2026-11-12,AUTOPAY DIRECT DEBIT PAYMENT,+1200.00",
      "2026-11-13,ชำระค่าบัตรเครดิตผ่านแอป,3000.00 CR",
      "2026-11-14,รับชำระเงิน,1500.00 CR",
      "2026-11-15,Redemption as Cashback,200.00 CR",
      "2026-11-16,Points Redemption Reward,150.00 CR",
      "2026-11-17,Merchant Refund,400.00 CR",
      "2026-11-18,คืนเงินค่าสินค้า Payment Reversal,300.00 CR",
      "2026-11-19,Cashback คืนเงินโปรโมชัน,50.00 CR",
    ].join("\n");

    const parsed = parseCsvStatementTransactions(creditCardCsv, {
      walletType: "CREDIT_CARD",
    });

    expect(parsed).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "EXPENSE",
        amountSatang: 18_000,
        transactionDate: "2026-11-05",
        merchant: "Coffee Shop A",
        note: null,
      },
      {
        rowIndex: 1,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 500_000,
        transactionDate: "2026-11-10",
        merchant: "Payment received from Bank A",
        note: null,
      },
      {
        rowIndex: 2,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 250_000,
        transactionDate: "2026-11-11",
        merchant: "Payment - Thank You",
        note: null,
      },
      {
        rowIndex: 3,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 120_000,
        transactionDate: "2026-11-12",
        merchant: "AUTOPAY DIRECT DEBIT PAYMENT",
        note: null,
      },
      {
        rowIndex: 4,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 300_000,
        transactionDate: "2026-11-13",
        merchant: "ชำระค่าบัตรเครดิตผ่านแอป",
        note: null,
      },
      {
        rowIndex: 5,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 150_000,
        transactionDate: "2026-11-14",
        merchant: "รับชำระเงิน",
        note: null,
      },
      {
        rowIndex: 6,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 20_000,
        transactionDate: "2026-11-15",
        merchant: "Redemption as Cashback",
        note: null,
      },
      {
        rowIndex: 7,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 15_000,
        transactionDate: "2026-11-16",
        merchant: "Points Redemption Reward",
        note: null,
      },
      {
        rowIndex: 8,
        batchIndex: 0,
        type: "REFUND",
        amountSatang: 40_000,
        transactionDate: "2026-11-17",
        merchant: "Merchant Refund",
        note: null,
      },
      {
        rowIndex: 9,
        batchIndex: 0,
        type: "REFUND",
        amountSatang: 30_000,
        transactionDate: "2026-11-18",
        merchant: "คืนเงินค่าสินค้า Payment Reversal",
        note: null,
      },
      {
        rowIndex: 10,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 5_000,
        transactionDate: "2026-11-19",
        merchant: "Cashback คืนเงินโปรโมชัน",
        note: null,
      },
    ]);

    // Credit row with "Payment - Thank You" on CREDIT_CARD -> TRANSFER INBOUND
    const thankYouCr = parseCsvStatementTransactions(
      "Date,Description,Credit\n2026-11-11,Payment - Thank You,2500.00\n",
      { walletType: "CREDIT_CARD" },
    );
    expect(thankYouCr).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "TRANSFER",
        transferDirection: "INBOUND",
        amountSatang: 250_000,
        transactionDate: "2026-11-11",
        merchant: "Payment - Thank You",
        note: null,
      },
    ]);

    // Same CSV on BANK_CASH keeps "Payment received" as INCOME
    const bankParsed = parseCsvStatementTransactions(
      "Date,Description,Credit\n2026-11-10,Payment received from Client,5000.00\n",
      { walletType: "BANK_CASH" },
    );
    expect(bankParsed).toEqual([
      {
        rowIndex: 0,
        batchIndex: 0,
        type: "INCOME",
        amountSatang: 500_000,
        transactionDate: "2026-11-10",
        merchant: "Payment received from Client",
        note: null,
      },
    ]);
  });
});
