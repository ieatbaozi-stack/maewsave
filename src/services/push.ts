import { lookup as dnsLookup } from "node:dns";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { and, count, eq, inArray } from "drizzle-orm";
import { sendNotification } from "web-push";
import type { Database } from "@/db";
import { pushSubscriptions } from "@/db/finance-schema";
import { getServerEnv } from "@/lib/env";
import {
  isPrivateOrReservedIpv4,
  isSafePushEndpointUrl,
  parseIpv4Octets,
  type PushSubscriptionInput,
} from "@/lib/validation/finance";
import { FinanceServiceError } from "./wallets";

export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 20;
const PUSH_REQUEST_TIMEOUT_MS = 10_000;
const PUSH_TTL_SECONDS = 86_400;

export interface PushStatus {
  configured: boolean;
  vapidPublicKey: string | null;
  subscriptionCount: number;
  hasSubscription: boolean;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface PushDeliverySummary {
  configured: boolean;
  attempted: number;
  sent: number;
  removed: number;
  failed: number;
}

type VapidConfig =
  | {
      configured: true;
      publicKey: string;
      privateKey: string;
      subject: string;
    }
  | {
      configured: false;
      publicKey: string | null;
    };

function expandIpv6ToGroups(ipv6: string): number[] | null {
  const normalized = ipv6.toLowerCase();
  const lastColon = normalized.lastIndexOf(":");
  const tail = normalized.slice(lastColon + 1);
  let raw = normalized;

  if (tail.includes(".")) {
    const v4 = parseIpv4Octets(tail);
    if (!v4) {
      return null;
    }
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    raw = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = raw.split("::");
  if (halves.length > 2) {
    return null;
  }
  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing =
    halves.length === 2 ? Math.max(0, 8 - left.length - right.length) : 0;
  const parts = [
    ...left,
    ...Array.from({ length: missing }, () => "0"),
    ...right,
  ];
  if (parts.length !== 8) {
    return null;
  }

  const groups: number[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) {
      return null;
    }
    groups.push(Number.parseInt(part, 16));
  }
  return groups;
}

export function isPublicUnicastIp(rawIp: string): boolean {
  const clean = (rawIp.split("%")[0] ?? rawIp).trim();
  const version = isIP(clean);
  if (version === 4) {
    const octets = parseIpv4Octets(clean);
    return octets !== null && !isPrivateOrReservedIpv4(octets);
  }
  if (version === 6) {
    const groups = expandIpv6ToGroups(clean);
    if (!groups) {
      return false;
    }
    const g0 = groups[0] ?? 0;
    const g1 = groups[1] ?? 0;
    const g2 = groups[2] ?? 0;
    const g3 = groups[3] ?? 0;
    const g4 = groups[4] ?? 0;
    const g5 = groups[5] ?? 0;
    const g6 = groups[6] ?? 0;
    const g7 = groups[7] ?? 0;

    // Unspecified ::/128 and Loopback ::1/128
    if (
      g0 === 0 &&
      g1 === 0 &&
      g2 === 0 &&
      g3 === 0 &&
      g4 === 0 &&
      g5 === 0 &&
      g6 === 0 &&
      (g7 === 0 || g7 === 1)
    ) {
      return false;
    }

    // IPv4-mapped ::ffff:0:0/96 — check embedded IPv4 against private/reserved ranges
    if (
      g0 === 0 &&
      g1 === 0 &&
      g2 === 0 &&
      g3 === 0 &&
      g4 === 0 &&
      g5 === 0xffff
    ) {
      return !isPrivateOrReservedIpv4([
        (g6 >> 8) & 0xff,
        g6 & 0xff,
        (g7 >> 8) & 0xff,
        g7 & 0xff,
      ]);
    }

    // Deprecated IPv4-compatible ::/96 and NAT64 64:ff9b::/96
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
      return false;
    }
    if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
      return false;
    }
    // Discard-only 100::/64
    if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) {
      return false;
    }
    // Documentation 2001:db8::/32
    if (g0 === 0x2001 && g1 === 0x0db8) {
      return false;
    }
    // ULA fc00::/7, Link-local fe80::/10, Site-local fec0::/10, Multicast ff00::/8
    if (
      (g0 & 0xfe00) === 0xfc00 ||
      (g0 & 0xffc0) === 0xfe80 ||
      (g0 & 0xffc0) === 0xfec0 ||
      (g0 & 0xff00) === 0xff00
    ) {
      return false;
    }
    // Require Global Unicast 2000::/3
    return (g0 & 0xe000) === 0x2000;
  }
  return false;
}

function createSsrfBlockedError(): NodeJS.ErrnoException {
  const err: NodeJS.ErrnoException = new Error(
    "Blocked non-public push endpoint IP address",
  );
  err.code = "ERR_SSRF_BLOCKED";
  return err;
}

export const ssrfSafeDnsLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, options, (err, address, family) => {
    if (err) {
      callback(err, address, family);
      return;
    }

    if (Array.isArray(address)) {
      if (
        address.length === 0 ||
        !address.every((entry) => isPublicUnicastIp(entry.address))
      ) {
        callback(createSsrfBlockedError(), [], undefined);
        return;
      }
      callback(null, address);
      return;
    }

    if (!isPublicUnicastIp(address)) {
      callback(createSsrfBlockedError(), "", undefined);
      return;
    }

    callback(null, address, family);
  });
};

export function createSsrfSafePushAgent(): https.Agent {
  return new https.Agent({
    keepAlive: false,
    lookup: ssrfSafeDnsLookup,
  });
}

const pushHttpsAgent = createSsrfSafePushAgent();

function isValidVapidSubject(subject: string): boolean {
  return subject.startsWith("https://") || subject.startsWith("mailto:");
}

