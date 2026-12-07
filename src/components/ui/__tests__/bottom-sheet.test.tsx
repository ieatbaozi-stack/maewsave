import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  applyIosScrollLock,
  BottomSheet,
  computeBottomSheetViewportBounds,
  computeScrollContainerDelta,
  computeVerticalDragOffset,
  getClientHydratedSnapshot,
  getServerHydratedSnapshot,
  restoreIosScrollLock,
  type ScrollLockTarget,
} from "../bottom-sheet";

function createMockScrollLockTarget(options?: {
  scrollY?: number;
  htmlOverflow?: string;
  htmlOverscroll?: string;
  bodyPosition?: string;
  bodyTop?: string;
  bodyLeft?: string;
  bodyRight?: string;
  bodyWidth?: string;
  bodyOverflow?: string;
}): ScrollLockTarget & { scrollToSpy: ReturnType<typeof vi.fn> } {
  const scrollToSpy = vi.fn();
  return {
    documentElement: {
      style: {
        overflow: options?.htmlOverflow ?? "",
        overscrollBehavior: options?.htmlOverscroll ?? "",
      },
    },
    body: {
      style: {
        position: options?.bodyPosition ?? "",
        top: options?.bodyTop ?? "",
        left: options?.bodyLeft ?? "",
        right: options?.bodyRight ?? "",
        width: options?.bodyWidth ?? "",
        overflow: options?.bodyOverflow ?? "",
      },
    },
    scrollY: options?.scrollY ?? 0,
    scrollTo: scrollToSpy,
    scrollToSpy,
  };
}

