import { and, eq, gte, inArray, lte, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { extractText, getDocumentProxy } from "unpdf";
import type { Database } from "@/db";
import { categories, transactions, wallets, type WalletType } from "@/db/finance-schema";
import { addDaysIso } from "@/domain/billing-cycle";
import {
  MAX_UPLOAD_PAYLOAD_BYTES,
  resolveNormalizedImageMime,
  validateUploadFile,
} from "@/domain/file-validation";
import type {
  ReconcileConfirmResult,
  ReconcileMatchedTransactionSummary,
  ReconcileParseResult,
  SerializedCategory,
  StatementCandidateRow,
} from "@/domain/ledger-types";
import {
  deduplicateStatementRows,
  DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS,
  reconcileStatementEntries,
} from "@/domain/reconciliation";
import { parseCsvStatementTransactions } from "@/domain/statement-parser";
import { getServerEnv } from "@/lib/env";
import type { ReconcileConfirmInput } from "@/lib/validation/finance";
import {
  extractStatementRowsWithAi,
  type SupportedAiImageMime,
} from "./ai-parser";
import { listCategories } from "./categories";
import { FinanceServiceError } from "./wallets";

export const MAX_RECONCILE_FILES = 6;
const MIN_PDF_TEXT_CHARS = 20;

export interface ReconcileUploadedFile {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ParseStatementInput {
  walletId: string;
  pdfPassword?: string;
  files: readonly ReconcileUploadedFile[];
}

function classifyPdfPasswordError(
  err: unknown,
  hadPassword: boolean,
): "PDF_PASSWORD_REQUIRED" | "INVALID_PDF_PASSWORD" | null {
  if (!err || typeof err !== "object") {
    return null;
  }
  const record = err as { name?: unknown; code?: unknown; message?: unknown };
  const name = typeof record.name === "string" ? record.name : "";
  const message =
    typeof record.message === "string" ? record.message.toLowerCase() : "";
  const code = typeof record.code === "number" ? record.code : null;

  const isPasswordErr =
    name === "PasswordException" ||
    message.includes("password") ||
    code === 1 ||
    code === 2;

  if (!isPasswordErr) {
    return null;
  }

  if (code === 2 || message.includes("incorrect") || hadPassword) {
    return "INVALID_PDF_PASSWORD";
  }
  return "PDF_PASSWORD_REQUIRED";
}

async function assertUserOwnsActiveWallet(
  db: Database,
  userId: string,
  walletId: string,
): Promise<{ id: string; type: WalletType }> {
  const rows = await db
    .select({ id: wallets.id, type: wallets.type, isActive: wallets.isActive })
    .from(wallets)
    .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)))
    .limit(1);

  const found = rows[0];
  if (!found) {
    throw new FinanceServiceError("NOT_FOUND", "Wallet not found", 404);
  }
  if (!found.isActive) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "Cannot reconcile an archived wallet",
      400,
    );
  }
  return { id: found.id, type: found.type };
}

async function extractTextFromPdfInRam(
  bytes: Uint8Array,
  pdfPassword?: string,
): Promise<string> {
  const hadPassword = Boolean(pdfPassword && pdfPassword.length > 0);
  // Copy bytes into a fresh Uint8Array so PDF.js worker transfer cannot mutate caller state
  const pdfCopy = new Uint8Array(bytes);
  let proxy: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;

  try {
    proxy = await getDocumentProxy(
      pdfCopy,
      hadPassword ? { password: pdfPassword } : undefined,
    );
    const extracted = await extractText(proxy, { mergePages: true });
    return typeof extracted.text === "string" ? extracted.text : "";
  } catch (err) {
    const passwordCode = classifyPdfPasswordError(err, hadPassword);
    if (passwordCode === "PDF_PASSWORD_REQUIRED") {
      throw new FinanceServiceError(
        "PDF_PASSWORD_REQUIRED",
        "PDF requires a password",
        401,
      );
    }
    if (passwordCode === "INVALID_PDF_PASSWORD") {
      throw new FinanceServiceError(
        "INVALID_PDF_PASSWORD",
        "PDF password is incorrect",
        401,
      );
    }
    throw new FinanceServiceError(
      "INVALID_FILE_TYPE",
      "Unable to parse PDF file",
      400,
    );
  } finally {
    if (proxy) {
      try {
        await proxy.cleanup(false);
      } catch {
        // Ignore cleanup errors on proxy disposal
      }
      try {
        await proxy.loadingTask?.destroy?.();
      } catch {
        // Ignore loadingTask destroy errors
      }
    }
  }
}

