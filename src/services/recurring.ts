import { and, asc, count, desc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Database } from "@/db";
import {
  categories,
  recurringRules,
  wallets,
  type RecurringActionType,
  type RecurringFrequency,
  type RecurringRule,
  type TransactionSource,
  type TransactionType,
} from "@/db/finance-schema";
import { addDaysIso, getBangkokTodayIso } from "@/domain/billing-cycle";
import type {
  BillsOverview,
  SerializedRecurringRule,
  SerializedTransaction,
} from "@/domain/ledger-types";
import { formatSatang } from "@/domain/money";
import {
  advanceRecurringRunDate,
  computeInitialNextRunDate,
  diffIsoDays,
  shouldSendManualReminder,
  summarizeUpcomingManualBills,
} from "@/domain/recurring";
import type {
  CreateRecurringRuleInput,
  MarkRecurringPaidInput,
  UpdateRecurringRuleInput,
} from "@/lib/validation/finance";
import { MAX_CATEGORIES_PER_USER, serializeCategory } from "./categories";
import {
  isWebPushConfigured,
  sendPushNotificationToUser,
  type PushNotificationPayload,
} from "./push";
import {
  buildListWalletsQuery,
  extractPgErrorCode,
  FinanceServiceError,
  serializeWallet,
} from "./wallets";

export const MAX_RECURRING_RULES_PER_USER = 100;
export const MAX_CRON_AUTO_CHARGE_BATCH = 500;
export const MAX_CRON_MANUAL_REMINDER_BATCH = 500;
export const MAX_CATCHUP_OCCURRENCES_PER_RULE = 12;
export const MAX_BACKDATED_NEXT_RUN_DAYS = 31;

function assertNextRunDateNotTooOld(
  nextRunDate: string | undefined,
  referenceDateIso: string,
): void {
  if (nextRunDate === undefined) {
    return;
  }
  const minAllowedDate = addDaysIso(referenceDateIso, -MAX_BACKDATED_NEXT_RUN_DAYS);
  if (nextRunDate < minAllowedDate) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      `nextRunDate cannot be earlier than ${MAX_BACKDATED_NEXT_RUN_DAYS} days before today`,
      400,
    );
  }
}

interface RecurringClaimCteRow {
  rule_id: string;
  rule_user_id: string;
  rule_title: string;
  rule_amount_satang: string | number;
  rule_wallet_id: string;
  rule_category_id: string | null;
  rule_frequency: RecurringFrequency;
  rule_billing_day: number;
  rule_billing_month: number | null;
  rule_action_type: RecurringActionType;
  rule_next_run_date: string;
  rule_last_reminded_date: string | null;
  rule_is_active: boolean;
  rule_created_at: Date | string;
  rule_updated_at: Date | string;
  tx_id: string;
  tx_type: TransactionType;
  tx_amount_satang: string | number;
  tx_wallet_id: string;
  tx_to_wallet_id: string | null;
  tx_category_id: string | null;
  tx_merchant: string;
  tx_note: string | null;
  tx_transaction_date: string;
  tx_source: TransactionSource;
  tx_is_reconciled: boolean;
  tx_created_at: Date | string;
  tx_updated_at: Date | string;
}

export interface MarkRecurringPaidResult {
  rule: SerializedRecurringRule;
  transaction: SerializedTransaction;
}

export interface RecurringCronSummary {
  todayIso: string;
  autoChargeDueFound: number;
  autoChargeCreated: number;
  autoChargeSkipped: number;
  manualRemindersMatched: number;
  manualRemindersSent: number;
  manualRemindersSkipped: number;
  pushNotificationsDelivered: number;
  pushSubscriptionsRemoved: number;
  pushConfigured: boolean;
}

function parsePgBigIntToSafeNumber(raw: string | number): number {
  const big = typeof raw === "number" ? BigInt(Math.trunc(raw)) : BigInt(raw);
  const num = Number(big);
  if (!Number.isSafeInteger(num)) {
    throw new RangeError("Satang amount exceeds safe integer bounds");
  }
  return num;
}