describe("src/components/ui/bottom-sheet", () => {
  it("uses hydration-safe snapshots (false on server, true on client)", () => {
    expect(getServerHydratedSnapshot()).toBe(false);
    expect(getClientHydratedSnapshot()).toBe(true);
  });

  it("returns empty SSR markup even when initially open (e.g. /?compose=1) so body portal never causes hydration mismatch", () => {
    const html = renderToString(
      <NextIntlClientProvider
        locale="en"
        timeZone="Asia/Bangkok"
        messages={{ common: { close: "Close" } }}
      >
        <BottomSheet open={true} onClose={() => {}} title="New transaction">
          <p>Sheet body</p>
        </BottomSheet>
      </NextIntlClientProvider>,
    );

    expect(html).toBe("");
  });

  describe("computeBottomSheetViewportBounds", () => {
    it("returns null when visualViewport is unavailable or invalid", () => {
      expect(computeBottomSheetViewportBounds(null)).toBeNull();
      expect(computeBottomSheetViewportBounds(undefined)).toBeNull();
      expect(computeBottomSheetViewportBounds({ height: 0 })).toBeNull();
      expect(computeBottomSheetViewportBounds({ height: -120 })).toBeNull();
      expect(computeBottomSheetViewportBounds({ height: Number.NaN })).toBeNull();
      expect(
        computeBottomSheetViewportBounds({ height: Number.POSITIVE_INFINITY }),
      ).toBeNull();
    });

    it("computes rounded heightPx and defaults missing or negative offsetTop to 0", () => {
      expect(computeBottomSheetViewportBounds({ height: 520.4 })).toEqual({
        heightPx: 520,
        offsetTopPx: 0,
      });

      expect(
        computeBottomSheetViewportBounds({ height: 412.6, offsetTop: -8 }),
      ).toEqual({
        heightPx: 413,
        offsetTopPx: 0,
      });
    });

    it("preserves positive offsetTopPx when iOS Safari pans the visual viewport", () => {
      expect(
        computeBottomSheetViewportBounds({ height: 438.2, offsetTop: 44.7 }),
      ).toEqual({
        heightPx: 438,
        offsetTopPx: 45,
      });
    });
  });

  describe("applyIosScrollLock & restoreIosScrollLock", () => {
    it("locks html and body at -scrollY and restores exact inline styles + scrollTo synchronously", () => {
      const target = createMockScrollLockTarget({
        scrollY: 342,
        htmlOverflow: "auto",
        htmlOverscroll: "contain",
        bodyPosition: "relative",
        bodyTop: "10px",
        bodyLeft: "1px",
        bodyRight: "2px",
        bodyWidth: "99%",
        bodyOverflow: "visible",
      });

      const snapshot = applyIosScrollLock(target);

      expect(target.documentElement.style).toEqual({
        overflow: "hidden",
        overscrollBehavior: "none",
      });
      expect(target.body.style).toEqual({
        position: "fixed",
        top: "-342px",
        left: "0",
        right: "0",
        width: "100%",
        overflow: "hidden",
      });
      expect(target.scrollToSpy).not.toHaveBeenCalled();

      restoreIosScrollLock(target, snapshot);

      expect(target.documentElement.style).toEqual({
        overflow: "auto",
        overscrollBehavior: "contain",
      });
      expect(target.body.style).toEqual({
        position: "relative",
        top: "10px",
        left: "1px",
        right: "2px",
        width: "99%",
        overflow: "visible",
      });
      expect(target.scrollToSpy).toHaveBeenCalledTimes(1);
      expect(target.scrollToSpy).toHaveBeenCalledWith(0, 342);
    });

    it("uses 0px top offset when scrollY is zero or negative", () => {
      const target = createMockScrollLockTarget({ scrollY: 0 });
      const snapshot = applyIosScrollLock(target);

      expect(target.body.style.top).toBe("0px");
      restoreIosScrollLock(target, snapshot);
      expect(target.scrollToSpy).toHaveBeenCalledWith(0, 0);
    });
  });

  describe("computeScrollContainerDelta", () => {
    const container = { top: 100, bottom: 400 };

    it("returns 0 when focused control is already comfortably inside container", () => {
      expect(
        computeScrollContainerDelta(container, { top: 150, bottom: 200 }),
      ).toBe(0);
    });

    it("returns positive delta when focused control overflows bottom padding", () => {
      expect(
        computeScrollContainerDelta(container, { top: 360, bottom: 408 }),
      ).toBe(20);
    });

    it("returns negative delta when focused control is clipped above container top", () => {
      expect(
        computeScrollContainerDelta(container, { top: 96, bottom: 144 }),
      ).toBe(-16);
    });
  });

  describe("computeVerticalDragOffset", () => {
    it("returns downward vertical drag offset capped at maxDragPx when vertical movement dominates", () => {
      expect(computeVerticalDragOffset(0, 60)).toBe(60);
      expect(computeVerticalDragOffset(24, 90)).toBe(90);
      expect(computeVerticalDragOffset(-40, 40)).toBe(40);
      expect(computeVerticalDragOffset(10, 400)).toBe(240);
      expect(computeVerticalDragOffset(5, 180, 120)).toBe(120);
    });

    it("returns 0 when horizontal movement exceeds vertical movement or drag is upward/zero", () => {
      expect(computeVerticalDragOffset(45, 20)).toBe(0);
      expect(computeVerticalDragOffset(-45, 20)).toBe(0);
      expect(computeVerticalDragOffset(0, 0)).toBe(0);
      expect(computeVerticalDragOffset(0, -35)).toBe(0);
      expect(computeVerticalDragOffset(-10, -25)).toBe(0);
    });

    it("returns 0 for non-finite inputs or non-positive maxDragPx", () => {
      expect(computeVerticalDragOffset(Number.NaN, 50)).toBe(0);
      expect(computeVerticalDragOffset(0, Number.POSITIVE_INFINITY)).toBe(0);
      expect(computeVerticalDragOffset(0, 50, 0)).toBe(0);
      expect(computeVerticalDragOffset(0, 50, -10)).toBe(0);
    });
  });

  describe("horizontal scroll lock & vertical reset invariants", () => {
    it("locks sheet frame and scroll body against horizontal overflow and resets scroll position on open", () => {
      const source = readFileSync(
        resolve(__dirname, "../bottom-sheet.tsx"),
        "utf8",
      );

      expect(source).toContain("overflow-hidden");
      expect(source).toContain("min-w-0");
      expect(source).toContain(
        "min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain overscroll-x-none touch-pan-y",
      );
      expect(source).toContain("scrollBodyRef.current.scrollTop = 0;");
      expect(source).toContain("scrollBodyRef.current.scrollLeft = 0;");
      expect(source).toContain("event.currentTarget.scrollLeft = 0;");
    });
  });
});
