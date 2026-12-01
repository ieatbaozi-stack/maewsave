import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FAT_CAT_FADE_EASE,
  FatCatLoader,
  getFatCatLoaderContainerClass,
  getFatCatLoaderMotion,
} from "../fat-cat-loader";

describe("src/components/ui/fat-cat-loader", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getFatCatLoaderMotion", () => {
    it("returns playful mascot bounce/wiggle, breathing halo, indeterminate progress, and smooth fade-in/out when reducedMotion is false", () => {
      const config = getFatCatLoaderMotion(false);

      expect(config.container.initial).toEqual({ opacity: 0, scale: 0.95 });
      expect(config.container.animate).toEqual({ opacity: 1, scale: 1 });
      expect(config.container.exit).toEqual({ opacity: 0, scale: 0.96 });
      expect(config.container.transition).toEqual({
        duration: 0.24,
        ease: FAT_CAT_FADE_EASE,
      });

      expect(config.mascot.animate.y).toEqual([0, -6, 0, -3, 0]);
      expect(config.mascot.animate.rotate).toEqual([0, -6, 5, -3, 0]);
      expect(config.mascot.animate.scale).toEqual([1, 1.04, 0.98, 1.02, 1]);
      expect(config.mascot.transition).toMatchObject({
        duration: 1.6,
        repeat: Infinity,
        ease: "easeInOut",
      });

      expect(config.halo.transition).toMatchObject({
        duration: 1.6,
        repeat: Infinity,
      });

      expect(config.progress.initial).toEqual({ x: "-100%" });
      expect(config.progress.animate).toEqual({ x: ["-100%", "220%"] });
      expect(config.progress.transition).toMatchObject({
        duration: 1.35,
        repeat: Infinity,
      });
    });

    it("disables continuous animations and transitions cleanly when reducedMotion is true", () => {
      const config = getFatCatLoaderMotion(true);

      expect(config.container.initial).toEqual({ opacity: 1, scale: 1 });
      expect(config.container.animate).toEqual({ opacity: 1, scale: 1 });
      expect(config.container.exit).toEqual({ opacity: 0, scale: 1 });
      expect(config.container.transition).toEqual({ duration: 0 });

      expect(config.mascot.animate).toEqual({ y: 0, rotate: 0, scale: 1 });
      expect(config.mascot.transition).toEqual({ duration: 0 });

      expect(config.halo.animate).toEqual({ opacity: 0.28, scale: 1 });
      expect(config.halo.transition).toEqual({ duration: 0 });

      expect(config.progress.initial).toEqual({ x: "0%" });
      expect(config.progress.animate).toEqual({ x: "0%" });
      expect(config.progress.transition).toEqual({ duration: 0 });
    });
  });

  describe("SSR rendering & accessibility", () => {
    it("renders accessible status semantics, Fat Cat SVG mark, and localized label deterministically", () => {
      const htmlEn = renderToString(
        createElement(FatCatLoader, { label: "Loading..." }),
      );

      expect(htmlEn).toContain('role="status"');
      expect(htmlEn).toContain('aria-live="polite"');
      expect(htmlEn).toContain('aria-busy="true"');
      expect(htmlEn).toContain("Loading...");
      expect(htmlEn).toContain("<svg");
      expect(htmlEn).toContain("bg-surface");
      expect(htmlEn).toContain("bg-brand-accent");
      expect(htmlEn).toContain("min-h-[240px]");

      const htmlTh = renderToString(
        createElement(FatCatLoader, { label: "กำลังโหลด..." }),
      );
      expect(htmlTh).toContain("กำลังโหลด...");

      // Hydration safety: even when window.matchMedia reports reduced motion,
      // renderToString uses getReducedMotionServerSnapshot() === false for 100% deterministic SSR HTML.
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
        createElement(FatCatLoader, { label: "Loading..." }),
      );
      expect(htmlWithReducedMatchMedia).toBe(htmlEn);
    });

    it("supports fullscreen and compact layout variants cleanly", () => {
      const fullscreenHtml = renderToString(
        createElement(FatCatLoader, {
          label: "Loading...",
          fullscreen: true,
        }),
      );
      expect(fullscreenHtml).toContain("min-h-dvh");
      expect(fullscreenHtml).toContain("pt-safe");
      expect(fullscreenHtml).toContain("pb-safe");

      const compactHtml = renderToString(
        createElement(FatCatLoader, {
          label: "Loading...",
          compact: true,
        }),
      );
      expect(compactHtml).toContain("h-16 w-16");
      expect(compactHtml).toContain("bg-surface");
      expect(compactHtml).not.toContain("min-h-dvh");

      const tallHtml = renderToString(
        createElement(FatCatLoader, {
          label: "Loading...",
          size: "tall",
        }),
      );
      expect(tallHtml).toContain("min-h-[55dvh]");
      expect(tallHtml).not.toContain("min-h-[240px]");
    });

    it("omits default min-h class when custom min-h-* className is passed (zero cascade collision)", () => {
      const customClass = getFatCatLoaderContainerClass({
        className: "min-h-[320px] rounded-2xl",
      });
      expect(customClass).toContain("min-h-[320px]");
      expect(customClass).not.toContain("min-h-[240px]");
      expect(customClass).not.toContain("min-h-[55dvh]");

      const tallClass = getFatCatLoaderContainerClass({ size: "tall" });
      expect(tallClass).toContain("min-h-[55dvh]");
      expect(tallClass).not.toContain("min-h-[240px]");

      const fullscreenCustom = getFatCatLoaderContainerClass({
        fullscreen: true,
        className: "relative z-10",
      });
      expect(fullscreenCustom).toContain("min-h-dvh");
      expect(fullscreenCustom).toContain("relative z-10");
    });
  });
});
