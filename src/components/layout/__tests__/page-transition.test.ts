import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPageTransitionMotion,
  isDifferentRouteNavigation,
  normalizeRoutePath,
  PAGE_TRANSITION_EASE,
  PageTransition,
} from "../page-transition";

describe("src/components/layout/page-transition", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getPageTransitionMotion", () => {
    it("returns smooth 240ms fade and vertical settle when reducedMotion is false", () => {
      const config = getPageTransitionMotion(false);

      expect(config.initial).toEqual({ opacity: 0, y: 8 });
      expect(config.animate).toEqual({ opacity: 1, y: 0 });
      expect(config.transition).toEqual({
        duration: 0.24,
        ease: PAGE_TRANSITION_EASE,
      });
    });

    it("returns zero-duration static transition when reducedMotion is true", () => {
      const config = getPageTransitionMotion(true);

      expect(config.initial).toEqual({ opacity: 1, y: 0 });
      expect(config.animate).toEqual({ opacity: 1, y: 0 });
      expect(config.transition).toEqual({ duration: 0 });
    });
  });

  describe("route path normalization helpers", () => {
    it("strips query params, hash fragments, and trailing slashes while preserving root", () => {
      expect(normalizeRoutePath("/")).toBe("/");
      expect(normalizeRoutePath("/?compose=1")).toBe("/");
      expect(normalizeRoutePath("/bills")).toBe("/bills");
      expect(normalizeRoutePath("/bills/")).toBe("/bills");
      expect(normalizeRoutePath("/settings#appearance")).toBe("/settings");
      expect(normalizeRoutePath("/admin/invites/?tab=active#top")).toBe(
        "/admin/invites",
      );
      expect(normalizeRoutePath("")).toBe("/");
    });

    it("distinguishes same-route clicks from cross-route navigations", () => {
      expect(isDifferentRouteNavigation("/", "/")).toBe(false);
      expect(isDifferentRouteNavigation("/", "/?compose=1")).toBe(false);
      expect(isDifferentRouteNavigation("/bills", "/bills/")).toBe(false);
      expect(isDifferentRouteNavigation("/", "/bills")).toBe(true);
      expect(isDifferentRouteNavigation("/bills", "/?compose=1")).toBe(true);
      expect(isDifferentRouteNavigation("/settings", "/admin/invites")).toBe(
        true,
      );
    });
  });

  describe("SSR rendering determinism", () => {
    it("renders children deterministically on the server regardless of matchMedia state", () => {
      const htmlDefault = renderToString(
        createElement(
          PageTransition,
          { className: "space-y-4" },
          createElement("section", null, "Ledger Content"),
        ),
      );

      expect(htmlDefault).toContain("Ledger Content");
      expect(htmlDefault).toContain("space-y-4");

      vi.stubGlobal("window", {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        matchMedia: vi.fn(() => ({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });

      const htmlWithReducedMatchMedia = renderToString(
        createElement(
          PageTransition,
          { className: "space-y-4" },
          createElement("section", null, "Ledger Content"),
        ),
      );

      expect(htmlWithReducedMatchMedia).toBe(htmlDefault);
    });
  });
});