function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function serializeRecurringRule(row: RecurringRule): SerializedRecurringRule {
  return {
    id: row.id,
    title: row.title,
    amountSatang: row.amountSatang,
    walletId: row.walletId,
    categoryId: row.categoryId,
    frequency: row.frequency,
    billingDay: row.billingDay,
    billingMonth: row.billingMonth,
    actionType: row.actionType,
    nextRunDate: row.nextRunDate,
    lastRemindedDate: row.lastRemindedDate ?? null,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Non-awaited query builders for Neon HTTP db.batch([...])
export function buildListRecurringRulesQuery(db: Database, userId: string) {
  return db
    .select()
    .from(recurringRules)
    .where(eq(recurringRules.userId, userId))
    .orderBy(
      desc(recurringRules.isActive),
      asc(recurringRules.nextRunDate),
      asc(recurringRules.title),
    )
    .limit(MAX_RECURRING_RULES_PER_USER);
}

export function buildListActiveManualRecurringRulesQuery(
  db: Database,
  userId: string,
) {
  return db
    .select()
    .from(recurringRules)
    .where(
      and(
        eq(recurringRules.userId, userId),
        eq(recurringRules.isActive, true),
        eq(recurringRules.actionType, "MANUAL_PAY"),
      ),
    )
    .orderBy(asc(recurringRules.nextRunDate), asc(recurringRules.title))
    .limit(MAX_RECURRING_RULES_PER_USER);
}

function buildListExpenseCategoriesQuery(db: Database, userId: string) {
  return db
    .select()
    .from(categories)
    .where(and(eq(categories.userId, userId), eq(categories.type, "EXPENSE")))
    .orderBy(asc(categories.name))
    .limit(MAX_CATEGORIES_PER_USER);
}

async function assertUserOwnsWalletForRecurring(
  db: Database,
  userId: string,
  walletId: string,
  options: { allowInactiveId?: string | null; requireActive?: boolean } = {},
): Promise<boolean> {
  const rows = await db
    .select({ id: wallets.id, isActive: wallets.isActive })
    .from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)))
    .limit(1);

  const found = rows[0];
  if (!found) {
    throw new FinanceServiceError("NOT_FOUND", "Wallet not found", 404);
  }
  const requireActive = options.requireActive ?? false;
  if (!found.isActive && (requireActive || found.id !== options.allowInactiveId)) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Cannot use an archived wallet",
      400,
    );
  }
  return found.isActive;
}

async function assertUserOwnsExpenseCategory(
  db: Database,
  userId: string,
  categoryId: string,
): Promise<void> {
  const rows = await db
    .select({ id: categories.id, type: categories.type })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.userId, userId)))
    .limit(1);

  const found = rows[0];
  if (!found) {
    throw new FinanceServiceError("NOT_FOUND", "Category not found", 404);
  }
  if (found.type !== "EXPENSE") {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Recurring rules only support EXPENSE categories",
      400,
    );
  }
}

export async function listRecurringRules(
  db: Database,
  userId: string,
): Promise<SerializedRecurringRule[]> {
  const rows = await buildListRecurringRulesQuery(db, userId);
  return rows.map(serializeRecurringRule);
}

export async function getBillsOverview(
  db: Database,
  userId: string,
  options: { referenceDateIso?: string } = {},
): Promise<BillsOverview> {
  const referenceDateIso = options.referenceDateIso ?? getBangkokTodayIso();

  const [ruleRows, walletRows, categoryRows] = await db.batch([
    buildListRecurringRulesQuery(db, userId),
    buildListWalletsQuery(db, userId, { includeInactive: true }),
    buildListExpenseCategoriesQuery(db, userId),
  ]);

  const serializedRules = ruleRows.map(serializeRecurringRule);
  return {
    referenceDateIso,
    rules: serializedRules,
    upcomingManualBills: summarizeUpcomingManualBills(
      serializedRules,
      referenceDateIso,
    ),
    wallets: walletRows.map(serializeWallet),
    categories: categoryRows.map(serializeCategory),
  };
}

