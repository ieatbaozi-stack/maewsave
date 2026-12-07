import { z } from "zod";
import {
  CATEGORY_TYPES,
  RECURRING_ACTION_TYPES,
  RECURRING_FREQUENCIES,
  TRANSACTION_TYPES,
  WALLET_TYPES,
} from "@/db/finance-schema";
import {
  getMonthRange,
  isValidIsoDate,
} from "@/domain/billing-cycle";
import { MAX_SAFE_SATANG } from "@/domain/money";

export const CATEGORY_ICON_KEYS = [
  "utensils",
  "coffee",
  "car",
  "shopping-bag",
  "home",
  "heart-pulse",
  "tv",
  "plane",
  "zap",
  "wallet",
  "briefcase",
  "gift",
  "tag",
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export const uuidParamSchema = z.string().uuid();

const billingDaySchema = z.number().int().min(1).max(31).nullable();

export const walletQuerySchema = z.object({
  includeInactive: z.enum(["true", "false"]).optional(),
});

export const createWalletSchema = z
  .object({
    alias: z.string().trim().min(1).max(50),
    type: z.enum(WALLET_TYPES),
    statementDay: billingDaySchema.optional().default(null),
    dueDay: billingDaySchema.optional().default(null),
    initialBalanceSatang: z
      .number()
      .int()
      .min(-MAX_SAFE_SATANG)
      .max(MAX_SAFE_SATANG)
      .optional()
      .default(0),
  })
  .transform((data) => ({
    ...data,
    statementDay: data.type === "CREDIT_CARD" ? data.statementDay : null,
    dueDay: data.type === "CREDIT_CARD" ? data.dueDay : null,
  }));

export const updateWalletSchema = z
  .object({
    alias: z.string().trim().min(1).max(50).optional(),
    type: z.enum(WALLET_TYPES).optional(),
    statementDay: billingDaySchema.optional(),
    dueDay: billingDaySchema.optional(),
    initialBalanceSatang: z
      .number()
      .int()
      .min(-MAX_SAFE_SATANG)
      .max(MAX_SAFE_SATANG)
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(50),
  type: z.enum(CATEGORY_TYPES),
  icon: z.enum(CATEGORY_ICON_KEYS).nullable().optional().default("tag"),
});

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    icon: z.enum(CATEGORY_ICON_KEYS).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const seedCategoriesSchema = z.object({
  action: z.literal("seed"),
  locale: z.enum(["th", "en"]),
});

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .refine((val) => isValidIsoDate(val), "Invalid calendar date");

export const QUICK_INPUT_SOURCES = ["MANUAL", "AI_TEXT", "AI_SLIP"] as const;

export const transactionPayloadSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    amountSatang: z.number().int().min(1).max(MAX_SAFE_SATANG),
    walletId: z.string().uuid(),
    toWalletId: z.string().uuid().nullable().optional().default(null),
    categoryId: z.string().uuid().nullable().optional().default(null),
    merchant: z.string().trim().min(1).max(120),
    note: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
    transactionDate: isoDateSchema,
    source: z.enum(QUICK_INPUT_SOURCES).optional().default("MANUAL"),
  })
  .superRefine((data, ctx) => {
    if (data.type === "TRANSFER") {
      if (!data.toWalletId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["toWalletId"],
          message: "Destination wallet is required for transfers",
        });
      } else if (data.toWalletId === data.walletId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["toWalletId"],
          message: "Source and destination wallets must be different",
        });
      }
      if (data.categoryId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["categoryId"],
          message: "Transfers cannot have a category",
        });
      }
    } else if (data.toWalletId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toWalletId"],
        message: "Destination wallet is only allowed for transfers",
      });
    }
  });

export const ledgerQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be YYYY-MM")
    .refine((val) => getMonthRange(val) !== null, "Month year out of allowed range")
    .optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  walletId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
  overview: z.enum(["0", "1"]).optional(),
});

export type WalletQueryInput = z.infer<typeof walletQuerySchema>;
export type CreateWalletInput = z.infer<typeof createWalletSchema>;
export type UpdateWalletInput = z.infer<typeof updateWalletSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type TransactionPayloadInput = Omit<
  z.infer<typeof transactionPayloadSchema>,
  "source"
