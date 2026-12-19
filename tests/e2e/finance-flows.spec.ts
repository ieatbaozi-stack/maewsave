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

  test("5. Ledger search, unified category filter, and flicker-free Save & Next triage on iPhone 15", async ({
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
    for (const seed of [
      {
        merchant: "Uncat Latte",
        note: "oat milk",
        amountSatang: 6500,
        walletId: fixture.bankWalletId,
      },
      {
        merchant: "Uncat Noodles",
        note: "lunch break",
        amountSatang: 9000,
        walletId: fixture.cardWalletId,
      },
    ]) {
      const res = await page.request.post("/api/transactions", {
        headers: {
          "content-type": "application/json",
          origin: resolvedBaseUrl,
        },
        data: {
          type: "EXPENSE",
          amountSatang: seed.amountSatang,
          walletId: seed.walletId,
          toWalletId: null,
          categoryId: null,
          merchant: seed.merchant,
          note: seed.note,
          transactionDate: todayIso,
          source: "MANUAL",
        },
      });
      expect(res.status()).toBe(201);
    }

    await page.goto("/", { waitUntil: "networkidle" });

    // Search input ergonomics: >=16px font-size, zero horizontal overflow, >=44px clear button
    const searchInput = page.locator("#ledger-search");
    await expect(searchInput).toBeVisible();
    const searchFontSize = await searchInput.evaluate((el) =>
      Number.parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(searchFontSize).toBeGreaterThanOrEqual(16);

    const overflowCheck = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);

    await searchInput.fill("oat milk");
    await expect(page.getByText("Uncat Latte")).toBeVisible();
    await expect(page.getByText("Uncat Noodles")).toBeHidden();
    await expect(page.getByText(/Showing 1 of \d+ transactions/)).toBeVisible();

    const clearSearchButton = page.getByRole("button", { name: "Clear search" });
    await expect(clearSearchButton).toBeVisible();
    const clearRect = await clearSearchButton.boundingBox();
    expect(clearRect?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(clearRect?.height ?? 0).toBeGreaterThanOrEqual(44);
    await clearSearchButton.click();
    await expect(searchInput).toHaveValue("");
    await expect(page.getByText("Uncat Noodles")).toBeVisible();

    // Unified Category filter syncs with Uncategorized pill & banner
    const categorySelect = page.getByRole("combobox", { name: "Category" });
    await categorySelect.selectOption("UNCATEGORIZED");
    await expect(
      page.getByRole("button", { name: /Uncategorized \(\d+\)/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Show all" })).toBeVisible();

    // Open Uncat Latte and triage via Save & Next without closing BottomSheet
    await page.getByRole("button", { name: /Uncat Latte/ }).click();
    const txDialog = page.getByRole("dialog");
    await expect(txDialog).toBeVisible();
    await expect(txDialog.locator("#tx-merchant")).toHaveValue("Uncat Latte");

    const saveAndNextButton = txDialog.getByRole("button", {
      name: /Save & Next \(\d+ left\)/,
    });
    await expect(saveAndNextButton).toBeVisible();
    const beforeLabel = (await saveAndNextButton.textContent()) ?? "";
    const beforeMatch = beforeLabel.match(/\((\d+) left\)/);
    const initialRemaining = Number(beforeMatch?.[1] ?? "0");
    expect(initialRemaining).toBeGreaterThanOrEqual(1);

    const saveAndNextPatchPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/transactions/") &&
        res.request().method() === "PATCH",
    );
    await txDialog
      .locator('#tx-category [role="radio"]', { hasText: "Food" })
      .click();
    await saveAndNextButton.click();

    // BottomSheet stays continuously open and advances to the next uncategorized item
    await expect(txDialog).toBeVisible();
    await expect(txDialog.locator("#tx-merchant")).not.toHaveValue(
      "Uncat Latte",
    );

    const finalPatchPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/transactions/") &&
        res.request().method() === "PATCH",
    );
    if (initialRemaining > 1) {
      await expect(
        txDialog.getByRole("button", {
          name: `Save & Next (${initialRemaining - 1} left)`,
        }),
      ).toBeVisible();
      await txDialog
        .locator('#tx-category [role="radio"]', { hasText: "Food" })
        .click();
      await txDialog.getByRole("button", { name: "Save & Close" }).click();
    } else {
      await txDialog
        .locator('#tx-category [role="radio"]', { hasText: "Food" })
        .click();
      await txDialog.getByRole("button", { name: "Save", exact: true }).click();
    }

    await expect(txDialog).toBeHidden();
    await expect(page.getByText("Transaction updated")).toBeVisible();
    const [firstPatchRes, finalPatchRes] = await Promise.all([
      saveAndNextPatchPromise,
      finalPatchPromise,
    ]);
    expect(firstPatchRes.ok()).toBe(true);
    expect(finalPatchRes.ok()).toBe(true);

    // Reload and confirm DB persistence for Uncat Latte
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#ledger-search").fill("Uncat Latte");
    const latteRow = page.getByRole("button", { name: /Uncat Latte/ });
    await expect(latteRow).toBeVisible();
    await expect(latteRow).toContainText("Food");
    await expect(latteRow).not.toContainText("Needs category");
  });

  test("6. Bills Monthly Recurring Burn Summary Card and elevated 1-tap RecurringRuleSheet on iPhone 15", async ({
    page,
    baseURL,
  }) => {
    const resolvedBaseUrl = baseURL ?? "http://localhost:3098";
    await injectAuthenticatedCookies(
      page.context(),
      resolvedBaseUrl,
      fixture.sessionToken,
    );

    await page.goto("/bills", { waitUntil: "networkidle" });

    const overflowCheck = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);

    await page.getByRole("button", { name: "Add recurring bill" }).click();
    const ruleDialog = page.getByRole("dialog");
    await expect(ruleDialog).toBeVisible();

    const amountInput = ruleDialog.locator("#recurring-amount");
    const titleInput = ruleDialog.locator("#recurring-title");
    const billingDayInput = ruleDialog.locator("#recurring-billing-day");

    for (const inputLocator of [amountInput, titleInput, billingDayInput]) {
      const fontSize = await inputLocator.evaluate((el) =>
        Number.parseFloat(window.getComputedStyle(el).fontSize),
      );
      expect(fontSize).toBeGreaterThanOrEqual(16);
    }

    await amountInput.fill("1200.00");
    await titleInput.fill("Cloud Backup");
    await ruleDialog.getByRole("button", { name: "Auto-charge" }).click();
    await ruleDialog.getByRole("button", { name: "Yearly" }).click();
    await billingDayInput.fill("15");
    await ruleDialog.locator("#recurring-billing-month").selectOption("6");

    const cardWalletRadio = ruleDialog.locator(
      `#recurring-wallet [data-wallet-id="${fixture.cardWalletId}"]`,
    );
    const walletBox = await cardWalletRadio.boundingBox();
    expect(walletBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await cardWalletRadio.click();
    await expect(cardWalletRadio).toHaveAttribute("aria-checked", "true");

    const foodCategoryRadio = ruleDialog.locator(
      '#recurring-category [role="radio"]',
      { hasText: "Food" },
    );
    const categoryBox = await foodCategoryRadio.boundingBox();
    expect(categoryBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await foodCategoryRadio.click();
    await expect(foodCategoryRadio).toHaveAttribute("aria-checked", "true");

    const createRulePromise = page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/recurring") &&
        res.request().method() === "POST",
    );
    await ruleDialog.getByRole("button", { name: "Save" }).click();
    const createRuleRes = await createRulePromise;
    expect(createRuleRes.status()).toBe(201);

    await expect(ruleDialog).toBeHidden();
    await expect(page.getByText("Recurring bill added")).toBeVisible();

    const burnCard = page.locator('section[aria-label="Monthly recurring burn"]');
    await expect(burnCard).toBeVisible();
    await expect(burnCard).toContainText("฿100.00");
    await expect(burnCard).toContainText("1 active");
    await expect(burnCard).toContainText("Includes yearly bills averaged monthly");
    await expect(burnCard).toContainText("฿0.00");

    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.locator('section[aria-label="Monthly recurring burn"]'),
    ).toContainText("฿100.00");
    await expect(page.getByText("Cloud Backup")).toBeVisible();
  });
});