export function getPushVapidConfig(): VapidConfig {
  try {
    const env = getServerEnv();
    const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
    const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
    const subject = env.VAPID_SUBJECT?.trim() ?? "";

    if (
      publicKey.length > 0 &&
      privateKey.length > 0 &&
      subject.length > 0 &&
      isValidVapidSubject(subject)
    ) {
      return {
        configured: true,
        publicKey,
        privateKey,
        subject,
      };
    }

    return {
      configured: false,
      publicKey: publicKey.length > 0 ? publicKey : null,
    };
  } catch {
    return {
      configured: false,
      publicKey: null,
    };
  }
}

export function isWebPushConfigured(): boolean {
  return getPushVapidConfig().configured;
}

// Non-awaited query builder so callers can compose push subscription counts into db.batch([...])
export function buildPushSubscriptionCountQuery(db: Database, userId: string) {
  return db
    .select({ total: count() })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
}

export function buildPushStatusFromCount(subscriptionCount: number): PushStatus {
  const config = getPushVapidConfig();
  const normalizedCount =
    Number.isFinite(subscriptionCount) && subscriptionCount > 0
      ? Math.trunc(subscriptionCount)
      : 0;

  return {
    configured: config.configured,
    vapidPublicKey: config.publicKey,
    subscriptionCount: normalizedCount,
    hasSubscription: normalizedCount > 0,
  };
}

export async function getPushStatus(
  db: Database,
  userId: string,
): Promise<PushStatus> {
  const rows = await buildPushSubscriptionCountQuery(db, userId);
  return buildPushStatusFromCount(Number(rows[0]?.total ?? 0));
}

export async function upsertPushSubscription(
  db: Database,
  userId: string,
  input: PushSubscriptionInput,
): Promise<{ id: string; createdAt: string }> {
  const existingForEndpoint = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.userId, userId),
        eq(pushSubscriptions.endpoint, input.endpoint),
      ),
    )
    .limit(1);

  if (!existingForEndpoint[0]) {
    const countRows = await buildPushSubscriptionCountQuery(db, userId);
    if (Number(countRows[0]?.total ?? 0) >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
      throw new FinanceServiceError(
        "LIMIT_REACHED",
        "Maximum push subscriptions limit reached",
        409,
      );
    }
  }

  const rows = await db
    .insert(pushSubscriptions)
    .values({
      userId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        createdAt: new Date(),
      },
    })
    .returning({
      id: pushSubscriptions.id,
      createdAt: pushSubscriptions.createdAt,
    });

  const saved = rows[0];
  if (!saved) {
    throw new Error("Failed to save push subscription");
  }

  return {
    id: saved.id,
    createdAt: saved.createdAt.toISOString(),
  };
}

export async function deletePushSubscription(
  db: Database,
  userId: string,
  endpoint: string,
): Promise<{ deleted: boolean }> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.userId, userId),
        eq(pushSubscriptions.endpoint, endpoint),
      ),
    )
    .returning({ id: pushSubscriptions.id });

  return { deleted: rows.length > 0 };
}

function getPushErrorStatusCode(err: unknown): number | null {
  if (err && typeof err === "object" && "statusCode" in err) {
    const raw = (err as { statusCode?: unknown }).statusCode;
    if (typeof raw === "number" && Number.isInteger(raw)) {
      return raw;
    }
  }
  return null;
}

export async function sendPushNotificationToUser(
  db: Database,
  userId: string,
  payload: PushNotificationPayload,
): Promise<PushDeliverySummary> {
  const config = getPushVapidConfig();
  if (!config.configured) {
    return {
      configured: false,
      attempted: 0,
      sent: 0,
      removed: 0,
      failed: 0,
    };
  }

  const subscriptions = await db
    .select({
      id: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  if (subscriptions.length === 0) {
    return {
      configured: true,
      attempted: 0,
      sent: 0,
      removed: 0,
      failed: 0,
    };
  }

  const serializedPayload = JSON.stringify(payload);
  const expiredIds: string[] = [];
  let sent = 0;
  let failed = 0;

  for (const sub of subscriptions) {
    if (!isSafePushEndpointUrl(sub.endpoint)) {
      expiredIds.push(sub.id);
      continue;
    }

    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        serializedPayload,
        {
          vapidDetails: {
            subject: config.subject,
            publicKey: config.publicKey,
            privateKey: config.privateKey,
          },
          TTL: PUSH_TTL_SECONDS,
          timeout: PUSH_REQUEST_TIMEOUT_MS,
          agent: pushHttpsAgent,
        },
      );
      sent += 1;
    } catch (err) {
      const statusCode = getPushErrorStatusCode(err);
      if (statusCode === 404 || statusCode === 410) {
        expiredIds.push(sub.id);
      } else {
        failed += 1;
      }
    }
  }

  if (expiredIds.length > 0) {
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          inArray(pushSubscriptions.id, expiredIds),
        ),
      );
  }

  return {
    configured: true,
    attempted: subscriptions.length,
    sent,
    removed: expiredIds.length,
    failed,
  };
}

export async function sendTestPushToUser(
  db: Database,
  userId: string,
): Promise<PushDeliverySummary> {
  const config = getPushVapidConfig();
  if (!config.configured) {
    throw new FinanceServiceError(
      "PUSH_NOT_CONFIGURED",
      "Web Push is not configured",
      503,
    );
  }

  const status = await getPushStatus(db, userId);
  if (!status.hasSubscription) {
    throw new FinanceServiceError(
      "NO_PUSH_SUBSCRIPTIONS",
      "No active push subscriptions found for this account",
      400,
    );
  }

  return sendPushNotificationToUser(db, userId, {
    title: "maewsave",
    body: "Push notifications are active on this device.",
    url: "/settings",
    tag: "maewsave-push-test",
  });
}