function validateAndClassifyUploads(
  files: readonly ReconcileUploadedFile[],
):
  | {
      mode: "csv";
      csvText: string;
    }
  | {
      mode: "pdf";
      pdfBytes: Uint8Array;
    }
  | {
      mode: "image";
      images: Array<{
        bytes: Uint8Array;
        mimeType: SupportedAiImageMime;
        batchIndex: number;
      }>;
    } {
  if (files.length === 0 || files.length > MAX_RECONCILE_FILES) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      `Provide between 1 and ${MAX_RECONCILE_FILES} files`,
      400,
    );
  }

  let totalBytes = 0;
  for (const file of files) {
    totalBytes += file.bytes.byteLength;
  }
  if (totalBytes === 0) {
    throw new FinanceServiceError(
      "INVALID_FILE_TYPE",
      "Uploaded file payload is empty",
      400,
    );
  }
  if (totalBytes > MAX_UPLOAD_PAYLOAD_BYTES) {
    throw new FinanceServiceError(
      "PAYLOAD_TOO_LARGE",
      "Total uploaded payload exceeds 4 MiB limit",
      413,
    );
  }

  const validated = files.map((file) => {
    const res = validateUploadFile({
      name: file.name,
      mimeType: file.mimeType,
      bytes: file.bytes,
      allowedKinds: ["csv", "pdf", "jpeg", "png", "webp", "heic"],
    });
    if (!res.ok) {
      if (res.code === "PAYLOAD_TOO_LARGE") {
        throw new FinanceServiceError("PAYLOAD_TOO_LARGE", res.message, 413);
      }
      throw new FinanceServiceError("INVALID_FILE_TYPE", res.message, 400);
    }
    return { file, res };
  });

  const first = validated[0];
  if (!first) {
    throw new FinanceServiceError(
      "VALIDATION_ERROR",
      "At least one file is required",
      400,
    );
  }

  if (first.res.kind === "csv") {
    if (validated.length !== 1) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Upload only one CSV statement file at a time",
        400,
      );
    }
    return { mode: "csv", csvText: first.res.decodedCsvText ?? "" };
  }

  if (first.res.kind === "pdf") {
    if (validated.length !== 1) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Upload only one PDF statement file at a time",
        400,
      );
    }
    return { mode: "pdf", pdfBytes: first.file.bytes };
  }

  const images: Array<{
    bytes: Uint8Array;
    mimeType: SupportedAiImageMime;
    batchIndex: number;
  }> = [];

  for (let i = 0; i < validated.length; i += 1) {
    const entry = validated[i];
    if (
      !entry ||
      (entry.res.kind !== "jpeg" &&
        entry.res.kind !== "png" &&
        entry.res.kind !== "webp" &&
        entry.res.kind !== "heic")
    ) {
      throw new FinanceServiceError(
        "VALIDATION_ERROR",
        "Cannot mix image screenshots with CSV or PDF files",
        400,
      );
    }
    images.push({
      bytes: entry.file.bytes,
      mimeType: resolveNormalizedImageMime(
        entry.res.kind,
        entry.res.normalizedMime,
      ),
      batchIndex: i,
    });
  }

  return { mode: "image", images };
}

/**
 * Parses uploaded CSV, PDF (unlocked in RAM), or 1-6 screenshot images and reconciles 1-to-1
 * against the user's ledger transactions for `walletId` within ±3 days.
 */
