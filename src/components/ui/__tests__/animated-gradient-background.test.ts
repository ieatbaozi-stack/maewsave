import { describe, expect, it, vi } from "vitest";
import {
  buildRadialGradient,
  DEFAULT_BRAND_GRADIENT_COLORS,
  DEFAULT_BRAND_GRADIENT_STOPS,
  HERO_CARD_GRADIENT_COLORS,
  HERO_CARD_GRADIENT_STOPS,
  startGradientBreathingLoop,
  stepBreathingWidth,
  validateGradientConfig,
} from "../animated-gradient-background";

const SEMANTIC_CSS_VAR_PATTERN = /^var\(--[a-z0-9-]+\)$/;

describe("src/components/ui/animated-gradient-background", () => {
  describe("default brand and hero gradient tokens", () => {
    it("uses semantic CSS custom properties with matching stops for Sign-In ambient defaults", () => {
      expect(DEFAULT_BRAND_GRADIENT_COLORS.length).toBeGreaterThan(0);
      expect(DEFAULT_BRAND_GRADIENT_COLORS.length).toBe(
        DEFAULT_BRAND_GRADIENT_STOPS.length,
      );

      for (const color of DEFAULT_BRAND_GRADIENT_COLORS) {
        expect(color).toMatch(SEMANTIC_CSS_VAR_PATTERN);
      }

      for (let i = 0; i < DEFAULT_BRAND_GRADIENT_STOPS.length; i += 1) {
        const stop = DEFAULT_BRAND_GRADIENT_STOPS[i];
        expect(stop).toBeDefined();
        if (stop === undefined) {
          continue;
        }
        expect(Number.isFinite(stop)).toBe(true);
        expect(stop).toBeGreaterThanOrEqual(0);
        expect(stop).toBeLessThanOrEqual(100);
        if (i > 0) {
          const prevStop = DEFAULT_BRAND_GRADIENT_STOPS[i - 1];
          expect(prevStop).toBeDefined();
          if (prevStop !== undefined) {
            expect(stop).toBeGreaterThan(prevStop);
          }
        }
      }
    });

    it("uses semantic CSS custom properties with matching stops for Ledger Hero defaults", () => {
      expect(HERO_CARD_GRADIENT_COLORS.length).toBeGreaterThan(0);
      expect(HERO_CARD_GRADIENT_COLORS.length).toBe(
        HERO_CARD_GRADIENT_STOPS.length,
      );

      for (const color of HERO_CARD_GRADIENT_COLORS) {
        expect(color).toMatch(SEMANTIC_CSS_VAR_PATTERN);
      }

      for (let i = 0; i < HERO_CARD_GRADIENT_STOPS.length; i += 1) {
        const stop = HERO_CARD_GRADIENT_STOPS[i];
        expect(stop).toBeDefined();
        if (stop === undefined) {
          continue;
        }
        expect(Number.isFinite(stop)).toBe(true);
        expect(stop).toBeGreaterThanOrEqual(0);
        expect(stop).toBeLessThanOrEqual(100);
        if (i > 0) {
          const prevStop = HERO_CARD_GRADIENT_STOPS[i - 1];
          expect(prevStop).toBeDefined();
          if (prevStop !== undefined) {
            expect(stop).toBeGreaterThan(prevStop);
          }
        }
      }
    });
  });

  describe("validateGradientConfig", () => {
    it("accepts matching non-empty color and stop arrays", () => {
      expect(() =>
        validateGradientConfig(
          DEFAULT_BRAND_GRADIENT_COLORS,
          DEFAULT_BRAND_GRADIENT_STOPS,
        ),
      ).not.toThrow();
      expect(() =>
        validateGradientConfig(
          HERO_CARD_GRADIENT_COLORS,
          HERO_CARD_GRADIENT_STOPS,
        ),
      ).not.toThrow();
    });

    it("throws a descriptive error when gradientColors and gradientStops lengths mismatch", () => {
      expect(() =>
        validateGradientConfig(
          ["var(--ambient-base)", "var(--ambient-edge)"],
          [0, 50, 100],
        ),
      ).toThrowError(
        /gradientColors and gradientStops must have the same length.*Received 2 colors and 3 stops/i,
      );
    });

    it("throws a descriptive error when arrays are empty", () => {
      expect(() => validateGradientConfig([], [])).toThrowError(
        /at least one color and stop/i,
      );
      expect(() =>
        validateGradientConfig([], [0, 100]),
      ).toThrowError(/at least one color and stop/i);
    });

    it("throws a descriptive error when any stop is non-finite", () => {
      expect(() =>
        validateGradientConfig(
          ["var(--ambient-base)", "var(--ambient-edge)"],
          [0, Number.NaN],
        ),
      ).toThrowError(/finite numbers.*index 1/i);

      expect(() =>
        validateGradientConfig(
          ["var(--ambient-base)", "var(--ambient-edge)"],
          [Number.POSITIVE_INFINITY, 100],
        ),
      ).toThrowError(/finite numbers.*index 0/i);
    });
  });

  describe("buildRadialGradient", () => {
    it("formats exact radial-gradient CSS string with semantic CSS variables and topOffset", () => {
      const css = buildRadialGradient(
        135,
        15,
        HERO_CARD_GRADIENT_COLORS,
        HERO_CARD_GRADIENT_STOPS,
      );

      expect(css).toBe(
        "radial-gradient(135% 150% at 50% 20%, var(--hero-ambient-base) 0%, var(--hero-ambient-glow-1) 22%, var(--hero-ambient-glow-2) 44%, var(--hero-ambient-glow-3) 68%, var(--hero-ambient-edge) 100%)",
      );
    });

    it("supports custom colors, custom stops, and zero or negative topOffset", () => {
      const cssZeroOffset = buildRadialGradient(
        125,
        0,
        ["var(--bg-canvas)", "var(--brand-accent)"],
        [30, 100],
      );
      expect(cssZeroOffset).toBe(
        "radial-gradient(125% 125% at 50% 20%, var(--bg-canvas) 30%, var(--brand-accent) 100%)",
      );

      const cssNegativeOffset = buildRadialGradient(
        120,
        -10,
        ["var(--bg-surface)", "var(--brand-accent)"],
        [10, 90],
      );
      expect(cssNegativeOffset).toBe(
        "radial-gradient(120% 110% at 50% 20%, var(--bg-surface) 10%, var(--brand-accent) 90%)",
      );
    });

    it("throws when custom gradientColors and gradientStops mismatch", () => {
      expect(() =>
        buildRadialGradient(125, 0, ["var(--bg-canvas)"], [0, 100]),
      ).toThrowError(/same length/i);
    });
  });

  describe("stepBreathingWidth", () => {
    it("steps width forward and reverses cleanly at upper and lower bounds", () => {
      // Stepping upward from 125 toward upper bound 127
      const step1 = stepBreathingWidth(125, 1, 125, 2, 1.5);
      expect(step1).toEqual({ width: 126.5, direction: 1 });

      // Hits and clamps at upper bound 127, flips direction to -1
      const step2 = stepBreathingWidth(step1.width, step1.direction, 125, 2, 1.5);
      expect(step2).toEqual({ width: 127, direction: -1 });

      // Steps downward toward lower bound 123
      const step3 = stepBreathingWidth(step2.width, step2.direction, 125, 2, 2.5);
      expect(step3).toEqual({ width: 124.5, direction: -1 });

      // Hits and clamps at lower bound 123, flips direction to +1
      const step4 = stepBreathingWidth(step3.width, step3.direction, 125, 2, 2.5);
      expect(step4).toEqual({ width: 123, direction: 1 });
    });

    it("stays static at startingGap when breathingRange or animationSpeed is non-positive", () => {
      expect(stepBreathingWidth(125, 1, 125, 0, 0.02)).toEqual({
        width: 125,
        direction: 1,
      });
      expect(stepBreathingWidth(125, -1, 125, 5, 0)).toEqual({
        width: 125,
        direction: -1,
      });
    });
  });

  describe("startGradientBreathingLoop", () => {
    it("paints static gradient once and never schedules requestAnimationFrame when breathing is false", () => {
      const applyBackground = vi.fn();
      const scheduleFrame = vi.fn(() => 1);
      const cancelFrame = vi.fn();

      const cleanup = startGradientBreathingLoop({
        startingGap: 125,
        topOffset: 0,
        gradientColors: DEFAULT_BRAND_GRADIENT_COLORS,
        gradientStops: DEFAULT_BRAND_GRADIENT_STOPS,
        breathing: false,
        reducedMotion: false,
        animationSpeed: 0.02,
        breathingRange: 5,
        applyBackground,
        scheduleFrame,
        cancelFrame,
      });

      expect(applyBackground).toHaveBeenCalledTimes(1);
      expect(applyBackground).toHaveBeenCalledWith(
        buildRadialGradient(
          125,
          0,
          DEFAULT_BRAND_GRADIENT_COLORS,
          DEFAULT_BRAND_GRADIENT_STOPS,
        ),
      );
      expect(scheduleFrame).not.toHaveBeenCalled();

      cleanup();
      expect(cancelFrame).not.toHaveBeenCalled();
    });

    it("paints static gradient once and never schedules requestAnimationFrame when reducedMotion is true", () => {
      const applyBackground = vi.fn();
      const scheduleFrame = vi.fn(() => 1);
      const cancelFrame = vi.fn();

      const cleanup = startGradientBreathingLoop({
        startingGap: 135,
        topOffset: 15,
        gradientColors: HERO_CARD_GRADIENT_COLORS,
        gradientStops: HERO_CARD_GRADIENT_STOPS,
        breathing: true,
        reducedMotion: true,
        animationSpeed: 0.012,
        breathingRange: 4,
        applyBackground,
        scheduleFrame,
        cancelFrame,
      });

      expect(applyBackground).toHaveBeenCalledTimes(1);
      expect(applyBackground).toHaveBeenCalledWith(
        buildRadialGradient(
          135,
          15,
          HERO_CARD_GRADIENT_COLORS,
          HERO_CARD_GRADIENT_STOPS,
        ),
      );
      expect(scheduleFrame).not.toHaveBeenCalled();

      cleanup();
      expect(cancelFrame).not.toHaveBeenCalled();
    });

    it("animates smoothly across frames when breathing is enabled and cancels cleanly on unmount", () => {
      const applied: string[] = [];
      let nextFrameId = 10;
      const queuedCallbacks = new Map<number, () => void>();

      const scheduleFrame = vi.fn((callback: () => void) => {
        const id = nextFrameId;
        nextFrameId += 1;
        queuedCallbacks.set(id, callback);
        return id;
      });
      const cancelFrame = vi.fn((id: number) => {
        queuedCallbacks.delete(id);
      });

      const cleanup = startGradientBreathingLoop({
        startingGap: 125,
        topOffset: 10,
        gradientColors: ["var(--ambient-base)", "var(--ambient-edge)"],
        gradientStops: [20, 100],
        breathing: true,
        reducedMotion: false,
        animationSpeed: 2,
        breathingRange: 2,
        applyBackground: (value) => applied.push(value),
        scheduleFrame,
        cancelFrame,
      });

      // Initial static paint + first frame scheduled (id 10)
      expect(applied).toEqual([
        "radial-gradient(125% 135% at 50% 20%, var(--ambient-base) 20%, var(--ambient-edge) 100%)",
      ]);
      expect(scheduleFrame).toHaveBeenCalledTimes(1);

      // Tick frame 10 -> reaches upper bound 127 and flips direction to -1
      const frame10 = queuedCallbacks.get(10);
      expect(frame10).toBeDefined();
      frame10?.();
      expect(applied[1]).toBe(
        "radial-gradient(127% 137% at 50% 20%, var(--ambient-base) 20%, var(--ambient-edge) 100%)",
      );
      expect(scheduleFrame).toHaveBeenCalledTimes(2);

      // Tick frame 11 -> steps back down to 125
      const frame11 = queuedCallbacks.get(11);
      expect(frame11).toBeDefined();
      frame11?.();
      expect(applied[2]).toBe(
        "radial-gradient(125% 135% at 50% 20%, var(--ambient-base) 20%, var(--ambient-edge) 100%)",
      );
      expect(scheduleFrame).toHaveBeenCalledTimes(3);

      // Capture pending frame 12 before cleanup, then unmount
      const pendingFrame12 = queuedCallbacks.get(12);
      cleanup();
      expect(cancelFrame).toHaveBeenCalledTimes(1);
      expect(cancelFrame).toHaveBeenCalledWith(12);

      // Even if a late frame fires after cleanup, it must not update or reschedule
      pendingFrame12?.();
      expect(applied).toHaveLength(3);
      expect(scheduleFrame).toHaveBeenCalledTimes(3);
    });
  });
});