export async function createRecurringRule(
  db: Database,
  userId: string,
  input: CreateRecurringRuleInput,
  options: { referenceDateIso?: string } = {},
): Promise<SerializedRecurringRule> {
  const countRows = await db
    .select({ total: count() })
    .from(recurringRules)
    .where(eq(recurringRules.userId, userId));

  if (Number(countRows[0]?.total ?? 0) >= MAX_RECURRING_RULES_PER_USER) {
    throw new FinanceServiceError(
      "LIMIT_REACHED",
      "Maximum recurring rules limit reached",
      409,
    );
  }

  await assertUserOwnsWalletForRecurring(db, userId, input.walletId, {
    requireActive: true,
  });

  if (input.categoryId) {
    await assertUserOwnsExpenseCategory(db, userId, input.categoryId);
  }

  const referenceDateIso = options.referenceDateIso ?? getBangkokTodayIso();
  assertNextRunDateNotTooOld(input.nextRunDate, referenceDateIso);
  const billingMonth = input.frequency === "YEARLY" ? input.billingMonth : null;
  const nextRunDate =
    input.nextRunDate ??
    computeInitialNextRunDate(
      {
        frequency: input.frequency,
        billingDay: input.billingDay,
        billingMonth,
      },
      referenceDateIso,
    );

  try {
    const rows = await db
      .insert(recurringRules)
      .values({
        userId,
        title: input.title,
        amountSatang: input.amountSatang,
        walletId: input.walletId,
        categoryId: input.categoryId ?? null,
        frequency: input.frequency,
        billingDay: input.billingDay,
        billingMonth,
        actionType: input.actionType,
        nextRunDate,
        lastRemindedDate: null,
        isActive: input.isActive,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new Error("Failed to insert recurring rule");
    }
    return serializeRecurringRule(created);
  } catch (err) {
    if (extractPgErrorCode(err) === "23503") {
      throw new FinanceServiceError(
        "NOT_FOUND",
        "Referenced wallet or category not found",
        404,
      );
    }
    throw err;
  }
}

/**
 * Updates a recurring rule strictly non-retroactively: historical transactions are never modified.
 */
export async function updateRecurringRule(
  db: Database,
  userId: string,
  ruleId: string,
  input: UpdateRecurringRuleInput,
  options: { referenceDateIso?: string } = {},
): Promise<SerializedRecurringRule> {
  const existingRows = await db
    .select()
    .from(recurringRules)
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new FinanceServiceError("NOT_FOUND", "Recurring rule not found", 404);
  }

  const nextWalletId = input.walletId ?? existing.walletId;
  const nextIsActive = input.isActive ?? existing.isActive;
  const switchingWallet =
    input.walletId !== undefined && input.walletId !== existing.walletId;
  const activatingPausedRule = input.isActive === true && !existing.isActive;

  await assertUserOwnsWalletForRecurring(db, userId, nextWalletId, {
    allowInactiveId: existing.walletId,
    requireActive: switchingWallet || activatingPausedRule,
  });

  if (input.categoryId !== undefined && input.categoryId !== null) {
    await assertUserOwnsExpenseCategory(db, userId, input.categoryId);
  }

  const nextFrequency = input.frequency ?? existing.frequency;
  const nextBillingDay = input.billingDay ?? existing.billingDay;

  let nextBillingMonth: number | null;
  if (nextFrequency === "MONTHLY") {
    if (
      input.frequency === "MONTHLY" &&
      input.billingMonth !== undefined &&
      input.billingMonth !== null
    ) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Billing month must be null for monthly recurring rules",
        400,
      );
    }
    nextBillingMonth = null;
  } else {
    nextBillingMonth =
      input.billingMonth !== undefined ? input.billingMonth : existing.billingMonth;
    if (nextBillingMonth === null) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Billing month is required for yearly recurring rules",
        400,
      );
    }
  }

  const scheduleChanged =
    nextFrequency !== existing.frequency ||
    nextBillingDay !== existing.billingDay ||
    nextBillingMonth !== existing.billingMonth;

  const referenceDateIso = options.referenceDateIso ?? getBangkokTodayIso();
  assertNextRunDateNotTooOld(input.nextRunDate, referenceDateIso);
  const nextRunDate =
    input.nextRunDate !== undefined
      ? input.nextRunDate
      : scheduleChanged
        ? computeInitialNextRunDate(
            {
              frequency: nextFrequency,
              billingDay: nextBillingDay,
              billingMonth: nextBillingMonth,
            },
            referenceDateIso,
          )
        : existing.nextRunDate;

  const nextLastRemindedDate =
    nextRunDate !== existing.nextRunDate ? null : existing.lastRemindedDate;

  try {
    const updatedRows = await db
      .update(recurringRules)
      .set({
        title: input.title ?? existing.title,
        amountSatang: input.amountSatang ?? existing.amountSatang,
        walletId: nextWalletId,
        categoryId:
          input.categoryId !== undefined ? input.categoryId : existing.categoryId,
        frequency: nextFrequency,
        billingDay: nextBillingDay,
        billingMonth: nextBillingMonth,
        actionType: input.actionType ?? existing.actionType,
        nextRunDate,
        lastRemindedDate: nextLastRemindedDate,
        isActive: nextIsActive,
        updatedAt: new Date(),
      })
      .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)))
      .returning();

    const updated = updatedRows[0];
    if (!updated) {
      throw new FinanceServiceError("NOT_FOUND", "Recurring rule not found", 404);
    }
    return serializeRecurringRule(updated);
  } catch (err) {
    if (extractPgErrorCode(err) === "23503") {
      throw new FinanceServiceError(
        "NOT_FOUND",
        "Referenced wallet or category not found",
        404,
      );
    }
    throw err;
  }
}

