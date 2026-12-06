import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "../../../src/db/schema";

export type E2EDatabase = NeonHttpDatabase<typeof schema>;

export interface IsolatedE2EUser {
  userId: string;
  email: string;
  sessionToken: string;
  bankWalletId: string;
  cardWalletId: string;
  expenseCategoryId: string;
}

export function getE2EDatabaseUrl(): string {
  if (!process.env.DATABASE_URL && existsSync(".env.local")) {
    dotenv.config({ path: ".env.local", quiet: true });
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is required to run @requires-db Playwright E2E tests.",
    );
  }
  return databaseUrl;
}

export function createE2EDb(): E2EDatabase {
  const sqlClient = neon(getE2EDatabaseUrl());
  return drizzle(sqlClient, { schema });
}

export function createSignedSessionCookie(params: {
  sessionToken: string;
  secret: string;
  baseURL: string;
}): {
  name: string;
  value: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  sameSite: "Lax";
  secure: boolean;
} {
  const signature = crypto
    .createHmac("sha256", params.secret)
    .update(params.sessionToken)
    .digest("base64");
  const value = encodeURIComponent(`${params.sessionToken}.${signature}`);
  const parsed = new URL(params.baseURL);
  const isHttps = parsed.protocol === "https:";

  return {
    name: isHttps
      ? "__Secure-better-auth.session_token"
      : "better-auth.session_token",
    value,
    domain: parsed.hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttps,
  };
}

export async function createIsolatedE2EUser(
  db: E2EDatabase,
): Promise<IsolatedE2EUser> {
  const suffix = crypto.randomUUID();
  const userId = `e2e-user-${suffix}`;
  const email = `e2e-${suffix.slice(0, 12)}@example.test`;
  const sessionId = `e2e-session-${suffix}`;
  const sessionToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

  await db.insert(schema.user).values({
    id: userId,
    name: "E2E Test User",
    email,
    emailVerified: true,
  });

  await db.insert(schema.session).values({
    id: sessionId,
    userId,
    token: sessionToken,
    expiresAt,
  });

  const [bankWallet] = await db
    .insert(schema.wallets)
    .values({
      userId,
      alias: "Bank A",
      type: "BANK_CASH",
      initialBalanceSatang: 1_000_000,
      isActive: true,
    })
    .returning({ id: schema.wallets.id });

  const [cardWallet] = await db
    .insert(schema.wallets)
    .values({
      userId,
      alias: "Card A",
      type: "CREDIT_CARD",
      statementDay: 15,
      dueDay: 5,
      initialBalanceSatang: 0,
      isActive: true,
    })
    .returning({ id: schema.wallets.id });

  const [expenseCategory] = await db
    .insert(schema.categories)
    .values({
      userId,
      name: "Food",
      type: "EXPENSE",
      icon: "utensils",
    })
    .returning({ id: schema.categories.id });

  if (!bankWallet || !cardWallet || !expenseCategory) {
    throw new Error("Failed to seed isolated E2E user fixtures.");
  }

  return {
    userId,
    email,
    sessionToken,
    bankWalletId: bankWallet.id,
    cardWalletId: cardWallet.id,
    expenseCategoryId: expenseCategory.id,
  };
}

export async function createE2ESession(
  db: E2EDatabase,
  userId: string,
): Promise<string> {
  const sessionToken = crypto.randomBytes(32).toString("hex");
  await db.insert(schema.session).values({
    id: `e2e-session-${crypto.randomUUID()}`,
    userId,
    token: sessionToken,
    expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
  });
  return sessionToken;
}

export async function cleanupE2EUser(
  db: E2EDatabase,
  userId: string,
): Promise<void> {
  await db.delete(schema.user).where(eq(schema.user.id, userId));
}
