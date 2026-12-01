import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { isSuperAdmin } from "@/services/invitations";

export interface AuthorizedSession {
  userId: string;
  email: string;
  name: string;
  image: string | null;
}

export interface SessionLookupOptions {
  /** Force a live PostgreSQL session read, ignoring the signed session cookie cache. */
  disableCookieCache?: boolean;
}

export class UnauthorizedError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

async function lookupAuthorizedSession(
  requestHeaders: Headers,
  disableCookieCache: boolean,
): Promise<AuthorizedSession | null> {
  const sessionResult = await getAuth().api.getSession(
    disableCookieCache
      ? { headers: requestHeaders, query: { disableCookieCache: true } }
      : { headers: requestHeaders },
  );

  if (!sessionResult?.user) {
    return null;
  }

  if (sessionResult.user.emailVerified !== true) {
    return null;
  }

  return {
    userId: sessionResult.user.id,
    email: sessionResult.user.email,
    name: sessionResult.user.name,
    image: sessionResult.user.image ?? null,
  };
}

// React cache() is request-scoped in RSC: layout + page share one session lookup per request
const getRequestScopedSession = cache(
  async (): Promise<AuthorizedSession | null> =>
    lookupAuthorizedSession(await headers(), false),
);

export async function getAuthorizedSession(
  requestHeaders?: Headers,
  options: SessionLookupOptions = {},
): Promise<AuthorizedSession | null> {
  const disableCookieCache = options.disableCookieCache === true;
  if (!requestHeaders && !disableCookieCache) {
    return getRequestScopedSession();
  }
  const hdrs = requestHeaders ?? (await headers());
  return lookupAuthorizedSession(hdrs, disableCookieCache);
}

// Live by default: API routes (incl. all mutations) must never trust a revoked-but-cached session
export async function requireAuthorizedSession(
  requestHeaders?: Headers,
  options: SessionLookupOptions = {},
): Promise<AuthorizedSession> {
  const authorized = await getAuthorizedSession(requestHeaders, {
    disableCookieCache: options.disableCookieCache ?? true,
  });
  if (!authorized) {
    throw new UnauthorizedError();
  }
  return authorized;
}

export async function requireAuthorizedSessionOrRedirect(
  requestHeaders?: Headers,
): Promise<AuthorizedSession> {
  let authorized: AuthorizedSession | null = null;
  try {
    authorized = await getAuthorizedSession(requestHeaders);
  } catch {
    authorized = null;
  }

  if (!authorized) {
    redirect("/sign-in");
  }

  return authorized;
}

// Always bypasses the cookie cache and request cache, then queries super_admins live in PostgreSQL
export async function getSuperAdminSession(
  requestHeaders?: Headers,
): Promise<AuthorizedSession | null> {
  try {
    const authorized = await getAuthorizedSession(requestHeaders, {
      disableCookieCache: true,
    });
    if (!authorized) {
      return null;
    }

    const adminAllowed = await isSuperAdmin(getDb(), authorized.userId);
    return adminAllowed ? authorized : null;
  } catch {
    return null;
  }
}

export async function requireSuperAdminPageOrNotFound(
  requestHeaders?: Headers,
): Promise<AuthorizedSession> {
  const adminSession = await getSuperAdminSession(requestHeaders);
  if (!adminSession) {
    notFound();
  }
  return adminSession;
}