> & {
  source?: (typeof QUICK_INPUT_SOURCES)[number];
};
export type LedgerQueryInput = z.infer<typeof ledgerQuerySchema>;

const recurringBillingDaySchema = z.number().int().min(1).max(31);
const recurringBillingMonthSchema = z.number().int().min(1).max(12).nullable();

export const createRecurringRuleSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    amountSatang: z.number().int().min(1).max(MAX_SAFE_SATANG),
    walletId: z.string().uuid(),
    categoryId: z.string().uuid().nullable().optional().default(null),
    frequency: z.enum(RECURRING_FREQUENCIES),
    billingDay: recurringBillingDaySchema,
    billingMonth: recurringBillingMonthSchema.optional().default(null),
    actionType: z.enum(RECURRING_ACTION_TYPES),
    nextRunDate: isoDateSchema.optional(),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.frequency === "YEARLY" && data.billingMonth === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["billingMonth"],
        message: "Billing month is required for yearly recurring rules",
      });
    }
    if (data.frequency === "MONTHLY" && data.billingMonth !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["billingMonth"],
        message: "Billing month must be null for monthly recurring rules",
      });
    }
  });

export const updateRecurringRuleSchema = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    amountSatang: z.number().int().min(1).max(MAX_SAFE_SATANG).optional(),
    walletId: z.string().uuid().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    frequency: z.enum(RECURRING_FREQUENCIES).optional(),
    billingDay: recurringBillingDaySchema.optional(),
    billingMonth: recurringBillingMonthSchema.optional(),
    actionType: z.enum(RECURRING_ACTION_TYPES).optional(),
    nextRunDate: isoDateSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  })
  .superRefine((data, ctx) => {
    if (
      data.frequency === "MONTHLY" &&
      data.billingMonth !== undefined &&
      data.billingMonth !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["billingMonth"],
        message: "Billing month must be null for monthly recurring rules",
      });
    }
    if (data.frequency === "YEARLY" && data.billingMonth === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["billingMonth"],
        message: "Billing month is required for yearly recurring rules",
      });
    }
  });

export const markRecurringPaidSchema = z.object({
  expectedNextRunDate: isoDateSchema.optional(),
  paidDate: isoDateSchema.optional(),
  amountSatang: z.number().int().min(1).max(MAX_SAFE_SATANG).optional(),
  note: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

const BLOCKED_PUSH_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".arpa",
] as const;

export function parseIpv4Octets(
  host: string,
): [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return null;
  }
  const octets = [match[1], match[2], match[3], match[4]].map((part) =>
    Number.parseInt(part ?? "", 10),
  );
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) {
    return null;
  }
  return [
    octets[0] ?? 0,
    octets[1] ?? 0,
    octets[2] ?? 0,
    octets[3] ?? 0,
  ];
}

export function isPrivateOrReservedIpv4([
  a,
  b,
  c,
]: [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) {
    return true;
  }
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 0 && (c === 0 || c === 2)) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 198 && (b === 18 || b === 19)) {
    return true;
  }
  if (a === 198 && b === 51 && c === 100) {
    return true;
  }
  if (a === 203 && b === 0 && c === 113) {
    return true;
  }
  return false;
}

export function isTrustedPushServiceHost(host: string): boolean {
  if (
    host === "web.push.apple.com" ||
    host.endsWith(".push.apple.com") ||
    host === "fcm.googleapis.com" ||
    host === "android.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com")
  ) {
    return true;
  }
  return false;
}

