import { expect, test, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import {
  cleanupE2EUser,
  createE2EDb,
  createE2ESession,
  createIsolatedE2EUser,
  createSignedSessionCookie,
  type E2EDatabase,
  type IsolatedE2EUser,
} from "./helpers/e2e-db";

function getTodayIsoBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

async function injectAuthenticatedCookies(
  context: BrowserContext,
  baseURL: string,
  sessionToken: string,
): Promise<void> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET must be set for E2E session signing.");
  }

  const parsed = new URL(baseURL);
  const sessionCookie = createSignedSessionCookie({
    sessionToken,
    secret,
    baseURL,
  });

  await context.addCookies([
    sessionCookie,
    {
      name: "maewsave_locale",
      value: "en",
      domain: parsed.hostname,
      path: "/",
      httpOnly: false,
      sameSite: "Lax",
      secure: parsed.protocol === "https:",
    },
  ]);
}

async function attachVirtualAuthenticator(page: Page): Promise<{
  cdp: CDPSession;
  authenticatorId: string;
}> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    },
  );
  return { cdp, authenticatorId };
}

test.describe.serial("@requires-db Mobile Finance & Passkey Flows", () => {
  let db: E2EDatabase;
  let fixture: IsolatedE2EUser;

  test.beforeAll(async () => {
    db = createE2EDb();
    fixture = await createIsolatedE2EUser(db);
  });

  test.afterAll(async () => {
    if (db && fixture?.userId) {
      await cleanupE2EUser(db, fixture.userId);
    }
  });

  test("1. Passkey registration in /settings, sign out, Passkey sign-in back to /, and Passkey delete", async ({
    page,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL ?? "http://localhost:3098";
    const passkeyFlowToken = await createE2ESession(db, fixture.userId);
    await injectAuthenticatedCookies(
      page.context(),
      resolvedBaseUrl,
      passkeyFlowToken,
    );

    const { cdp, authenticatorId } = await attachVirtualAuthenticator(page);

    try {
      await page.goto("/settings", { waitUntil: "networkidle" });

      const passkeySection = page.locator("#passkey-settings");
      await expect(passkeySection).toBeVisible();
      await expect(
        passkeySection.getByText("No passkeys registered yet"),
      ).toBeVisible();

      await page.locator("#passkey-alias").fill("iPhone 15 Test");
      await passkeySection
        .getByRole("button", { name: "Add Passkey / Face ID" })
        .click();

      await expect(
        passkeySection.getByText("iPhone 15 Test"),
      ).toBeVisible();
      await expect(
        passkeySection.getByText("Passkey added to your account."),
      ).toBeVisible();

      // Sign out and verify redirect to /sign-in
      await page.getByRole("button", { name: "Sign out" }).click();
      await page.waitForURL("**/sign-in");

      // Sign back in via Passkey CTA using the registered virtual authenticator credential
      await page
        .getByRole("button", { name: "Sign in with Passkey / Face ID" })
        .click();
      await page.waitForURL((url) => url.pathname === "/");

      await expect(page.getByText("This month spending")).toBeVisible();

      // Verify Passkey delete with inline confirmation on /settings
      await page.goto("/settings", { waitUntil: "networkidle" });
      await expect(
        passkeySection.getByText("iPhone 15 Test"),
      ).toBeVisible();
      await passkeySection.getByRole("button", { name: "Delete" }).click();
      await passkeySection
        .getByRole("button", { name: "Confirm delete" })
        .click();
      await expect(
        passkeySection.getByText("Passkey removed."),
      ).toBeVisible();
      await expect(
        passkeySection.getByText("No passkeys registered yet"),
      ).toBeVisible();
    } finally {
      await cdp
        .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
        .catch(() => undefined);
      await cdp.send("WebAuthn.disable").catch(() => undefined);
    }
  });

  test("2. Quick Input & Transfer (Card payment) without double-counting monthly expense", async ({
    page,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL ?? "http://localhost:3098";
    await injectAuthenticatedCookies(
      page.context(),
      resolvedBaseUrl,
      fixture.sessionToken,
    );

    await page.goto("/", { waitUntil: "networkidle" });

    // Verify Quick Input bar renders cleanly with >=16px input
    const quickInput = page.locator("#quick-input-text");
    await expect(quickInput).toBeVisible();
    const quickInputFontSize = await quickInput.evaluate((el) =>
      Number.parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(quickInputFontSize).toBeGreaterThanOrEqual(16);

    // Log a ฿120.00 expense on Card A via Quick Add bottom sheet
    await page.getByRole("button", { name: "Add transaction" }).click();
    const txDialog = page.getByRole("dialog");
    await expect(txDialog.locator("#tx-amount")).toBeVisible();

    await txDialog.locator("#tx-amount").fill("120.00");
    await txDialog.locator("#tx-merchant").fill("Lunch");
    await txDialog
      .locator(`#tx-wallet [data-wallet-id="${fixture.cardWalletId}"]`)
      .click();
    await txDialog.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Transaction saved")).toBeVisible();

    const summarySection = page
      .locator("section")
      .filter({ hasText: "This month spending" })
      .first();
    await expect(summarySection).toContainText("฿120.00");

    // Log a ฿120.00 credit card payment transfer (Bank A -> Card A)
    await page.getByRole("button", { name: "Add transaction" }).click();
    await expect(txDialog.locator("#tx-amount")).toBeVisible();

    await txDialog.getByRole("button", { name: "Transfer", exact: true }).click();
    await txDialog.locator("#tx-amount").fill("120.00");
    await txDialog.locator("#tx-merchant").fill("Pay Card A bill");
    await txDialog
      .locator(`#tx-wallet [data-wallet-id="${fixture.bankWalletId}"]`)
      .click();
    await txDialog
      .locator(`#tx-to-wallet [data-wallet-id="${fixture.cardWalletId}"]`)
      .click();
    await txDialog.getByRole("button", { name: "Save" }).click();

    await expect(page.getByText("Transaction saved")).toBeVisible();

    // Monthly spending must remain ฿120.00 (transfer is NOT double-counted as expense)
    await expect(summarySection.locator("p.text-\\[32px\\]")).toHaveText(
      "฿120.00",
    );
    await expect(summarySection).toContainText("Transfers");
    await expect(summarySection).toContainText("฿120.00");
  });

  test("3. Statement reconciliation CSV upload classifies MATCHED, POSSIBLE_MATCH, NEW and confirms", async ({
    page,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL ?? "http://localhost:3098";
    await injectAuthenticatedCookies(
      page.context(),
      resolvedBaseUrl,
      fixture.sessionToken,
    );

    const todayIso = getTodayIsoBangkok();
    const twoDaysAgoIso = shiftIsoDate(todayIso, -2);

    // Seed a -2d expense on Card A so the CSV triggers POSSIBLE_MATCH (±3 days)
    const seedRes = await page.request.post("/api/transactions", {
      headers: {
        "content-type": "application/json",
        origin: resolvedBaseUrl,
      },
      data: {
        type: "EXPENSE",
        amountSatang: 8500,
        walletId: fixture.cardWalletId,
        toWalletId: null,
        categoryId: fixture.expenseCategoryId,
        merchant: "Coffee Shop",
        note: null,
        transactionDate: twoDaysAgoIso,
        source: "MANUAL",
      },
    });
    expect(seedRes.status()).toBe(201);

    await page.goto("/reconcile", { waitUntil: "networkidle" });
    await page.locator("#reconcile-wallet").selectOption(fixture.cardWalletId);

    const csvContent = [
      "Date,Description,Debit,Credit",
      `${todayIso},Lunch,120.00,`,
      `${todayIso},Coffee Shop,85.00,`,
      `${todayIso},Bakery,45.00,`,
    ].join("\n");

    await page.locator("#reconcile-file-input").setInputFiles({
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csvContent, "utf8"),
    });

    await page.getByRole("button", { name: "Analyze & match" }).click();

    await expect(page.getByText("Reconciliation summary")).toBeVisible();
    await expect(page.getByText("Matched (1)")).toBeVisible();
    await expect(page.getByText("Possible matches (1)")).toBeVisible();
    await expect(page.getByText("New transactions (1)")).toBeVisible();

    await page.getByRole("button", { name: "Confirm reconciliation" }).click();
    await expect(page.getByText("Reconciliation complete")).toBeVisible();
  });

  test("4. Rejects malicious SVG-as-PNG and fake PDF uploads with HTTP 400", async ({
    page,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL ?? "http://localhost:3098";
    await injectAuthenticatedCookies(
      page.context(),
      resolvedBaseUrl,
      fixture.sessionToken,
    );

    const maliciousSvgBuffer = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      "utf8",
    );

    const aiSvgRes = await page.request.post("/api/ai/parse", {
      headers: { origin: resolvedBaseUrl },
      multipart: {
        file: {
          name: "evil.png",
          mimeType: "image/png",
          buffer: maliciousSvgBuffer,
        },
      },
    });
    expect(aiSvgRes.status()).toBe(400);

    const reconcileSvgRes = await page.request.post("/api/reconcile/parse", {
      headers: { origin: resolvedBaseUrl },
      multipart: {
        walletId: fixture.cardWalletId,
        files: {
          name: "evil.png",
          mimeType: "image/png",
          buffer: maliciousSvgBuffer,
        },
      },
    });
    expect(reconcileSvgRes.status()).toBe(400);

    const fakePdfRes = await page.request.post("/api/reconcile/parse", {
      headers: { origin: resolvedBaseUrl },
      multipart: {
        walletId: fixture.cardWalletId,
        files: {
          name: "fake.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("NOT_A_PDF_<script>alert(1)</script>", "utf8"),
        },
      },
    });
    expect(fakePdfRes.status()).toBe(400);
  });
});
