import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sanitizeDayDigitsInput } from "../settings/wallets-manager";

const ROOT = resolve(__dirname, "../../..");

function readWorkspaceFile(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), "utf8");
}

describe("P1_8 numeric input & iOS PWA viewport stability invariants", () => {
  describe("sanitizeDayDigitsInput", () => {
    it("strips non-digit characters and caps length to 2 digits", () => {
      expect(sanitizeDayDigitsInput("")).toBe("");
      expect(sanitizeDayDigitsInput("5")).toBe("5");
      expect(sanitizeDayDigitsInput("25")).toBe("25");
      expect(sanitizeDayDigitsInput("abc19xyz")).toBe("19");
      expect(sanitizeDayDigitsInput("1234")).toBe("12");
      expect(sanitizeDayDigitsInput("31-01")).toBe("31");
    });
  });

  describe("Root CSS and AppShell viewport rules", () => {
    it("uses overflow-x: clip, overscroll-behavior-y: none, and 100svh/min-h-svh", () => {
      const globalsCss = readWorkspaceFile("src/app/globals.css");
      expect(globalsCss).toContain("overflow-x: clip;");
      expect(globalsCss).toContain("overscroll-behavior-y: none;");
      expect(globalsCss).toContain("min-height: 100svh;");
      expect(globalsCss).not.toContain("min-height: 100dvh;");
      expect(globalsCss).not.toContain("overflow-x: hidden;");

      const appShell = readWorkspaceFile("src/components/layout/app-shell.tsx");
      expect(appShell).toContain("min-h-svh");
      expect(appShell).not.toContain("min-h-dvh");
    });
  });

  describe("BottomSheet iOS scroll-lock and viewport bounds invariants", () => {
    it("eliminates max-h-[90dvh], passes preventScroll: true, uses overscroll-contain, and never calls scrollIntoView", () => {
      const bottomSheet = readWorkspaceFile("src/components/ui/bottom-sheet.tsx");
      const codeWithoutComments = bottomSheet
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeWithoutComments).not.toContain("90dvh");
      expect(codeWithoutComments).toContain(
        "max-h-[min(90svh,calc(100%-env(safe-area-inset-top,0px)-0.75rem))]",
      );
      expect(codeWithoutComments).toContain("focus({ preventScroll: true })");
      expect(codeWithoutComments).toContain("overscroll-contain");
      expect(codeWithoutComments).toContain("absolute inset-0 bg-canvas/85");
      expect(codeWithoutComments).not.toContain("scrollIntoView");
    });
  });

  describe("Numeric input attributes across WalletsManager, TransactionSheet, and SignInCardActions", () => {
    it("eliminates type=\"number\" in WalletsManager and enforces text+inputMode+16px+tabular-nums", () => {
      const walletsManager = readWorkspaceFile(
        "src/components/settings/wallets-manager.tsx",
      );
      expect(walletsManager).not.toContain('type="number"');

      expect(walletsManager).toMatch(
        /id="wallet-statement-day"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\*"[\s\S]*?maxLength=\{2\}[\s\S]*?text-base tabular-nums/,
      );
      expect(walletsManager).toMatch(
        /id="wallet-due-day"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\*"[\s\S]*?maxLength=\{2\}[\s\S]*?text-base tabular-nums/,
      );
      expect(walletsManager).toMatch(
        /id="wallet-initial-balance"[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-base tabular-nums/,
      );
    });

    it("keeps TransactionSheet #tx-amount on type=\"text\" inputMode=\"decimal\" >=16px tabular-nums", () => {
      const txSheet = readWorkspaceFile(
        "src/components/ledger/transaction-sheet.tsx",
      );
      expect(txSheet).not.toContain('type="number"');
      expect(txSheet).toMatch(
        /id="tx-amount"[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-\[24px\][\s\S]*?tabular-nums/,
      );
    });

    it("keeps SignInCardActions #signin-otp on type=\"text\" inputMode=\"numeric\" >=16px tabular-nums", () => {
      const signInActions = readWorkspaceFile(
        "src/components/auth/sign-in-card-actions.tsx",
      );
      expect(signInActions).not.toContain('type="number"');
      expect(signInActions).toMatch(
        /id="signin-otp"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\{6\}"[\s\S]*?maxLength=\{6\}[\s\S]*?text-base[\s\S]*?tabular-nums/,
      );
    });

    it("keeps RecurringRuleSheet amount & billing-day inputs on P1_8 rules", () => {
      const recurringSheet = readWorkspaceFile(
        "src/components/bills/recurring-rule-sheet.tsx",
      );
      expect(recurringSheet).not.toContain('type="number"');
      expect(recurringSheet).toMatch(
        /id="recurring-amount"[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-\[24px\][\s\S]*?tabular-nums/,
      );
      expect(recurringSheet).toMatch(
        /id="recurring-billing-day"[\s\S]*?type="text"[\s\S]*?inputMode="numeric"[\s\S]*?pattern="\[0-9\]\*"[\s\S]*?maxLength=\{2\}[\s\S]*?text-base tabular-nums/,
      );
    });

    it("keeps ReconcileView amount inputs on P1_8 rules and QuickInputBar free of type=\"number\"", () => {
      const reconcileView = readWorkspaceFile(
        "src/components/reconcile/reconcile-view.tsx",
      );
      expect(reconcileView).not.toContain('type="number"');
      expect(reconcileView).toMatch(
        /id=\{`reconcile-amount-\$\{draft\.candidateId\}`\}[\s\S]*?type="text"[\s\S]*?inputMode="decimal"[\s\S]*?text-base tabular-nums/,
      );

      const quickInputBar = readWorkspaceFile(
        "src/components/ledger/quick-input-bar.tsx",
      );
      expect(quickInputBar).not.toContain('type="number"');
      expect(quickInputBar).toContain("text-base");
    });
  });
});
