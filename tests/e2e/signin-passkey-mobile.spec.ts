import { expect, test } from "@playwright/test";

test.describe("Mobile Sign-In & Passkey Ergonomics (iPhone 15)", () => {
  test("strips #invite= hash immediately, enforces >=16px inputs & >=44px tap targets without overflow", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error);
    });

    await page.goto("/sign-in#invite=TEST-1234", {
      waitUntil: "domcontentloaded",
    });

    await expect(page.locator("#signin-email")).toBeVisible();
    await expect
      .poll(() => new URL(page.url()).hash)
      .toBe("");

    // Expand invite input section so all sign-in inputs are measured
    const inviteToggle = page.locator("button[aria-expanded]");
    await expect(inviteToggle).toBeVisible();
    const expanded = await inviteToggle.getAttribute("aria-expanded");
    if (expanded !== "true") {
      await inviteToggle.click();
    }
    await expect(page.locator("#signin-invite-code")).toBeVisible();

    const layoutMetrics = await page.evaluate(() => {
      const docWidth = document.documentElement.scrollWidth;
      const viewportWidth = window.innerWidth;

      const inputs = Array.from(
        document.querySelectorAll("input, textarea, select"),
      )
        .filter((el) => {
          const style = window.getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden";
        })
        .map((el) => ({
          id: el.id || el.tagName,
          fontSize: Number.parseFloat(window.getComputedStyle(el).fontSize),
        }));

      const buttons = Array.from(document.querySelectorAll("button"))
        .filter((el) => {
          const style = window.getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden";
        })
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            text: (el.textContent ?? "").trim(),
            height: rect.height,
          };
        });

      return { docWidth, viewportWidth, inputs, buttons };
    });

    expect(layoutMetrics.docWidth).toBeLessThanOrEqual(
      layoutMetrics.viewportWidth,
    );
    expect(layoutMetrics.inputs.length).toBeGreaterThanOrEqual(2);
    for (const input of layoutMetrics.inputs) {
      expect(
        input.fontSize,
        `Input ${input.id} font-size must be >= 16px`,
      ).toBeGreaterThanOrEqual(16);
    }

    expect(layoutMetrics.buttons.length).toBeGreaterThanOrEqual(3);
    for (const button of layoutMetrics.buttons) {
      expect(
        button.height,
        `Button "${button.text}" tap target height must be >= 44px`,
      ).toBeGreaterThanOrEqual(44);
    }

    expect(pageErrors).toHaveLength(0);
  });

  test("maintains zero horizontal overflow and bounded controls at 390x844 across theme toggles", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error);
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sign-in", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#signin-email")).toBeVisible();

    const inviteToggle = page.locator("button[aria-expanded]");
    if ((await inviteToggle.getAttribute("aria-expanded")) !== "true") {
      await inviteToggle.click();
    }
    await expect(page.locator("#signin-invite-code")).toBeVisible();

    for (const themeButton of [
      page.getByRole("button", { name: /สว่าง|Light/i }),
      page.getByRole("button", { name: /มืด|Dark/i }),
      page.getByRole("button", { name: /ตามระบบ|System/i }),
    ]) {
      await themeButton.click();
      const metrics = await page.evaluate(() => {
        const viewportWidth = window.innerWidth;
        const docScrollWidth = document.documentElement.scrollWidth;
        const bodyScrollWidth = document.body.scrollWidth;

        const outOfBoundsControls = Array.from(
          document.querySelectorAll("button, input, textarea, select"),
        )
          .filter((el) => {
            const style = window.getComputedStyle(el);
            return style.display !== "none" && style.visibility !== "hidden";
          })
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return {
              tag: el.tagName,
              text: (el.textContent ?? "").trim() || el.id,
              left: rect.left,
              right: rect.right,
              height: rect.height,
            };
          })
          .filter(
            (item) =>
              item.left < -0.5 ||
              item.right > viewportWidth + 0.5 ||
              item.height < 44,
          );

        return {
          viewportWidth,
          docScrollWidth,
          bodyScrollWidth,
          outOfBoundsControls,
        };
      });

      expect(metrics.viewportWidth).toBe(390);
      expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);
      expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(
        metrics.viewportWidth,
      );
      expect(metrics.outOfBoundsControls).toEqual([]);
    }

    expect(pageErrors).toHaveLength(0);
  });

  test("triggers Passkey sign-in CTA cleanly with Chromium CDP Virtual Authenticator", async ({
    page,
  }) => {
    const pageErrors: Error[] = [];
    page.on("pageerror", (error) => {
      pageErrors.push(error);
    });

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

    try {
      await page.goto("/sign-in", { waitUntil: "networkidle" });

      const passkeyButton = page.getByRole("button", {
        name: /Passkey \/ Face ID/i,
      });
      await expect(passkeyButton).toBeVisible();

      const authOptionsPromise = page.waitForResponse((res) =>
        res.url().includes("/api/auth/passkey/generate-authenticate-options"),
      );
      await passkeyButton.click();
      const authOptionsRes = await authOptionsPromise;
      expect(authOptionsRes.url()).toContain(
        "/api/auth/passkey/generate-authenticate-options",
      );

      // Whether DB is absent (500 -> localized error alert) or present (no credential -> cancellation/error alert),
      // the UI must stay responsive without uncaught errors.
      await expect(page.locator('section [role="alert"]')).toBeVisible();
      expect(pageErrors).toHaveLength(0);
    } finally {
      await cdp
        .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
        .catch(() => undefined);
      await cdp.send("WebAuthn.disable").catch(() => undefined);
    }
  });
});