export async function deleteRecurringRule(
  db: Database,
  userId: string,
  ruleId: string,
): Promise<{ id: string }> {
  const deletedRows = await db
    .delete(recurringRules)
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)))
    .returning({ id: recurringRules.id });

  const deleted = deletedRows[0];
  if (!deleted) {
    throw new FinanceServiceError("NOT_FOUND", "Recurring rule not found", 404);
  }
  return deleted;
}

/**
 * Single-statement PostgreSQL CTE compatible with `drizzle-orm/neon-http` (zero interactive
 * `db.transaction()`): atomically advances `next_run_date` on `recurring_rules` and inserts
 * the corresponding `RECURRING` expense transaction iff the expected run date is still unclaimed.
 */
async function executeRecurringClaimCte(
  db: Database,
  params: {
    ruleId: string;
    userId: string;
    expectedNextRunDate: string;
    advancedNextRunDate: string;
    transactionDate: string;
    txAmountSatang: number;
    txNote: string | null;
    expectedActionType?: RecurringActionType;
    useRuleAmount?: boolean;
  },
): Promise<MarkRecurringPaidResult | null> {
  const actionTypeClause = params.expectedActionType
    ? sql`AND action_type = ${params.expectedActionType}`
    : sql``;
  const insertAmountExpr = params.useRuleAmount
    ? sql`c.amount_satang`
    : sql`${params.txAmountSatang}::bigint`;

  const result = await db.execute<Record<string, unknown>>(sql`
    WITH claimed AS (
      UPDATE recurring_rules
      SET
        next_run_date = ${params.advancedNextRunDate}::date,
        last_reminded_date = NULL,
        updated_at = NOW()
      WHERE id = ${params.ruleId}::uuid
        AND user_id = ${params.userId}
        AND is_active = true
        AND next_run_date = ${params.expectedNextRunDate}::date
        ${actionTypeClause}
        AND EXISTS (
          SELECT 1 FROM wallets
          WHERE id = recurring_rules.wallet_id
            AND user_id = ${params.userId}
            AND is_active = true
        )
      RETURNING
        id,
        user_id,
        title,
        amount_satang,
        wallet_id,
        category_id,
        frequency,
        billing_day,
        billing_month,
        action_type,
        next_run_date::text AS next_run_date,
        last_reminded_date::text AS last_reminded_date,
        is_active,
        created_at,
        updated_at
    ),
    inserted AS (
      INSERT INTO transactions (
        user_id,
        type,
        amount_satang,
        wallet_id,
        to_wallet_id,
        category_id,
        merchant,
        note,
        transaction_date,
        source,
        is_reconciled,
        recurring_rule_id
      )
      SELECT
        c.user_id,
        'EXPENSE',
        ${insertAmountExpr},
        c.wallet_id,
        NULL,
        c.category_id,
        c.title,
        ${params.txNote},
        ${params.transactionDate}::date,
        'RECURRING',
        false,
        c.id
      FROM claimed c
      RETURNING
        id,
        type,
        amount_satang,
        wallet_id,
        to_wallet_id,
        category_id,
        merchant,
        note,
        transaction_date::text AS transaction_date,
        source,
        is_reconciled,
        recurring_rule_id,
        created_at,
        updated_at
    )
    SELECT
      c.id AS rule_id,
      c.user_id AS rule_user_id,
      c.title AS rule_title,
      c.amount_satang AS rule_amount_satang,
      c.wallet_id AS rule_wallet_id,
      c.category_id AS rule_category_id,
      c.frequency AS rule_frequency,
      c.billing_day AS rule_billing_day,
      c.billing_month AS rule_billing_month,
      c.action_type AS rule_action_type,
      c.next_run_date AS rule_next_run_date,
      c.last_reminded_date AS rule_last_reminded_date,
      c.is_active AS rule_is_active,
      c.created_at AS rule_created_at,
      c.updated_at AS rule_updated_at,
      i.id AS tx_id,
      i.type AS tx_type,
      i.amount_satang AS tx_amount_satang,
      i.wallet_id AS tx_wallet_id,
      i.to_wallet_id AS tx_to_wallet_id,
      i.category_id AS tx_category_id,
      i.merchant AS tx_merchant,
      i.note AS tx_note,
      i.transaction_date AS tx_transaction_date,
      i.source AS tx_source,
      i.is_reconciled AS tx_is_reconciled,
      i.created_at AS tx_created_at,
      i.updated_at AS tx_updated_at
    FROM claimed c
    INNER JOIN inserted i ON i.recurring_rule_id = c.id
  `);

  const rawRow = result.rows[0] as RecurringClaimCteRow | undefined;
  if (!rawRow) {
    return null;
  }

  return {
    rule: {
      id: rawRow.rule_id,
      title: rawRow.rule_title,
      amountSatang: parsePgBigIntToSafeNumber(rawRow.rule_amount_satang),
      walletId: rawRow.rule_wallet_id,
      categoryId: rawRow.rule_category_id,
      frequency: rawRow.rule_frequency,
      billingDay: Number(rawRow.rule_billing_day),
      billingMonth:
        rawRow.rule_billing_month === null
          ? null
          : Number(rawRow.rule_billing_month),
      actionType: rawRow.rule_action_type,
      nextRunDate: rawRow.rule_next_run_date,
      lastRemindedDate: rawRow.rule_last_reminded_date ?? null,
      isActive: Boolean(rawRow.rule_is_active),
      createdAt: toIsoTimestamp(rawRow.rule_created_at),
      updatedAt: toIsoTimestamp(rawRow.rule_updated_at),
    },
    transaction: {
      id: rawRow.tx_id,
      type: rawRow.tx_type,
      amountSatang: parsePgBigIntToSafeNumber(rawRow.tx_amount_satang),
      walletId: rawRow.tx_wallet_id,
      toWalletId: rawRow.tx_to_wallet_id,
      categoryId: rawRow.tx_category_id,
      merchant: rawRow.tx_merchant,
      note: rawRow.tx_note,
      transactionDate: rawRow.tx_transaction_date,
      source: rawRow.tx_source,
      isReconciled: Boolean(rawRow.tx_is_reconciled),
      createdAt: toIsoTimestamp(rawRow.tx_created_at),
      updatedAt: toIsoTimestamp(rawRow.tx_updated_at),
    },
  };
}

