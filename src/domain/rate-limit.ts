import { createHash } from "node:crypto";

export interface RateLimitRule {
  readonly scope: string;
  readonly max: number;
  readonly windowSec: number;
}

export const RATE_LIMIT_RULES = {
  INVITE_CHECK_IP: { scope: "invite:check:ip", max: 10, windowSec: 600 },
  OTP_REQUEST_IP: { scope: "otp:req:ip", max: 5, windowSec: 600 },
  OTP_VERIFY_IP: { scope: "otp:ver:ip", max: 10, windowSec: 600 },
  OTP_REQUEST_EMAIL_COOLDOWN: { scope: "otp:cd:email", max: 1, windowSec: 60 },
  OTP_REQUEST_EMAIL_HOURLY: { scope: "otp:hr:email", max: 5, windowSec: 3600 },
  OTP_REQUEST_EMAIL_DAILY: { scope: "otp:day:email", max: 10, windowSec: 86400 },
  ADMIN_CREATE_INVITE_DAILY: { scope: "admin:inv:day", max: 20, windowSec: 86400 },
  FINANCE_MUTATION_USER_1M: { scope: "fin:mut:u:1m", max: 60, windowSec: 60 },
  FINANCE_OVERVIEW_USER_1M: { scope: "fin:ov:u:1m", max: 30, windowSec: 60 },
  CATEGORY_SEED_USER_1H: { scope: "cat:seed:u:1h", max: 5, windowSec: 3600 },
  PUSH_SUBSCRIPTION_USER_1M: { scope: "push:sub:u:1m", max: 20, windowSec: 60 },
  PUSH_TEST_USER_1H: { scope: "push:test:u:1h", max: 5, windowSec: 3600 },
  AI_QUICK_PARSE_USER_1M: { scope: "ai:parse:u:1m", max: 20, windowSec: 60 },
  RECONCILE_PARSE_USER_1M: { scope: "rec:parse:u:1m", max: 10, windowSec: 60 },
  RECONCILE_CONFIRM_USER_1M: { scope: "rec:confirm:u:1m", max: 20, windowSec: 60 },
  PASSKEY_AUTH_IP: { scope: "passkey:auth:ip", max: 20, windowSec: 600 },
  PASSKEY_REGISTER_IP: { scope: "passkey:reg:ip", max: 10, windowSec: 600 },
  PASSKEY_MUTATION_IP: { scope: "passkey:mut:ip", max: 20, windowSec: 600 },
} as const satisfies Record<string, RateLimitRule>;

const PASSKEY_AUTH_PATHS = new Set([
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
]);

const PASSKEY_REGISTER_PATHS = new Set([
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
]);

export function resolvePasskeyRateLimitRule(authPath: string): RateLimitRule | null {
  if (!authPath.startsWith("/passkey/")) {
    return null;
  }
  if (PASSKEY_AUTH_PATHS.has(authPath)) {
    return RATE_LIMIT_RULES.PASSKEY_AUTH_IP;
  }
  if (PASSKEY_REGISTER_PATHS.has(authPath)) {
    return RATE_LIMIT_RULES.PASSKEY_REGISTER_IP;
  }
  return RATE_LIMIT_RULES.PASSKEY_MUTATION_IP;
}

export function hashRateLimitSubject(subject: string): string {
  return createHash("sha256")
    .update(subject.trim().toLowerCase(), "utf8")
    .digest("hex")
    .slice(0, 32);
}

export function buildRateLimitKey(scope: string, subject: string): string {
  return `${scope}:${hashRateLimitSubject(subject)}`;
}

export function getUtcDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function buildGlobalOtpDailyCapKey(now: Date = new Date()): string {
  return `otp:global:day:${getUtcDateKey(now)}`;
}

export function getSecondsUntilNextUtcMidnight(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  return Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
}

export function calculateRetryAfterSeconds(resetAt: Date, now: Date = new Date()): number {
  return Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
}
