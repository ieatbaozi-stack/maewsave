import { expect, test } from "@playwright/test";

test.describe("Security Guards & Headers", () => {
  test("redirects unauthenticated protected pages to /sign-in", async ({
    request,
    baseURL,
  }) => {
    const protectedPaths = ["/", "/bills", "/reconcile", "/settings"];

    for (const path of protectedPaths) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(
        [302, 303, 307, 308],
        `GET ${path} should redirect when unauthenticated`,
      ).toContain(response.status());

      const location = response.headers()["location"];
      expect(location, `GET ${path} should return Location header`).toBeTruthy();
      const resolved = new URL(location as string, baseURL ?? "http://localhost:3098");
      expect(resolved.pathname).toBe("/sign-in");
    }
  });

  test("conceals admin routes and APIs with HTTP 404", async ({ request }) => {
    const adminPageRes = await request.get("/admin/invites", {
      maxRedirects: 0,
    });
    expect(adminPageRes.status()).toBe(404);

    const adminApiRes = await request.get("/api/admin/invites", {
      maxRedirects: 0,
    });
    expect(adminApiRes.status()).toBe(404);
  });

  test("rejects unauthenticated protected API endpoints and cron routes with HTTP 401", async ({
    request,
    baseURL,
  }) => {
    const origin = baseURL ?? "http://localhost:3098";

    const getPaths = [
      "/api/session",
      "/api/wallets",
      "/api/categories",
      "/api/transactions",
      "/api/recurring",
      "/api/cron/recurring",
      "/api/cron/cleanup-auth",
    ];

    for (const path of getPaths) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `GET ${path} must return 401`).toBe(401);
    }

    const forgedCronRes = await request.get("/api/cron/recurring", {
      headers: { authorization: "Bearer invalid-e2e-probe-token" },
      maxRedirects: 0,
    });
    expect(forgedCronRes.status()).toBe(401);

    const postPaths = [
      "/api/ai/parse",
      "/api/reconcile/parse",
      "/api/reconcile/confirm",
      "/api/push/subscribe",
      "/api/push/test",
    ];

    for (const path of postPaths) {
      const res = await request.post(path, {
        headers: {
          "content-type": "application/json",
          origin,
        },
        data: {},
        maxRedirects: 0,
      });
      expect(res.status(), `POST ${path} must return 401`).toBe(401);
    }
  });

  test("rejects unauthenticated passkey management and registration endpoints", async ({
    request,
    baseURL,
  }) => {
    const origin = baseURL ?? "http://localhost:3098";
    const hasDatabase = Boolean(
      process.env.DATABASE_URL || process.env.PLAYWRIGHT_BASE_URL,
    );

    const probes: Array<{ method: "GET" | "POST"; path: string }> = [
      { method: "GET", path: "/api/auth/passkey/list-user-passkeys" },
      { method: "GET", path: "/api/auth/passkey/generate-register-options" },
      { method: "POST", path: "/api/auth/passkey/generate-register-options" },
    ];

    for (const probe of probes) {
      const res =
        probe.method === "GET"
          ? await request.get(probe.path, { maxRedirects: 0 })
          : await request.post(probe.path, {
              headers: {
                "content-type": "application/json",
                origin,
              },
              data: {},
              maxRedirects: 0,
            });

      expect(
        res.status(),
        `${probe.method} ${probe.path} must never return 200`,
      ).not.toBe(200);
      expect(
        res.status(),
        `${probe.method} ${probe.path} must fail closed (>= 400)`,
      ).toBeGreaterThanOrEqual(400);

      if (hasDatabase) {
        expect(
          [401, 403, 404, 405],
          `${probe.method} ${probe.path} must reject with 401/403/404/405 when DB is configured`,
        ).toContain(res.status());
      }
    }
  });

  test("enforces hardened HTTP security headers and omits X-Powered-By", async ({
    request,
    baseURL,
  }) => {
    const res = await request.get("/sign-in", { maxRedirects: 0 });
    expect(res.status()).toBe(200);

    const headers = res.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("worker-src 'self'");

    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

    const permissionsPolicy = headers["permissions-policy"] ?? "";
    expect(permissionsPolicy).toContain("publickey-credentials-create=(self)");
    expect(permissionsPolicy).toContain("publickey-credentials-get=(self)");
    expect(permissionsPolicy).toContain("camera=()");
    expect(permissionsPolicy).toContain("microphone=()");

    expect(headers["x-powered-by"]).toBeUndefined();

    if (baseURL?.startsWith("https://")) {
      expect(headers["strict-transport-security"]).toContain("max-age=63072000");
    }
  });
});
