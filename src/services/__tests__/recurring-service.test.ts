import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";

const mockSendPushNotificationToUser = vi.fn();
const mockIsWebPushConfigured = vi.fn();

vi.mock("../push", () => ({
  isWebPushConfigured: () => mockIsWebPushConfigured(),
  sendPushNotificationToUser: (...args: unknown[]) =>
    mockSendPushNotificationToUser(...args),
}));

import {
  createRecurringRule,
  deleteRecurringRule,
  getBillsOverview,
  markRecurringBillPaid,
  MAX_RECURRING_RULES_PER_USER,
  processDailyRecurringCron,
  updateRecurringRule,
} from "../recurring";

const USER_1 = "user-1";
const WALLET_A = "11111111-1111-4111-8111-111111111111";
const CAT_EXPENSE = "33333333-3333-4333-8333-333333333333";
const RULE_1 = "55555555-5555-4555-8555-555555555555";
const TX_1 = "66666666-6666-4666-8666-666666666666";

function createSelectChain(results: unknown[][]) {
  let callIndex = 0;
  return vi.fn(() => {
    const nextRows = () => results[callIndex++] ?? [];
    const whereReturn = {
      limit: vi.fn(async () => nextRows()),
      orderBy: vi.fn(() => ({
        limit: vi.fn(async () => nextRows()),
      })),
      then: (resolve: (value: unknown[]) => void) => resolve(nextRows()),
    };
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => whereReturn),
        innerJoin: vi.fn(() => ({
          where: vi.fn(() => whereReturn),
        })),
      })),
    };
  });
}