export async function markRecurringBillPaid(
  db: Database,
  userId: string,
  ruleId: string,
  input: Partial<MarkRecurringPaidInput> = {},
  options: { referenceDateIso?: string } = {},
): Promise<MarkRecurringPaidResult> {
  const existingRows = await db
    .select({
      rule: recurringRules,
      walletIsActive: wallets.isActive,
    })
    .from(recurringRules)
    .innerJoin(wallets, eq(recurringRules.walletId, wallets.id))
    .where(and(eq(recurringRules.id, ruleId), eq(recurringRules.userId, userId)))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new FinanceServiceError("NOT_FOUND", "Recurring rule not found", 404);
  }
  if (!existing.walletIsActive) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Cannot mark paid on an archived wallet",
      400,
    );
  }
  if (!existing.rule.isActive) {
    throw new FinanceServiceError(
      "CONFLICT",
      "Recurring rule is paused and cannot be marked paid",
      409,
    );
  }

  if (
    input.expectedNextRunDate !== undefined &&
    input.expectedNextRunDate !== existing.rule.nextRunDate
  ) {
    throw new FinanceServiceError(
      "CONFLICT",
      "Recurring bill was already processed or is no longer active",
      409,
    );
  }

  const expectedNextRunDate =
    input.expectedNextRunDate ?? existing.rule.nextRunDate;
  const paidDate = input.paidDate ?? options.referenceDateIso ?? getBangkokTodayIso();
  const txAmountSatang = input.amountSatang ?? existing.rule.amountSatang;
  const advancedNextRunDate = advanceRecurringRunDate(expectedNextRunDate, {
    frequency: existing.rule.frequency,
    billingDay: existing.rule.billingDay,
    billingMonth: existing.rule.billingMonth,
  });

  const claimed = await executeRecurringClaimCte(db, {
    ruleId: existing.rule.id,
    userId,
    expectedNextRunDate,
    advancedNextRunDate,
    transactionDate: paidDate,
    txAmountSatang,
    txNote: input.note ?? null,
  });

  if (!claimed) {
    throw new FinanceServiceError(
      "CONFLICT",
      "Recurring bill was already processed or is no longer active",
      409,
    );
  }

  return claimed;
}