export function isSafePushEndpointUrl(rawUrl: string): boolean {
  if (
    rawUrl.length === 0 ||
    rawUrl.length > 2048 ||
    /[\s\u0000-\u001f\u007f]/.test(rawUrl)
  ) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return false;
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    return false;
  }
  if (parsed.hash !== "") {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host || !host.includes(".")) {
    return false;
  }
  if (host.startsWith("[") || host.includes(":")) {
    return false;
  }
  if (
    host === "localhost" ||
    BLOCKED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return false;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4 && isPrivateOrReservedIpv4(ipv4)) {
    return false;
  }

  return isTrustedPushServiceHost(host);
}

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function decodeBase64UrlBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(input)) {
    return null;
  }
  const unpadded = input.replace(/=+$/, "");
  if (unpadded.length === 0 || unpadded.length % 4 === 1) {
    return null;
  }
  // If '=' padding was provided, its total length must be a multiple of 4
  if (unpadded.length !== input.length && input.length % 4 !== 0) {
    return null;
  }

  const outLength = Math.floor((unpadded.length * 3) / 4);
  const out = new Uint8Array(outLength);
  let outIdx = 0;

  for (let i = 0; i < unpadded.length; i += 4) {
    const c0 = BASE64URL_ALPHABET.indexOf(unpadded[i] ?? "");
    const c1 = BASE64URL_ALPHABET.indexOf(unpadded[i + 1] ?? "");
    const c2 = i + 2 < unpadded.length ? BASE64URL_ALPHABET.indexOf(unpadded[i + 2] ?? "") : 0;
    const c3 = i + 3 < unpadded.length ? BASE64URL_ALPHABET.indexOf(unpadded[i + 3] ?? "") : 0;

    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      return null;
    }

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLength) {
      out[outIdx++] = (triple >> 16) & 0xff;
    }
    if (outIdx < outLength) {
      out[outIdx++] = (triple >> 8) & 0xff;
    }
    if (outIdx < outLength) {
      out[outIdx++] = triple & 0xff;
    }
  }

  return out;
}

const pushEndpointSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isSafePushEndpointUrl, "Push endpoint must be a valid trusted HTTPS push URL");

export const pushSubscriptionSchema = z.object({
  endpoint: pushEndpointSchema,
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(86)
      .max(128)
      .refine((val) => {
        const bytes = decodeBase64UrlBytes(val);
        return bytes !== null && bytes.length === 65 && bytes[0] === 0x04;
      }, "p256dh must be a valid 65-byte uncompressed P-256 base64url key"),
    auth: z
      .string()
      .trim()
      .min(22)
      .max(128)
      .refine((val) => {
        const bytes = decodeBase64UrlBytes(val);
        return bytes !== null && bytes.length >= 16 && bytes.length <= 64;
      }, "auth must be a valid base64url secret (16-64 bytes)"),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: pushEndpointSchema,
});

export const aiTextParseSchema = z.object({
  text: z.string().trim().min(1).max(1000),
});

export const geminiQuickInputOutputSchema = z.object({
  type: z.enum(TRANSACTION_TYPES),
  amountBaht: z.union([
    z.string().trim().min(1).max(32),
    z.number().finite().positive().max(1_000_000_000),
  ]),
  walletAliasOrId: z.string().trim().max(100).nullable().optional().default(null),
  toWalletAliasOrId: z.string().trim().max(100).nullable().optional().default(null),
  categoryNameOrId: z.string().trim().max(100).nullable().optional().default(null),
  merchant: z.string().trim().min(1).max(120),
  note: z.string().trim().max(500).nullable().optional().default(null),
  transactionDate: z.string().trim().max(32).nullable().optional().default(null),
});

export const geminiStatementRowSchema = z.object({
  type: z.enum(TRANSACTION_TYPES),
  transferDirection: z
    .enum(["OUTBOUND", "INBOUND"])
    .nullable()
    .optional()
    .default(null),
  amountBaht: z.union([
    z.string().trim().min(1).max(32),
    z.number().finite().positive().max(1_000_000_000),
  ]),
  transactionDate: z.string().trim().min(4).max(32),
  merchant: z.string().trim().min(1).max(120),
  note: z.string().trim().max(300).nullable().optional().default(null),
  categoryNameOrId: z.string().trim().max(100).nullable().optional().default(null),
});

export const geminiStatementExtractionOutputSchema = z.object({
  transactions: z.array(geminiStatementRowSchema).max(500),
});

export const reconcileParseFieldsSchema = z.object({
  walletId: z.string().uuid(),
  pdfPassword: z.string().max(128).optional(),
});

export const reconcileLinkActionSchema = z.object({
  action: z.literal("LINK"),
  candidateId: z.string().trim().min(1).max(100),
  transactionId: z.string().uuid(),
});