describe("src/services/recurring", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsWebPushConfigured.mockReturnValue(true);
    mockSendPushNotificationToUser.mockResolvedValue({
      configured: true,
      attempted: 1,
      sent: 1,
      removed: 0,
      failed: 0,
    });
  });

  it("getBillsOverview batches rules, wallets, and EXPENSE categories in ONE round-trip", async () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    const db = {
      select: createSelectChain([
        [
          {
            id: RULE_1,
            userId: USER_1,
            title: "Rent",
            amountSatang: 1_200_000,
            walletId: WALLET_A,
            categoryId: CAT_EXPENSE,
            frequency: "MONTHLY",
            billingDay: 7,
            billingMonth: null,
            actionType: "MANUAL_PAY",
            nextRunDate: "2026-12-07",
            lastRemindedDate: null,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
        [
          {
            id: WALLET_A,
            userId: USER_1,
            alias: "Bank A",
            type: "BANK_CASH",
            statementDay: null,
            dueDay: null,
            initialBalanceSatang: 5_000_000,
            isActive: true,
            createdAt: now,
          },
        ],
        [
          {
            id: CAT_EXPENSE,
            userId: USER_1,
            name: "Housing",
            type: "EXPENSE",
            icon: "home",
            createdAt: now,
          },
        ],
      ]),
      batch: vi.fn(async (queries: unknown[]) => Promise.all(queries)),
    } as unknown as Database;

    const overview = await getBillsOverview(db, USER_1, {
      referenceDateIso: "2026-12-06",
    });

    expect(overview.referenceDateIso).toBe("2026-12-06");
    expect(overview.rules).toHaveLength(1);
    expect(overview.upcomingManualBills).toEqual([
      {
        id: RULE_1,
        title: "Rent",
        amountSatang: 1_200_000,
        walletId: WALLET_A,
        categoryId: CAT_EXPENSE,
        nextRunDate: "2026-12-07",
        daysUntilDue: 1,
        status: "UPCOMING",
      },
    ]);
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.batch).mock.calls[0]?.[0]).toHaveLength(3);
  });

  it("enforces rule cap, active wallet ownership, and EXPENSE-only category on createRecurringRule", async () => {
    const cappedDb = {
      select: createSelectChain([[{ total: MAX_RECURRING_RULES_PER_USER }]]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createRecurringRule(cappedDb, USER_1, {
        title: "Sub",
        amountSatang: 19_900,
        walletId: WALLET_A,
        categoryId: null,
        frequency: "MONTHLY",
        billingDay: 10,
        billingMonth: null,
        actionType: "AUTO_CHARGE",
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED", status: 409 });

    const incomeCatDb = {
      select: createSelectChain([
        [{ total: 1 }],
        [{ id: WALLET_A, isActive: true }],
        [{ id: CAT_EXPENSE, type: "INCOME" }],
      ]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createRecurringRule(incomeCatDb, USER_1, {
        title: "Sub",
        amountSatang: 19_900,
        walletId: WALLET_A,
        categoryId: CAT_EXPENSE,
        frequency: "MONTHLY",
        billingDay: 10,
        billingMonth: null,
        actionType: "AUTO_CHARGE",
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Backdated explicit nextRunDate (> 31 days before today) rejected (400)
    const backdateDb = {
      select: createSelectChain([
        [{ total: 1 }],
        [{ id: WALLET_A, isActive: true }],
      ]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      createRecurringRule(
        backdateDb,
        USER_1,
        {
          title: "Backdate Attempt",
          amountSatang: 10_000,
          walletId: WALLET_A,
          categoryId: null,
          frequency: "MONTHLY",
          billingDay: 1,
          billingMonth: null,
          actionType: "AUTO_CHARGE",
          nextRunDate: "2026-10-01",
          isActive: true,
        },
        { referenceDateIso: "2026-12-06" },
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("updates recurring rules non-retroactively without touching transactions and recomputes nextRunDate only on schedule change", async () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    const existingRow = {
      id: RULE_1,
      userId: USER_1,
      title: "Streaming Sub",
      amountSatang: 29_900,
      walletId: WALLET_A,
      categoryId: CAT_EXPENSE,
      frequency: "MONTHLY" as const,
      billingDay: 15,
      billingMonth: null,
      actionType: "AUTO_CHARGE" as const,
      nextRunDate: "2026-12-15",
      lastRemindedDate: "2026-12-12",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const setSpy = vi.fn(() => ({
      where: vi.fn(() => ({
        returning: vi.fn(async () => [
          {
            ...existingRow,
            amountSatang: 34_900,
          },
        ]),
      })),
    }));

    const priceOnlyDb = {
      select: createSelectChain([[existingRow], [{ id: WALLET_A, isActive: true }]]),
      update: vi.fn(() => ({ set: setSpy })),
      insert: vi.fn(),
      delete: vi.fn(),
    } as unknown as Database;

    const updated = await updateRecurringRule(
      priceOnlyDb,
      USER_1,
      RULE_1,
      { amountSatang: 34_900 },
      { referenceDateIso: "2026-12-06" },
    );

    expect(updated.amountSatang).toBe(34_900);
    expect(setSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        amountSatang: 34_900,
        nextRunDate: "2026-12-15",
        lastRemindedDate: "2026-12-12",
      }),
    );

    // Schedule change recomputes nextRunDate & resets lastRemindedDate
    const setScheduleSpy = vi.fn(() => ({
      where: vi.fn(() => ({
        returning: vi.fn(async () => [
          {
            ...existingRow,
            billingDay: 20,
            nextRunDate: "2026-12-20",
            lastRemindedDate: null,
          },
        ]),
      })),
    }));

    const scheduleDb = {
      select: createSelectChain([[existingRow], [{ id: WALLET_A, isActive: true }]]),
      update: vi.fn(() => ({ set: setScheduleSpy })),
    } as unknown as Database;

    await updateRecurringRule(
      scheduleDb,
      USER_1,
      RULE_1,
      { billingDay: 20 },
      { referenceDateIso: "2026-12-06" },
    );

    expect(setScheduleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        billingDay: 20,
        nextRunDate: "2026-12-20",
        lastRemindedDate: null,
      }),
    );

    // Pausing or editing title/amount on an existing archived wallet succeeds
    const archivedExistingDb = {
      select: createSelectChain([
        [existingRow],
        [{ id: WALLET_A, isActive: false }],
      ]),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => [{ ...existingRow, isActive: false }]),
          })),
        })),
      })),
    } as unknown as Database;

    await expect(
      updateRecurringRule(archivedExistingDb, USER_1, RULE_1, {
        isActive: false,
        walletId: WALLET_A,
      }),
    ).resolves.toMatchObject({ isActive: false });

    // Activating a paused rule on an archived wallet is rejected (400)
    const pausedRuleRow = { ...existingRow, isActive: false };
    const activateArchivedDb = {
      select: createSelectChain([
        [pausedRuleRow],
        [{ id: WALLET_A, isActive: false }],
      ]),
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateRecurringRule(activateArchivedDb, USER_1, RULE_1, { isActive: true }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Switching to another archived wallet is rejected (400)
    const WALLET_B = "22222222-2222-4222-8222-222222222222";
    const switchArchivedDb = {
      select: createSelectChain([
        [existingRow],
        [{ id: WALLET_B, isActive: false }],
      ]),
      update: vi.fn(),
    } as unknown as Database;

    await expect(
      updateRecurringRule(switchArchivedDb, USER_1, RULE_1, { walletId: WALLET_B }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("deleteRecurringRule returns 404 when rule does not exist for user", async () => {
    const db = {
      delete: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi.fn(async () => []),
        })),
      })),
    } as unknown as Database;

    await expect(deleteRecurringRule(db, USER_1, RULE_1)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("markRecurringBillPaid executes single-statement CTE and returns 409 CONFLICT on concurrent double-claim", async () => {
    const now = new Date("2026-12-06T00:00:00.000Z");
    const ruleRow = {
      id: RULE_1,
      userId: USER_1,
      title: "Monthly Rent",
      amountSatang: 1_200_000,
      walletId: WALLET_A,
      categoryId: CAT_EXPENSE,
      frequency: "MONTHLY" as const,
      billingDay: 31,
      billingMonth: null,
      actionType: "MANUAL_PAY" as const,
      nextRunDate: "2026-12-31",
      lastRemindedDate: "2026-12-28",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const okDb = {
      select: createSelectChain([[{ rule: ruleRow, walletIsActive: true }]]),
      execute: vi.fn(async () => ({
        rows: [
          {
            rule_id: RULE_1,
            rule_user_id: USER_1,
            rule_title: "Monthly Rent",
            rule_amount_satang: "1200000",
            rule_wallet_id: WALLET_A,
            rule_category_id: CAT_EXPENSE,
            rule_frequency: "MONTHLY",
            rule_billing_day: 31,
            rule_billing_month: null,
            rule_action_type: "MANUAL_PAY",
            rule_next_run_date: "2027-01-31",
            rule_last_reminded_date: null,
            rule_is_active: true,
            rule_created_at: now,
            rule_updated_at: now,
            tx_id: TX_1,
            tx_type: "EXPENSE",
            tx_amount_satang: "1200000",
            tx_wallet_id: WALLET_A,
            tx_to_wallet_id: null,
            tx_category_id: CAT_EXPENSE,
            tx_merchant: "Monthly Rent",
            tx_note: null,
            tx_transaction_date: "2026-12-06",
            tx_source: "RECURRING",
            tx_is_reconciled: false,
            tx_created_at: now,
            tx_updated_at: now,
          },
        ],
      })),
    } as unknown as Database;

    const result = await markRecurringBillPaid(
      okDb,
      USER_1,
      RULE_1,
      {},
      { referenceDateIso: "2026-12-06" },
    );

    expect(result.rule.nextRunDate).toBe("2027-01-31");
    expect(result.rule.lastRemindedDate).toBeNull();
    expect(result.transaction).toMatchObject({
      id: TX_1,
      type: "EXPENSE",
      amountSatang: 1_200_000,
      source: "RECURRING",
      transactionDate: "2026-12-06",
    });

    // Stale expectedNextRunDate -> 409 CONFLICT without calling db.execute
    const staleDb = {
      select: createSelectChain([[{ rule: ruleRow, walletIsActive: true }]]),
      execute: vi.fn(),
    } as unknown as Database;

    await expect(
      markRecurringBillPaid(
        staleDb,
        USER_1,
        RULE_1,
        { expectedNextRunDate: "2026-11-30" },
        { referenceDateIso: "2026-12-06" },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });
    expect(staleDb.execute).not.toHaveBeenCalled();

    // Concurrent loser: CTE returns 0 rows -> 409 CONFLICT
    const conflictDb = {
      select: createSelectChain([[{ rule: ruleRow, walletIsActive: true }]]),
      execute: vi.fn(async () => ({ rows: [] })),
    } as unknown as Database;

    await expect(
      markRecurringBillPaid(
        conflictDb,
        USER_1,
        RULE_1,
        {},
        { referenceDateIso: "2026-12-06" },
      ),
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });

    // Archived wallet -> 400 VALIDATION_ERROR
    const archivedWalletDb = {
      select: createSelectChain([[{ rule: ruleRow, walletIsActive: false }]]),
      execute: vi.fn(),
    } as unknown as Database;

    await expect(
      markRecurringBillPaid(archivedWalletDb, USER_1, RULE_1),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("processDailyRecurringCron executes AUTO_CHARGE atomically and deduplicates MANUAL_PAY push reminders", async () => {
    const now = new Date("2026-12-06T00:00:00.000Z");
    const autoRule = {
      id: RULE_1,
      userId: USER_1,
      title: "Streaming Sub",
      amountSatang: 39_900,
      walletId: WALLET_A,
      categoryId: CAT_EXPENSE,
      frequency: "MONTHLY" as const,
      billingDay: 6,
      billingMonth: null,
      actionType: "AUTO_CHARGE" as const,
      nextRunDate: "2026-12-06",
      lastRemindedDate: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const manualRule = {
      ...autoRule,
      id: "77777777-7777-4777-8777-777777777777",
      title: "Phone Bill",
      amountSatang: 69_900,
      actionType: "MANUAL_PAY" as const,
      nextRunDate: "2026-12-07", // 1 day before 2026-12-06 -> matches reminder
      lastRemindedDate: null,
    };

    const db = {
      select: createSelectChain([[{ rule: autoRule }], [{ rule: manualRule }]]),
      execute: vi.fn(async () => ({
        rows: [
          {
            rule_id: RULE_1,
            rule_user_id: USER_1,
            rule_title: "Streaming Sub",
            rule_amount_satang: "39900",
            rule_wallet_id: WALLET_A,
            rule_category_id: CAT_EXPENSE,
            rule_frequency: "MONTHLY",
            rule_billing_day: 6,
            rule_billing_month: null,
            rule_action_type: "AUTO_CHARGE",
            rule_next_run_date: "2027-01-06",
            rule_last_reminded_date: null,
            rule_is_active: true,
            rule_created_at: now,
            rule_updated_at: now,
            tx_id: TX_1,
            tx_type: "EXPENSE",
            tx_amount_satang: "39900",
            tx_wallet_id: WALLET_A,
            tx_to_wallet_id: null,
            tx_category_id: CAT_EXPENSE,
            tx_merchant: "Streaming Sub",
            tx_note: null,
            tx_transaction_date: "2026-12-06",
            tx_source: "RECURRING",
            tx_is_reconciled: false,
            tx_created_at: now,
            tx_updated_at: now,
          },
        ],
      })),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => [{ id: manualRule.id }]),
          })),
        })),
      })),
    } as unknown as Database;

    const summary = await processDailyRecurringCron(db, "2026-12-06");

    expect(summary).toEqual({
      todayIso: "2026-12-06",
      autoChargeDueFound: 1,
      autoChargeCreated: 1,
      autoChargeSkipped: 0,
      manualRemindersMatched: 1,
      manualRemindersSent: 1,
      manualRemindersSkipped: 0,
      pushNotificationsDelivered: 1,
      pushSubscriptionsRemoved: 0,
      pushConfigured: true,
    });
    expect(mockSendPushNotificationToUser).toHaveBeenCalledWith(db, USER_1, {
      title: "maewsave · Bill due tomorrow",
      body: "Phone Bill · ฿699.00",
      url: "/bills",
      tag: `maewsave-bill-${manualRule.id}-2026-12-07`,
    });

    // If atomic claim loses race (0 rows returned), push is NOT sent
    mockSendPushNotificationToUser.mockClear();
    const raceLostDb = {
      select: createSelectChain([[], [{ rule: manualRule }]]),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => []),
          })),
        })),
      })),
    } as unknown as Database;

    const raceSummary = await processDailyRecurringCron(raceLostDb, "2026-12-06");
    expect(raceSummary.manualRemindersSent).toBe(0);
    expect(raceSummary.manualRemindersSkipped).toBe(1);
    expect(mockSendPushNotificationToUser).not.toHaveBeenCalled();
  });

  it("isolates per-rule errors in processDailyRecurringCron so remaining rules still execute", async () => {
    const now = new Date("2026-12-06T00:00:00.000Z");
    const autoBad = {
      id: RULE_1,
      userId: USER_1,
      title: "Failing Auto Rule",
      amountSatang: 10_000,
      walletId: WALLET_A,
      categoryId: CAT_EXPENSE,
      frequency: "MONTHLY" as const,
      billingDay: 6,
      billingMonth: null,
      actionType: "AUTO_CHARGE" as const,
      nextRunDate: "2026-12-06",
      lastRemindedDate: null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const autoGood = {
      ...autoBad,
      id: "88888888-8888-4888-8888-888888888888",
      title: "Healthy Auto Rule",
    };

    const manualBad = {
      ...autoBad,
      id: "99999999-9999-4999-8999-999999999999",
      title: "Failing Push Rule",
      actionType: "MANUAL_PAY" as const,
      nextRunDate: "2026-12-06",
    };
    const manualGood = {
      ...manualBad,
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      title: "Healthy Push Rule",
    };

    mockSendPushNotificationToUser
      .mockRejectedValueOnce(new Error("transient push error"))
      .mockResolvedValueOnce({
        configured: true,
        attempted: 1,
        sent: 1,
        removed: 0,
        failed: 0,
      });

    const executeMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("db error on first rule"))
      .mockResolvedValueOnce({
        rows: [
          {
            rule_id: autoGood.id,
            rule_user_id: USER_1,
            rule_title: autoGood.title,
            rule_amount_satang: "10000",
            rule_wallet_id: WALLET_A,
            rule_category_id: CAT_EXPENSE,
            rule_frequency: "MONTHLY",
            rule_billing_day: 6,
            rule_billing_month: null,
            rule_action_type: "AUTO_CHARGE",
            rule_next_run_date: "2027-01-06",
            rule_last_reminded_date: null,
            rule_is_active: true,
            rule_created_at: now,
            rule_updated_at: now,
            tx_id: TX_1,
            tx_type: "EXPENSE",
            tx_amount_satang: "10000",
            tx_wallet_id: WALLET_A,
            tx_to_wallet_id: null,
            tx_category_id: CAT_EXPENSE,
            tx_merchant: autoGood.title,
            tx_note: null,
            tx_transaction_date: "2026-12-06",
            tx_source: "RECURRING",
            tx_is_reconciled: false,
            tx_created_at: now,
            tx_updated_at: now,
          },
        ],
      });

    const db = {
      select: createSelectChain([
        [{ rule: autoBad }, { rule: autoGood }],
        [{ rule: manualBad }, { rule: manualGood }],
      ]),
      execute: executeMock,
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: vi.fn(async () => [{ id: "claimed" }]),
          })),
        })),
      })),
    } as unknown as Database;

    const summary = await processDailyRecurringCron(db, "2026-12-06");
    expect(summary).toEqual({
      todayIso: "2026-12-06",
      autoChargeDueFound: 2,
      autoChargeCreated: 1,
      autoChargeSkipped: 1,
      manualRemindersMatched: 2,
      manualRemindersSent: 1,
      manualRemindersSkipped: 1,
      pushNotificationsDelivered: 1,
      pushSubscriptionsRemoved: 0,
      pushConfigured: true,
    });
  });
});
