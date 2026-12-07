import { describe, expect, it } from "vitest";
import {
  aiTextParseSchema,
  createCategorySchema,
  createRecurringRuleSchema,
  createWalletSchema,
  geminiQuickInputOutputSchema,
  geminiStatementExtractionOutputSchema,
  isSafePushEndpointUrl,
  ledgerQuerySchema,
  markRecurringPaidSchema,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
  reconcileConfirmSchema,
  transactionPayloadSchema,
  updateCategorySchema,
  updateRecurringRuleSchema,
  updateWalletSchema,
  walletQuerySchema,
} from "../finance";

const WALLET_A = "11111111-1111-4111-8111-111111111111";
const WALLET_B = "22222222-2222-4222-8222-222222222222";
const CAT_A = "33333333-3333-4333-8333-333333333333";

describe("src/lib/validation/finance", () => {
  it("strips statementDay and dueDay for non-CREDIT_CARD wallets", () => {
    const parsed = createWalletSchema.parse({
      alias: "Bank A",
      type: "BANK_CASH",
      statementDay: 15,
      dueDay: 5,
      initialBalanceSatang: 50_000,
    });

    expect(parsed.statementDay).toBeNull();
    expect(parsed.dueDay).toBeNull();
    expect(parsed.initialBalanceSatang).toBe(50_000);
  });

  it("keeps statementDay and dueDay for CREDIT_CARD wallets and rejects out-of-range days", () => {
    const valid = createWalletSchema.parse({
      alias: "Card A",
      type: "CREDIT_CARD",
      statementDay: 25,
      dueDay: 15,
    });
    expect(valid.statementDay).toBe(25);
    expect(valid.dueDay).toBe(15);

    expect(
      createWalletSchema.safeParse({
        alias: "Card Bad",
        type: "CREDIT_CARD",
        statementDay: 32,
      }).success,
    ).toBe(false);
  });

  it("rejects empty update payloads and invalid category icons", () => {
    expect(updateWalletSchema.safeParse({}).success).toBe(false);
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
    expect(
      createCategorySchema.safeParse({
        name: "Food",
        type: "EXPENSE",
        icon: "evil-xss",
      }).success,
    ).toBe(false);
  });

  it("enforces transfer invariants and rejects float amounts, impossible dates, and year 0000", () => {
    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 6550,
        walletId: WALLET_A,
        categoryId: CAT_A,
        merchant: "Coffee Shop",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(true);

    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 65.5,
        walletId: WALLET_A,
        merchant: "Coffee Shop",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_A,
        merchant: "Self Transfer",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "TRANSFER",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        categoryId: CAT_A,
        merchant: "Pay Card A",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 10_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        merchant: "Shop",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 10_000,
        walletId: WALLET_A,
        merchant: "Shop",
        transactionDate: "2026-02-29",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 10_000,
        walletId: WALLET_A,
        merchant: "Shop",
        transactionDate: "0000-01-01",
      }).success,
    ).toBe(false);

    expect(
      transactionPayloadSchema.safeParse({
        type: "TRANSFER",
        amountSatang: 100_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        merchant: "Pay Card A",
        transactionDate: "2026-11-25",
      }).success,
    ).toBe(true);
  });

  it("validates ledger and wallet query parameters strictly", () => {
    expect(ledgerQuerySchema.safeParse({ month: "2026-11", overview: "1" }).success).toBe(true);
    expect(ledgerQuerySchema.safeParse({ month: "0000-01" }).success).toBe(false);
    expect(ledgerQuerySchema.safeParse({ month: "2026-13" }).success).toBe(false);
    expect(ledgerQuerySchema.safeParse({ overview: "yes" }).success).toBe(false);
    expect(ledgerQuerySchema.safeParse({ limit: "999" }).success).toBe(false);

    expect(walletQuerySchema.safeParse({ includeInactive: "false" }).success).toBe(true);
    expect(walletQuerySchema.safeParse({ includeInactive: "invalid" }).success).toBe(false);
  });

  it("validates recurring rule schemas including MONTHLY/YEARLY billingMonth invariants and satang integers", () => {
    expect(
      createRecurringRuleSchema.safeParse({
        title: "Streaming Sub",
        amountSatang: 39_900,
        walletId: WALLET_A,
        categoryId: CAT_A,
        frequency: "MONTHLY",
        billingDay: 15,
        actionType: "AUTO_CHARGE",
      }).success,
    ).toBe(true);

    expect(
      createRecurringRuleSchema.safeParse({
        title: "Annual Insurance",
        amountSatang: 1_200_000,
        walletId: WALLET_A,
        frequency: "YEARLY",
        billingDay: 29,
        billingMonth: 2,
        actionType: "MANUAL_PAY",
      }).success,
    ).toBe(true);

    // YEARLY without billingMonth rejected
    expect(
      createRecurringRuleSchema.safeParse({
        title: "Annual Tax",
        amountSatang: 500_000,
        walletId: WALLET_A,
        frequency: "YEARLY",
        billingDay: 31,
        actionType: "MANUAL_PAY",
      }).success,
    ).toBe(false);

    // MONTHLY with non-null billingMonth rejected
    expect(
      createRecurringRuleSchema.safeParse({
        title: "Bad Monthly",
        amountSatang: 500_000,
        walletId: WALLET_A,
        frequency: "MONTHLY",
        billingDay: 10,
        billingMonth: 3,
        actionType: "AUTO_CHARGE",
      }).success,
    ).toBe(false);

    // Float satang, day 32, empty update rejected
    expect(
      createRecurringRuleSchema.safeParse({
        title: "Float",
        amountSatang: 99.5,
        walletId: WALLET_A,
        frequency: "MONTHLY",
        billingDay: 10,
        actionType: "AUTO_CHARGE",
      }).success,
    ).toBe(false);
    expect(
      createRecurringRuleSchema.safeParse({
        title: "Bad Day",
        amountSatang: 1000,
        walletId: WALLET_A,
        frequency: "MONTHLY",
        billingDay: 32,
        actionType: "AUTO_CHARGE",
      }).success,
    ).toBe(false);
    expect(updateRecurringRuleSchema.safeParse({}).success).toBe(false);
    expect(
      updateRecurringRuleSchema.safeParse({ amountSatang: 45_000 }).success,
    ).toBe(true);
    expect(markRecurringPaidSchema.safeParse({}).success).toBe(true);
    expect(
      markRecurringPaidSchema.safeParse({
        expectedNextRunDate: "2026-12-06",
        paidDate: "2026-12-06",
        amountSatang: 50_000,
        note: "Paid via prompt transfer",
      }).success,
    ).toBe(true);
    expect(
      markRecurringPaidSchema.safeParse({ expectedNextRunDate: "2026-02-29" }).success,
    ).toBe(false);
    expect(
      markRecurringPaidSchema.safeParse({ paidDate: "2026-02-29" }).success,
    ).toBe(false);
  });

  it("enforces strict HTTPS SSRF-safe validation on Web Push endpoints and keys", () => {
    const validEndpoints = [
      "https://web.push.apple.com/Q/AbCdEf123456",
      "https://api.push.apple.com/3/device/abc123",
      "https://fcm.googleapis.com/fcm/send/token123",
      "https://android.googleapis.com/gcm/send/token123",
      "https://updates.push.services.mozilla.com/wpush/v2/token123",
      "https://wns2-bl2p.notify.windows.com/w/?token=abc123",
    ];
    const validKeys = {
      p256dh: Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 0x42)]).toString(
        "base64url",
      ),
      auth: Buffer.alloc(16, 0x41).toString("base64url"),
    };

    for (const validEndpoint of validEndpoints) {
      expect(
        pushSubscriptionSchema.safeParse({
          endpoint: validEndpoint,
          keys: validKeys,
        }).success,
      ).toBe(true);
      expect(
        pushUnsubscribeSchema.safeParse({ endpoint: validEndpoint }).success,
      ).toBe(true);
    }

    const unsafeUrls = [
      "http://web.push.apple.com/push",
      "https://user:pass@web.push.apple.com/push",
      "https://web.push.apple.com:8443/push",
      "https://web.push.apple.com/push#fragment",
      "https://example.com/push",
      "https://evilpush.apple.com/push",
      "https://notify.windows.com/push",
      "https://localhost/push",
      "https://sub.localhost/push",
      "https://printer.local/push",
      "https://metadata.internal/push",
      "https://redis/push",
      "https://127.0.0.1/push",
      "https://10.0.0.5/push",
      "https://172.16.0.1/push",
      "https://192.168.1.10/push",
      "https://169.254.169.254/latest/meta-data",
      "https://100.64.0.1/push",
      "https://0.0.0.0/push",
      "https://[::1]/push",
      "https://[fc00::1]/push",
      "https://[fd12:3456::1]/push",
      "https://[fe80::1]/push",
      `https://web.push.apple.com/${"a".repeat(2050)}`,
    ];

    for (const url of unsafeUrls) {
      expect(isSafePushEndpointUrl(url)).toBe(false);
      expect(
        pushSubscriptionSchema.safeParse({ endpoint: url, keys: validKeys }).success,
      ).toBe(false);
    }

    // Invalid p256dh: too short, wrong length, or not starting with 0x04 uncompressed point byte
    const non04P256dh = Buffer.concat([Buffer.from([0x02]), Buffer.alloc(64, 1)]).toString(
      "base64url",
    );
    const wrongLenP256dh = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(31, 1)]).toString(
      "base64url",
    );
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: validEndpoints[0],
        keys: { p256dh: "short", auth: validKeys.auth },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: validEndpoints[0],
        keys: { p256dh: non04P256dh, auth: validKeys.auth },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: validEndpoints[0],
        keys: { p256dh: wrongLenP256dh, auth: validKeys.auth },
      }).success,
    ).toBe(false);

    // Invalid auth: < 16 bytes
    const shortAuth = Buffer.alloc(12, 1).toString("base64url");
    expect(
      pushSubscriptionSchema.safeParse({
        endpoint: validEndpoints[0],
        keys: { p256dh: validKeys.p256dh, auth: shortAuth },
      }).success,
    ).toBe(false);
  });

  it("validates transaction source values and Phase 3 AI/reconcile schemas", () => {
    expect(
      transactionPayloadSchema.parse({
        type: "EXPENSE",
        amountSatang: 6550,
        walletId: WALLET_A,
        merchant: "Cafe",
        transactionDate: "2026-11-25",
      }).source,
    ).toBe("MANUAL");

    expect(
      transactionPayloadSchema.parse({
        type: "EXPENSE",
        amountSatang: 6550,
        walletId: WALLET_A,
        merchant: "Cafe",
        transactionDate: "2026-11-25",
        source: "AI_SLIP",
      }).source,
    ).toBe("AI_SLIP");

    expect(
      transactionPayloadSchema.safeParse({
        type: "EXPENSE",
        amountSatang: 6550,
        walletId: WALLET_A,
        merchant: "Cafe",
        transactionDate: "2026-11-25",
        source: "STATEMENT",
      }).success,
    ).toBe(false);

    expect(aiTextParseSchema.safeParse({ text: "กาแฟ 65.50" }).success).toBe(true);
    expect(aiTextParseSchema.safeParse({ text: "   " }).success).toBe(false);

    expect(
      geminiQuickInputOutputSchema.safeParse({
        type: "EXPENSE",
        amountBaht: "65.50",
        merchant: "Coffee Shop",
      }).success,
    ).toBe(true);

    expect(
      geminiStatementExtractionOutputSchema.safeParse({
        transactions: [
          {
            type: "EXPENSE",
            amountBaht: "125.00",
            transactionDate: "2026-11-25",
            merchant: "Merchant A",
          },
        ],
      }).success,
    ).toBe(true);

    const txId = "44444444-4444-4444-8444-444444444444";
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          { action: "LINK", candidateId: "cand-0", transactionId: txId },
          {
            action: "CREATE",
            candidateId: "cand-1",
            type: "EXPENSE",
            amountSatang: 12_500,
            categoryId: CAT_A,
            merchant: "Merchant A",
            transactionDate: "2026-11-25",
          },
          { action: "SKIP", candidateId: "cand-2" },
        ],
      }).success,
    ).toBe(true);

    // Reject duplicate LINK transactionId in same confirm batch
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          { action: "LINK", candidateId: "cand-0", transactionId: txId },
          { action: "LINK", candidateId: "cand-1", transactionId: txId },
        ],
      }).success,
    ).toBe(false);

    // Reject self-transfer in CREATE (toWalletId === walletId)
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "cand-0",
            type: "TRANSFER",
            amountSatang: 10_000,
            toWalletId: WALLET_A,
            merchant: "Self",
            transactionDate: "2026-11-25",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("validates inbound/outbound TRANSFER direction and geminiStatementRowSchema transferDirection", () => {
    const aiParsed = geminiStatementExtractionOutputSchema.parse({
      transactions: [
        {
          type: "TRANSFER",
          transferDirection: "INBOUND",
          amountBaht: "5000.00",
          transactionDate: "2026-11-25",
          merchant: "Payment received",
        },
        {
          type: "EXPENSE",
          amountBaht: "65.50",
          transactionDate: "2026-11-25",
          merchant: "Coffee",
        },
      ],
    });
    expect(aiParsed.transactions[0]?.transferDirection).toBe("INBOUND");
    expect(aiParsed.transactions[1]?.transferDirection).toBeNull();

    // Valid inbound transfer (fromWalletId only)
    const inboundValid = reconcileConfirmSchema.safeParse({
      walletId: WALLET_A,
      actions: [
        {
          action: "CREATE",
          candidateId: "cand-in",
          type: "TRANSFER",
          amountSatang: 500_000,
          fromWalletId: WALLET_B,
          toWalletId: null,
          merchant: "Payment received",
          transactionDate: "2026-11-25",
        },
      ],
    });
    expect(inboundValid.success).toBe(true);

    // Valid outbound transfer (toWalletId only)
    const outboundValid = reconcileConfirmSchema.safeParse({
      walletId: WALLET_A,
      actions: [
        {
          action: "CREATE",
          candidateId: "cand-out",
          type: "TRANSFER",
          amountSatang: 500_000,
          toWalletId: WALLET_B,
          merchant: "Transfer to Card",
          transactionDate: "2026-11-25",
        },
      ],
    });
    expect(outboundValid.success).toBe(true);

    // Invalid: both fromWalletId and toWalletId set
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "cand-both",
            type: "TRANSFER",
            amountSatang: 500_000,
            fromWalletId: WALLET_B,
            toWalletId: WALLET_B,
            merchant: "Both set",
            transactionDate: "2026-11-25",
          },
        ],
      }).success,
    ).toBe(false);

    // Invalid: neither fromWalletId nor toWalletId set
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "cand-neither",
            type: "TRANSFER",
            amountSatang: 500_000,
            fromWalletId: null,
            toWalletId: null,
            merchant: "Neither set",
            transactionDate: "2026-11-25",
          },
        ],
      }).success,
    ).toBe(false);

    // Invalid: fromWalletId === walletId
    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "cand-self-from",
            type: "TRANSFER",
            amountSatang: 500_000,
            fromWalletId: WALLET_A,
            merchant: "Self from",
            transactionDate: "2026-11-25",
          },
        ],
      }).success,
    ).toBe(false);

    // Invalid: fromWalletId on EXPENSE, INCOME, or REFUND
    for (const nonTransferType of ["EXPENSE", "INCOME", "REFUND"] as const) {
      expect(
        reconcileConfirmSchema.safeParse({
          walletId: WALLET_A,
          actions: [
            {
              action: "CREATE",
              candidateId: "cand-non-transfer",
              type: nonTransferType,
              amountSatang: 10_000,
              fromWalletId: WALLET_B,
              merchant: "Non transfer",
              transactionDate: "2026-11-25",
            },
          ],
        }).success,
      ).toBe(false);
    }
  });

  it("supports REFUND across transactionPayloadSchema, ledgerQuerySchema, AI schemas, and reconcileConfirmSchema", () => {
    expect(
      transactionPayloadSchema.safeParse({
        type: "REFUND",
        amountSatang: 25_000,
        walletId: WALLET_A,
        categoryId: CAT_A,
        merchant: "Friend Split Payback",
        transactionDate: "2026-12-07",
      }).success,
    ).toBe(true);

    expect(
      transactionPayloadSchema.safeParse({
        type: "REFUND",
        amountSatang: 25_000,
        walletId: WALLET_A,
        toWalletId: WALLET_B,
        merchant: "Invalid Refund Transfer",
        transactionDate: "2026-12-07",
      }).success,
    ).toBe(false);

    expect(ledgerQuerySchema.safeParse({ type: "REFUND" }).success).toBe(true);

    expect(
      geminiQuickInputOutputSchema.safeParse({
        type: "REFUND",
        amountBaht: "250.00",
        categoryNameOrId: "Food & Drink",
        merchant: "Friend A",
      }).success,
    ).toBe(true);

    expect(
      geminiStatementExtractionOutputSchema.safeParse({
        transactions: [
          {
            type: "REFUND",
            amountBaht: "400.00",
            transactionDate: "2026-12-07",
            merchant: "Merchant Refund",
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      reconcileConfirmSchema.safeParse({
        walletId: WALLET_A,
        actions: [
          {
            action: "CREATE",
            candidateId: "cand-refund",
            type: "REFUND",
            amountSatang: 40_000,
            categoryId: CAT_A,
            merchant: "Merchant Refund",
            transactionDate: "2026-12-07",
          },
        ],
      }).success,
    ).toBe(true);
  });
});
