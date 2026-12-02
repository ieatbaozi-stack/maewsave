import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetSession = vi.fn();
const mockIsSuperAdmin = vi.fn();
const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const mockNotFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
  notFound: () => mockNotFound(),
}));

vi.mock("@/db", () => ({
  getDb: () => ({}),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: mockGetSession,
    },
  }),
}));

vi.mock("@/services/invitations", () => ({
  isSuperAdmin: (...args: unknown[]) => mockIsSuperAdmin(...args),
}));

// Simulates RSC request-scoped React cache(); clearing the store = starting a new request
const requestCacheStore = new Map<unknown, unknown>();
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    cache: <T>(fn: () => T) => () => {
      if (!requestCacheStore.has(fn)) {
        requestCacheStore.set(fn, fn());
      }
      return requestCacheStore.get(fn) as T;
    },
  };
});

import {
  getAuthorizedSession,
  getSuperAdminSession,
  requireAuthorizedSession,
  requireAuthorizedSessionOrRedirect,
  requireSuperAdminPageOrNotFound,
  UnauthorizedError,
} from "@/lib/auth-guard";

const VERIFIED_SESSION = {
  user: {
    id: "u1",
    email: "member@example.com",
    emailVerified: true,
    name: "Member",
    image: null,
  },
};

describe("session and Super Admin authorization guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestCacheStore.clear();
    mockIsSuperAdmin.mockResolvedValue(false);
  });

  it("returns null when Better Auth session is missing or emailVerified is false", async () => {
    mockGetSession.mockResolvedValueOnce(null);
    await expect(getAuthorizedSession(new Headers())).resolves.toBeNull();

    mockGetSession.mockResolvedValueOnce({
      user: {
        id: "u1",
        email: "member@example.com",
        emailVerified: false,
        name: "Member",
        image: null,
      },
    });
    await expect(getAuthorizedSession(new Headers())).resolves.toBeNull();
  });

  it("returns AuthorizedSession for verified authenticated users", async () => {
    mockGetSession.mockResolvedValue({
      user: {
        id: "u1",
        email: "member@example.com",
        emailVerified: true,
        name: "Member",
        image: null,
      },
    });

    await expect(getAuthorizedSession(new Headers())).resolves.toEqual({
      userId: "u1",
      email: "member@example.com",
      name: "Member",
      image: null,
    });
  });

  it("requireAuthorizedSession throws UnauthorizedError and requireAuthorizedSessionOrRedirect redirects fail-closed", async () => {
    mockGetSession.mockResolvedValue(null);
    await expect(requireAuthorizedSession(new Headers())).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    mockGetSession.mockRejectedValue(new Error("DB error"));
    await expect(requireAuthorizedSessionOrRedirect(new Headers())).rejects.toThrow(
      "NEXT_REDIRECT:/sign-in",
    );
    expect(mockRedirect).toHaveBeenCalledWith("/sign-in");
  });

  it("enforces Super Admin DB check on every request and triggers 404 notFound for non-admins", async () => {
    mockGetSession.mockResolvedValue({
      user: {
        id: "u-regular",
        email: "member@example.com",
        emailVerified: true,
        name: "Member",
        image: null,
      },
    });
    mockIsSuperAdmin.mockResolvedValueOnce(false);

    await expect(getSuperAdminSession(new Headers())).resolves.toBeNull();

    mockIsSuperAdmin.mockResolvedValueOnce(false);
    await expect(requireSuperAdminPageOrNotFound(new Headers())).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(mockNotFound).toHaveBeenCalledTimes(1);

    mockIsSuperAdmin.mockResolvedValueOnce(true);
    await expect(requireSuperAdminPageOrNotFound(new Headers())).resolves.toEqual({
      userId: "u-regular",
      email: "member@example.com",
      name: "Member",
      image: null,
    });
  });
  it("deduplicates the default RSC session lookup to ONE getSession call per request", async () => {
    mockGetSession.mockResolvedValue(VERIFIED_SESSION);

    // Layout + page in the same request
    const [layoutSession, pageSession] = await Promise.all([
      requireAuthorizedSessionOrRedirect(),
      getAuthorizedSession(),
    ]);
    await requireAuthorizedSessionOrRedirect();

    expect(layoutSession).toEqual(pageSession);
    expect(mockGetSession).toHaveBeenCalledTimes(1);
    // Read-only RSC path may use the signed cookie cache
    expect(mockGetSession).toHaveBeenCalledWith({ headers: expect.any(Headers) });

    // A new request performs a fresh lookup
    requestCacheStore.clear();
    await getAuthorizedSession();
    expect(mockGetSession).toHaveBeenCalledTimes(2);
  });

  it("does not request-cache lookups with explicit headers or disableCookieCache", async () => {
    mockGetSession.mockResolvedValue(VERIFIED_SESSION);

    await getAuthorizedSession(new Headers());
    await getAuthorizedSession(new Headers());
    await getAuthorizedSession(undefined, { disableCookieCache: true });

    expect(mockGetSession).toHaveBeenCalledTimes(3);
    expect(mockGetSession).toHaveBeenLastCalledWith({
      headers: expect.any(Headers),
      query: { disableCookieCache: true },
    });
  });

  it("requireAuthorizedSession (API/mutation guard) is live by default, bypassing cookie cache", async () => {
    mockGetSession.mockResolvedValue(VERIFIED_SESSION);

    await requireAuthorizedSession(new Headers());
    expect(mockGetSession).toHaveBeenCalledWith({
      headers: expect.any(Headers),
      query: { disableCookieCache: true },
    });

    // Revoked in DB: the live read returns null even if a cached cookie would still be valid
    mockGetSession.mockResolvedValueOnce(null);
    await expect(requireAuthorizedSession(new Headers())).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    await requireAuthorizedSession(new Headers(), { disableCookieCache: false });
    expect(mockGetSession).toHaveBeenLastCalledWith({ headers: expect.any(Headers) });
  });

  it("Super Admin guard never reuses the request-cached session and always runs live checks", async () => {
    mockGetSession.mockResolvedValue(VERIFIED_SESSION);
    mockIsSuperAdmin.mockResolvedValue(true);

    // Prime the request-scoped cache via the regular RSC guard
    await requireAuthorizedSessionOrRedirect();
    expect(mockGetSession).toHaveBeenCalledTimes(1);

    await requireSuperAdminPageOrNotFound();
    await getSuperAdminSession();

    expect(mockGetSession).toHaveBeenCalledTimes(3);
    expect(mockGetSession).toHaveBeenNthCalledWith(2, {
      headers: expect.any(Headers),
      query: { disableCookieCache: true },
    });
    expect(mockGetSession).toHaveBeenNthCalledWith(3, {
      headers: expect.any(Headers),
      query: { disableCookieCache: true },
    });
    expect(mockIsSuperAdmin).toHaveBeenCalledTimes(2);
    expect(mockIsSuperAdmin).toHaveBeenCalledWith(expect.anything(), "u1");

    // Revocation in super_admins takes effect immediately
    mockIsSuperAdmin.mockResolvedValueOnce(false);
    await expect(requireSuperAdminPageOrNotFound()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});