export const reconcileCreateActionSchema = z.object({
  action: z.literal("CREATE"),
  candidateId: z.string().trim().min(1).max(100),
  type: z.enum(TRANSACTION_TYPES),
  amountSatang: z.number().int().min(1).max(MAX_SAFE_SATANG),
  fromWalletId: z.string().uuid().nullable().optional().default(null),
  toWalletId: z.string().uuid().nullable().optional().default(null),
  categoryId: z.string().uuid().nullable().optional().default(null),
  merchant: z.string().trim().min(1).max(120),
  note: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  transactionDate: isoDateSchema,
});

export const reconcileSkipActionSchema = z.object({
  action: z.literal("SKIP"),
  candidateId: z.string().trim().min(1).max(100),
});

export const reconcileConfirmActionSchema = z
  .discriminatedUnion("action", [
    reconcileLinkActionSchema,
    reconcileCreateActionSchema,
    reconcileSkipActionSchema,
  ])
  .superRefine((item, ctx) => {
    if (item.action === "CREATE") {
      if (item.type === "TRANSFER") {
        const hasFrom = item.fromWalletId !== null;
        const hasTo = item.toWalletId !== null;
        if (hasFrom && hasTo) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["fromWalletId"],
            message:
              "Provide either source or destination wallet for transfer, not both",
          });
        } else if (!hasFrom && !hasTo) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["toWalletId"],
            message: "Source or destination wallet is required for transfers",
          });
        }
        if (item.categoryId !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["categoryId"],
            message: "Transfers cannot have a category",
          });
        }
      } else {
        if (item.toWalletId !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["toWalletId"],
            message: "Destination wallet is only allowed for transfers",
          });
        }
        if (item.fromWalletId !== null) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["fromWalletId"],
            message: "Source wallet is only allowed for transfers",
          });
        }
      }
    }
  });

export const reconcileConfirmSchema = z
  .object({
    walletId: z.string().uuid(),
    actions: z.array(reconcileConfirmActionSchema).min(1).max(200),
  })
  .superRefine((data, ctx) => {
    const seenLinkIds = new Set<string>();
    for (let i = 0; i < data.actions.length; i += 1) {
      const act = data.actions[i];
      if (!act) {
        continue;
      }
      if (act.action === "CREATE" && act.type === "TRANSFER") {
        if (act.toWalletId === data.walletId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["actions", i, "toWalletId"],
            message: "Source and destination wallets must be different",
          });
        }
        if (act.fromWalletId === data.walletId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["actions", i, "fromWalletId"],
            message: "Source and destination wallets must be different",
          });
        }
      }
      if (act.action === "LINK") {
        if (seenLinkIds.has(act.transactionId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["actions", i, "transactionId"],
            message: "Duplicate LINK transactionId in batch",
          });
        }
        seenLinkIds.add(act.transactionId);
      }
    }
  });

export type CreateRecurringRuleInput = z.infer<typeof createRecurringRuleSchema>;
export type UpdateRecurringRuleInput = z.infer<typeof updateRecurringRuleSchema>;
export type MarkRecurringPaidInput = z.infer<typeof markRecurringPaidSchema>;
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeSchema>;
export type AiTextParseInput = z.infer<typeof aiTextParseSchema>;
export type GeminiQuickInputOutput = z.infer<typeof geminiQuickInputOutputSchema>;
export type GeminiStatementExtractionOutput = z.infer<
  typeof geminiStatementExtractionOutputSchema
>;
export type ReconcileParseFieldsInput = z.infer<typeof reconcileParseFieldsSchema>;
export type ReconcileCreateActionInput = Omit<
  z.infer<typeof reconcileCreateActionSchema>,
  "fromWalletId"
> & {
  fromWalletId?: string | null;
};
export type ReconcileConfirmActionInput =
  | z.infer<typeof reconcileLinkActionSchema>
  | ReconcileCreateActionInput
  | z.infer<typeof reconcileSkipActionSchema>;
export interface ReconcileConfirmInput {
  walletId: string;
  actions: ReconcileConfirmActionInput[];
}