function buildManualReminderPushPayload(
  rule: Pick<RecurringRule, "id" | "title" | "amountSatang" | "nextRunDate">,
  todayIso: string,
): PushNotificationPayload {
  const daysUntilDue = diffIsoDays(todayIso, rule.nextRunDate);
  let title: string;
  if (daysUntilDue === 0) {
    title = "maewsave · Bill due today";
  } else if (daysUntilDue === 1) {
    title = "maewsave · Bill due tomorrow";
  } else {
    title = `maewsave · Bill due in ${daysUntilDue} days`;
  }

  return {
    title,
    body: `${rule.title} · ${formatSatang(rule.amountSatang)}`,
    url: "/bills",
    tag: `maewsave-bill-${rule.id}-${rule.nextRunDate}`,
  };
}

export async function processDailyRecurringCron(
  db: Database,
  todayIso: string = getBangkokTodayIso(),
): Promise<RecurringCronSummary> {
  let autoChargeCreated = 0;
  let autoChargeSkipped = 0;

  // 1. Due AUTO_CHARGE rules on active wallets
  const dueAutoRules = await db
    .select({ rule: recurringRules })
    .from(recurringRules)
    .innerJoin(wallets, eq(recurringRules.walletId, wallets.id))
    .where(
      and(
        eq(recurringRules.isActive, true),
        eq(recurringRules.actionType, "AUTO_CHARGE"),
        eq(wallets.isActive, true),
        lte(recurringRules.nextRunDate, todayIso),
      ),
    )
    .orderBy(asc(recurringRules.nextRunDate), asc(recurringRules.createdAt))
    .limit(MAX_CRON_AUTO_CHARGE_BATCH);

  for (const { rule } of dueAutoRules) {
    try {
      let currentNextRunDate = rule.nextRunDate;
      for (
        let occurrence = 0;
        occurrence < MAX_CATCHUP_OCCURRENCES_PER_RULE &&
        currentNextRunDate <= todayIso;
        occurrence += 1
      ) {
        const advancedNextRunDate = advanceRecurringRunDate(currentNextRunDate, {
          frequency: rule.frequency,
          billingDay: rule.billingDay,
          billingMonth: rule.billingMonth,
        });

        const claimed = await executeRecurringClaimCte(db, {
          ruleId: rule.id,
          userId: rule.userId,
          expectedNextRunDate: currentNextRunDate,
          advancedNextRunDate,
          transactionDate: currentNextRunDate,
          txAmountSatang: rule.amountSatang,
          txNote: null,
          expectedActionType: "AUTO_CHARGE",
          useRuleAmount: true,
        });

        if (!claimed) {
          autoChargeSkipped += 1;
          break;
        }

        autoChargeCreated += 1;
        currentNextRunDate = claimed.rule.nextRunDate;
      }
    } catch {
      autoChargeSkipped += 1;
    }
  }

  // 2. Due/upcoming MANUAL_PAY reminders (0, 1, 3 days before)
  const pushConfigured = isWebPushConfigured();
  let manualRemindersMatched = 0;
  let manualRemindersSent = 0;
  let manualRemindersSkipped = 0;
  let pushNotificationsDelivered = 0;
  let pushSubscriptionsRemoved = 0;

  if (pushConfigured) {
    const maxReminderDateIso = addDaysIso(todayIso, 3);
    const candidateManualRules = await db
      .select({ rule: recurringRules })
      .from(recurringRules)
      .innerJoin(wallets, eq(recurringRules.walletId, wallets.id))
      .where(
        and(
          eq(recurringRules.isActive, true),
          eq(recurringRules.actionType, "MANUAL_PAY"),
          eq(wallets.isActive, true),
          gte(recurringRules.nextRunDate, todayIso),
          lte(recurringRules.nextRunDate, maxReminderDateIso),
          or(
            isNull(recurringRules.lastRemindedDate),
            lt(recurringRules.lastRemindedDate, todayIso),
          ),
        ),
      )
      .orderBy(asc(recurringRules.nextRunDate), asc(recurringRules.createdAt))
      .limit(MAX_CRON_MANUAL_REMINDER_BATCH);

    for (const { rule } of candidateManualRules) {
      if (!shouldSendManualReminder(rule, todayIso)) {
        continue;
      }
      manualRemindersMatched += 1;

      try {
        const claimedRows = await db
          .update(recurringRules)
          .set({
            lastRemindedDate: todayIso,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(recurringRules.id, rule.id),
              eq(recurringRules.userId, rule.userId),
              eq(recurringRules.isActive, true),
              eq(recurringRules.nextRunDate, rule.nextRunDate),
              or(
                isNull(recurringRules.lastRemindedDate),
                lt(recurringRules.lastRemindedDate, todayIso),
              ),
            ),
          )
          .returning({ id: recurringRules.id });

        if (!claimedRows[0]) {
          manualRemindersSkipped += 1;
          continue;
        }

        const delivery = await sendPushNotificationToUser(
          db,
          rule.userId,
          buildManualReminderPushPayload(rule, todayIso),
        );
        manualRemindersSent += 1;
        pushNotificationsDelivered += delivery.sent;
        pushSubscriptionsRemoved += delivery.removed;
      } catch {
        manualRemindersSkipped += 1;
      }
    }
  }

  return {
    todayIso,
    autoChargeDueFound: dueAutoRules.length,
    autoChargeCreated,
    autoChargeSkipped,
    manualRemindersMatched,
    manualRemindersSent,
    manualRemindersSkipped,
    pushNotificationsDelivered,
    pushSubscriptionsRemoved,
    pushConfigured,
  };
}
