import https from "node:https";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db";

const mockGetServerEnv = vi.fn();
const mockSendNotification = vi.fn();
const mockDnsLookup = vi.fn();

vi.mock("node:dns", () => ({
  lookup: (...args: unknown[]) => mockDnsLookup(...args),
}));

vi.mock("@/lib/env", () => ({
  getServerEnv: () => mockGetServerEnv(),
}));

vi.mock("web-push", () => ({
  sendNotification: (...args: unknown[]) => mockSendNotification(...args),
}));

import {
  buildPushStatusFromCount,
  buildPushSubscriptionCountQuery,
  deletePushSubscription,
  getPushStatus,
  isPublicUnicastIp,
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  sendPushNotificationToUser,
  sendTestPushToUser,
  ssrfSafeDnsLookup,
  upsertPushSubscription,
} from "../push";

const USER_1 = "user-1";
const ENDPOINT_1 = "https://web.push.apple.com/Q/SubOne";
const ENDPOINT_2 = "https://fcm.googleapis.com/fcm/send/SubTwo";
const VALID_P256DH = Buffer.concat([Buffer.from([0x04]), Buffer.alloc(64, 0x42)]).toString(
  "base64url",
);
const VALID_AUTH = Buffer.alloc(16, 0x41).toString("base64url");
const TEST_VAPID_PUBLIC_KEY = Buffer.alloc(65, 0x22).toString("base64url");
const TEST_VAPID_PRIVATE_KEY = Buffer.alloc(32, 0x11).toString("base64url");

function createSelectChain(results: unknown[][]) {
  let callIndex = 0;
  return vi.fn(() => {
    const nextRows = () => results[callIndex++] ?? [];
    const whereReturn = {
      limit: vi.fn(async () => nextRows()),
      then: (resolve: (value: unknown[]) => void) => resolve(nextRows()),
    };
    return {
      from: vi.fn(() => ({
        where: vi.fn(() => whereReturn),
      })),
    };
  });
}