export async function parseStatementForReconciliation(
  db: Database,
  userId: string,
  input: ParseStatementInput,
): Promise<ReconcileParseResult> {
  const ownedWallet = await assertUserOwnsActiveWallet(db, userId, input.walletId);

  const classified = validateAndClassifyUploads(input.files);
  let userCategories: SerializedCategory[] = [];
  let rawRows: StatementCandidateRow[] = [];
  let usedAiFallback = false;

  if (classified.mode === "csv") {
    rawRows = parseCsvStatementTransactions(classified.csvText, {
      walletType: ownedWallet.type,
    });
    if (rawRows.length === 0 && getServerEnv().GEMINI_API_KEY) {
      userCategories = await listCategories(db, userId);
      rawRows = await extractStatementRowsWithAi({
        kind: "text",
        text: classified.csvText,
        categories: userCategories,
        walletType: ownedWallet.type,
      });
      usedAiFallback = true;
    }
  } else if (classified.mode === "pdf") {
    const extractedText = await extractTextFromPdfInRam(
      classified.pdfBytes,
      input.pdfPassword,
    );
    userCategories = await listCategories(db, userId);

    if (extractedText.trim().length >= MIN_PDF_TEXT_CHARS) {
      rawRows = await extractStatementRowsWithAi({
        kind: "text",
        text: extractedText,
        categories: userCategories,
        walletType: ownedWallet.type,
      });
    } else if (input.pdfPassword && input.pdfPassword.length > 0) {
      throw new FinanceServiceError(
        "AI_PARSE_FAILED",
        "Unlocked PDF does not contain extractable text",
        422,
      );
    } else {
      rawRows = await extractStatementRowsWithAi({
        kind: "pdf",
        pdfBytes: classified.pdfBytes,
        categories: userCategories,
        walletType: ownedWallet.type,
      });
    }
  } else {
    userCategories = await listCategories(db, userId);
    rawRows = await extractStatementRowsWithAi({
      kind: "images",
      images: classified.images,
      categories: userCategories,
      walletType: ownedWallet.type,
    });
  }

  const totalExtractedCount = rawRows.length;
  const { rows: dedupedRows, dedupRemovedCount } =
    deduplicateStatementRows(rawRows);

  if (dedupedRows.length === 0) {
    return {
      walletId: input.walletId,
      fileType: classified.mode,
      totalExtractedCount,
      dedupRemovedCount,
      summary: {
        matchedCount: 0,
        possibleMatchCount: 0,
        newCount: 0,
      },
      items: [],
      usedAiFallback,
    };
  }

  let minDate = dedupedRows[0]?.transactionDate ?? "";
  let maxDate = minDate;
  for (const row of dedupedRows) {
    if (row.transactionDate < minDate) {
      minDate = row.transactionDate;
    }
    if (row.transactionDate > maxDate) {
      maxDate = row.transactionDate;
    }
  }

  const windowStart = addDaysIso(minDate, -DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS);
  const windowEnd = addDaysIso(maxDate, DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS);

  const walletCondition = or(
    eq(transactions.walletId, input.walletId),
    eq(transactions.toWalletId, input.walletId),
  );

  const dbRows = await db
    .select({
      id: transactions.id,
      type: transactions.type,
      amountSatang: transactions.amountSatang,
      walletId: transactions.walletId,
      toWalletId: transactions.toWalletId,
      categoryId: transactions.categoryId,
      merchant: transactions.merchant,
      note: transactions.note,
      transactionDate: transactions.transactionDate,
      source: transactions.source,
      isReconciled: transactions.isReconciled,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        gte(transactions.transactionDate, windowStart),
        lte(transactions.transactionDate, windowEnd),
        ...(walletCondition ? [walletCondition] : []),
      ),
    );

  const dbPool: ReconcileMatchedTransactionSummary[] = dbRows.map((row) => ({
    id: row.id,
    type: row.type,
    amountSatang: row.amountSatang,
    walletId: row.walletId,
    toWalletId: row.toWalletId,
    categoryId: row.categoryId,
    merchant: row.merchant,
    note: row.note,
    transactionDate: row.transactionDate,
    source: row.source,
    isReconciled: row.isReconciled,
  }));

  const items = reconcileStatementEntries(dedupedRows, dbPool, {
    walletId: input.walletId,
    maxDateDiffDays: DEFAULT_MAX_RECONCILE_DATE_DIFF_DAYS,
  });

  let matchedCount = 0;
  let possibleMatchCount = 0;
  let newCount = 0;
  for (const item of items) {
    if (item.status === "MATCHED") {
      matchedCount += 1;
    } else if (item.status === "POSSIBLE_MATCH") {
      possibleMatchCount += 1;
    } else {
      newCount += 1;
    }
  }

  return {
    walletId: input.walletId,
    fileType: classified.mode,
    totalExtractedCount,
    dedupRemovedCount,
    summary: {
      matchedCount,
      possibleMatchCount,
      newCount,
    },
    items,
    usedAiFallback,
  };
}

/**
 * Confirms reconciliation actions (`LINK` -> `isReconciled=true`, `CREATE` -> `source="STATEMENT"`, `SKIP`)
 * strictly scoped to `userId` and executed atomically via Neon HTTP `db.batch([...])`.
 */