describe("src/services/push", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetServerEnv.mockReturnValue({
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: TEST_VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY: TEST_VAPID_PRIVATE_KEY,
      VAPID_SUBJECT: "mailto:security@example.test",
    });
  });

  it("reports configured: false gracefully when VAPID env vars are absent", async () => {
    mockGetServerEnv.mockReturnValue({
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: undefined,
    });

    const db = {
      select: createSelectChain([[{ total: 0 }]]),
    } as unknown as Database;

    await expect(getPushStatus(db, USER_1)).resolves.toEqual({
      configured: false,
      vapidPublicKey: null,
      subscriptionCount: 0,
      hasSubscription: false,
    });

    await expect(sendTestPushToUser(db, USER_1)).rejects.toMatchObject({
      code: "PUSH_NOT_CONFIGURED",
      status: 503,
    });
  });

  it("enforces subscription cap, resets createdAt on upsert conflict, and deletes scoped to userId", async () => {
    const cappedDb = {
      select: createSelectChain([[], [{ total: MAX_PUSH_SUBSCRIPTIONS_PER_USER }]]),
      insert: vi.fn(),
    } as unknown as Database;

    await expect(
      upsertPushSubscription(cappedDb, USER_1, {
        endpoint: ENDPOINT_1,
        keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
      }),
    ).rejects.toMatchObject({ code: "LIMIT_REACHED", status: 409 });

    const now = new Date("2026-12-06T00:00:00.000Z");
    const onConflictSpy = vi.fn(() => ({
      returning: vi.fn(async () => [{ id: "sub-1", createdAt: now }]),
    }));
    const saveDb = {
      select: createSelectChain([[{ id: "sub-1" }]]),
      insert: vi.fn(() => ({
        values: vi.fn(() => ({
          onConflictDoUpdate: onConflictSpy,
        })),
      })),
      delete: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi.fn(async () => [{ id: "sub-1" }]),
        })),
      })),
    } as unknown as Database;

    await expect(
      upsertPushSubscription(saveDb, USER_1, {
        endpoint: ENDPOINT_1,
        keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
      }),
    ).resolves.toEqual({
      id: "sub-1",
      createdAt: now.toISOString(),
    });

    expect(onConflictSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({
          userId: USER_1,
          p256dh: VALID_P256DH,
          auth: VALID_AUTH,
          createdAt: expect.any(Date),
        }),
      }),
    );

    await expect(deletePushSubscription(saveDb, USER_1, ENDPOINT_1)).resolves.toEqual({
      deleted: true,
    });
  });

  it("passes SSRF-safe https.Agent, deletes expired 404/410 subscriptions, and preserves 500s", async () => {
    mockSendNotification
      .mockResolvedValueOnce({ statusCode: 201, body: "", headers: {} })
      .mockRejectedValueOnce(Object.assign(new Error("Gone"), { statusCode: 410 }))
      .mockRejectedValueOnce(Object.assign(new Error("Server Error"), { statusCode: 500 }));

    const whereSpy = vi.fn(async () => undefined);
    const db = {
      select: createSelectChain([
        [
          {
            id: "sub-ok",
            endpoint: ENDPOINT_1,
            p256dh: VALID_P256DH,
            auth: VALID_AUTH,
          },
          {
            id: "sub-gone",
            endpoint: ENDPOINT_2,
            p256dh: VALID_P256DH,
            auth: VALID_AUTH,
          },
          {
            id: "sub-err",
            endpoint: "https://updates.push.services.mozilla.com/wpush/v2/sub3",
            p256dh: VALID_P256DH,
            auth: VALID_AUTH,
          },
        ],
      ]),
      delete: vi.fn(() => ({ where: whereSpy })),
    } as unknown as Database;

    const summary = await sendPushNotificationToUser(db, USER_1, {
      title: "maewsave",
      body: "Test",
      url: "/bills",
    });

    expect(summary).toEqual({
      configured: true,
      attempted: 3,
      sent: 1,
      removed: 1,
      failed: 1,
    });
    expect(mockSendNotification).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(String),
      expect.objectContaining({
        agent: expect.any(https.Agent),
      }),
    );
    expect(db.delete).toHaveBeenCalledTimes(1);
    expect(whereSpy).toHaveBeenCalledTimes(1);
  });

  it("blocks private/loopback/reserved IPv4 & IPv6 addresses in DNS lookup", () => {
    expect(isPublicUnicastIp("17.57.145.34")).toBe(true);
    expect(isPublicUnicastIp("2606:4700:4700::1111")).toBe(true);

    const blockedIps = [
      "127.0.0.1",
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
    ];
    for (const ip of blockedIps) {
      expect(isPublicUnicastIp(ip), `expected ${ip} to be blocked`).toBe(false);
    }

    // DNS lookup returning private IP fails closed
    mockDnsLookup.mockImplementationOnce(
      (
        _host: string,
        _opts: unknown,
        cb: (err: Error | null, addr: string, family?: number) => void,
      ) => {
        cb(null, "169.254.169.254", 4);
      },
    );
    const cbPrivate = vi.fn();
    ssrfSafeDnsLookup("web.push.apple.com", {}, cbPrivate);
    expect(cbPrivate.mock.calls[0]?.[0]).toBeInstanceOf(Error);

    // DNS lookup returning mixed public + private array (`all: true`) fails closed
    mockDnsLookup.mockImplementationOnce(
      (
        _host: string,
        _opts: unknown,
        cb: (
          err: Error | null,
          addrs: Array<{ address: string; family: number }>,
        ) => void,
      ) => {
        cb(null, [
          { address: "17.57.145.34", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ]);
      },
    );
    const cbArray = vi.fn();
    ssrfSafeDnsLookup("web.push.apple.com", { all: true }, cbArray);
    expect(cbArray.mock.calls[0]?.[0]).toBeInstanceOf(Error);

    // DNS lookup returning public IP succeeds
    mockDnsLookup.mockImplementationOnce(
      (
        _host: string,
        _opts: unknown,
        cb: (err: Error | null, addr: string, family?: number) => void,
      ) => {
        cb(null, "17.57.145.34", 4);
      },
    );
    const cbPublic = vi.fn();
    ssrfSafeDnsLookup("web.push.apple.com", {}, cbPublic);
    expect(cbPublic).toHaveBeenCalledWith(null, "17.57.145.34", 4);
  });

  it("sendTestPushToUser throws 400 NO_PUSH_SUBSCRIPTIONS when user has no subscriptions", async () => {
    const db = {
      select: createSelectChain([[{ total: 0 }]]),
    } as unknown as Database;

    await expect(sendTestPushToUser(db, USER_1)).rejects.toMatchObject({
      code: "NO_PUSH_SUBSCRIPTIONS",
      status: 400,
    });
  });

  it("buildPushStatusFromCount and buildPushSubscriptionCountQuery support db.batch composition", async () => {
    expect(buildPushStatusFromCount(3)).toEqual({
      configured: true,
      vapidPublicKey: TEST_VAPID_PUBLIC_KEY,
      subscriptionCount: 3,
      hasSubscription: true,
    });

    expect(buildPushStatusFromCount(-2)).toEqual({
      configured: true,
      vapidPublicKey: TEST_VAPID_PUBLIC_KEY,
      subscriptionCount: 0,
      hasSubscription: false,
    });

    expect(buildPushStatusFromCount(Number.NaN)).toEqual({
      configured: true,
      vapidPublicKey: TEST_VAPID_PUBLIC_KEY,
      subscriptionCount: 0,
      hasSubscription: false,
    });

    const db = {
      select: createSelectChain([[{ total: 4 }]]),
    } as unknown as Database;

    const rows = await buildPushSubscriptionCountQuery(db, USER_1);
    expect(rows).toEqual([{ total: 4 }]);
  });
});