export async function confirmReconciliation(
  db: Database,
  userId: string,
  input: ReconcileConfirmInput,
): Promise<ReconcileConfirmResult> {
  await assertUserOwnsActiveWallet(db, userId, input.walletId);

  const linkIds: string[] = [];
  const createActions: Array<
    Extract<ReconcileConfirmInput["actions"][number], { action: "CREATE" }>
  > = [];
  let skippedCount = 0;

  for (const action of input.actions) {
    if (action.action === "LINK") {
      linkIds.push(action.transactionId);
    } else if (action.action === "CREATE") {
      createActions.push(action);
    } else {
      skippedCount += 1;
    }
  }

  // Verify ownership of all LINK target transactions in one query
  if (linkIds.length > 0) {
    const ownedTxs = await db
      .select({
        id: transactions.id,
        walletId: transactions.walletId,
        toWalletId: transactions.toWalletId,
      })
      .from(transactions)
      .where(
        and(eq(transactions.userId, userId), inArray(transactions.id, linkIds)),
      );

    const ownedMap = new Map(ownedTxs.map((tx) => [tx.id, tx]));
    for (const txId of linkIds) {
      const found = ownedMap.get(txId);
      if (
        !found ||
        (found.walletId !== input.walletId && found.toWalletId !== input.walletId)
      ) {
        throw new FinanceServiceError(
          "NOT_FOUND",
          "Referenced transaction not found",
          404,
        );
      }
    }
  }

  // Verify ownership of all counterparty wallets (toWalletId / fromWalletId) and categories for CREATE actions
  for (const action of createActions) {
    if (action.type === "TRANSFER") {
      const hasTo = Boolean(action.toWalletId);
      const hasFrom = Boolean(action.fromWalletId);
      if (hasTo === hasFrom) {
        throw new FinanceServiceError(
          "VALIDATION_ERROR",
          "Transfer must specify either source or destination wallet",
          400,
        );
      }
    }
  }

  const counterpartyWalletIds = Array.from(
    new Set(
      createActions.flatMap((a) => {
        if (a.type !== "TRANSFER") {
          return [];
        }
        const ids: string[] = [];
        if (a.toWalletId) {
          ids.push(a.toWalletId);
        }
        if (a.fromWalletId) {
          ids.push(a.fromWalletId);
        }
        return ids;
      }),
    ),
  );
  if (counterpartyWalletIds.length > 0) {
    const ownedCounterpartyWallets = await db
      .select({ id: wallets.id, isActive: wallets.isActive })
      .from(wallets)
      .where(
        and(
          eq(wallets.userId, userId),
          inArray(wallets.id, counterpartyWalletIds),
        ),
      );

    const counterpartyMap = new Map(
      ownedCounterpartyWallets.map((w) => [w.id, w]),
    );
    for (const counterpartyId of counterpartyWalletIds) {
      const found = counterpartyMap.get(counterpartyId);
      if (!found) {
        throw new FinanceServiceError(
          "NOT_FOUND",
          "Counterparty wallet not found",
          404,
        );
      }
      if (!found.isActive || counterpartyId === input.walletId) {
        throw new FinanceServiceError(
          "VALIDATION_ERROR",
          "Invalid counterparty wallet for transfer",
          400,
        );
      }
    }
  }

  const categoryIds = Array.from(
    new Set(
      createActions
        .filter((a) => a.type !== "TRANSFER" && a.categoryId)
        .map((a) => a.categoryId as string),
    ),
  );
  if (categoryIds.length > 0) {
    const ownedCats = await db
      .select({ id: categories.id, type: categories.type })
      .from(categories)
      .where(
        and(eq(categories.userId, userId), inArray(categories.id, categoryIds)),
      );

    const catMap = new Map(ownedCats.map((c) => [c.id, c]));
    for (const action of createActions) {
      if (action.type === "TRANSFER" || !action.categoryId) {
        continue;
      }
      const foundCat = catMap.get(action.categoryId);
      if (!foundCat) {
        throw new FinanceServiceError("NOT_FOUND", "Category not found", 404);
      }
      const expectedCategoryType =
        action.type === "REFUND" ? "EXPENSE" : action.type;
      if (foundCat.type !== expectedCategoryType) {
        throw new FinanceServiceError(
          "VALIDATION_ERROR",
          "Category type does not match transaction type",
          400,
        );
      }
    }
  }

  const batchQueries: BatchItem<"pg">[] = [];
  const now = new Date();

  if (linkIds.length > 0) {
    batchQueries.push(
      db
        .update(transactions)
        .set({ isReconciled: true, updatedAt: now })
        .where(
          and(eq(transactions.userId, userId), inArray(transactions.id, linkIds)),
        ),
    );
  }

  if (createActions.length > 0) {
    batchQueries.push(
      db.insert(transactions).values(
        createActions.map((action) => {
          const isInboundTransfer =
            action.type === "TRANSFER" && Boolean(action.fromWalletId);
          const walletId =
            isInboundTransfer && action.fromWalletId
              ? action.fromWalletId
              : input.walletId;
          const toWalletId =
            action.type === "TRANSFER"
              ? isInboundTransfer
                ? input.walletId
                : action.toWalletId
              : null;

          return {
            userId,
            type: action.type,
            amountSatang: action.amountSatang,
            walletId,
            toWalletId,
            categoryId: action.type === "TRANSFER" ? null : action.categoryId,
            merchant: action.merchant,
            note: action.note ?? null,
            transactionDate: action.transactionDate,
            source: "STATEMENT" as const,
            isReconciled: true,
          };
        }),
      ),
    );
  }

  if (batchQueries.length > 0) {
    const [first, ...rest] = batchQueries;
    if (first) {
      await db.batch([first, ...rest]);
    }
  }

  return {
    linkedCount: linkIds.length,
    createdCount: createActions.length,
    skippedCount,
  };
}
