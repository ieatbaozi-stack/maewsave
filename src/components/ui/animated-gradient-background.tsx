"use client";

import { motion } from "framer-motion";
import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

export const DEFAULT_BRAND_GRADIENT_COLORS: readonly string[] = [
  "var(--ambient-base)",
  "var(--ambient-glow-1)",
  "var(--ambient-glow-2)",
  "var(--ambient-glow-3)",
  "var(--ambient-glow-4)",
  "var(--ambient-edge)",
] as const;

export const DEFAULT_BRAND_GRADIENT_STOPS: readonly number[] = [
  22, 42, 58, 72, 86, 100,
] as const;

export const HERO_CARD_GRADIENT_COLORS: readonly string[] = [
  "var(--hero-ambient-base)",
  "var(--hero-ambient-glow-1)",
  "var(--hero-ambient-glow-2)",
  "var(--hero-ambient-glow-3)",
  "var(--hero-ambient-edge)",
] as const;

export const HERO_CARD_GRADIENT_STOPS: readonly number[] = [
  0, 22, 44, 68, 100,
] as const;

export type BreathingDirection = 1 | -1;

export interface BreathingStepResult {
  width: number;
  direction: BreathingDirection;
}

export interface GradientBreathingLoopOptions {
  startingGap: number;
  topOffset: number;
  gradientColors: readonly string[];
  gradientStops: readonly number[];
  breathing: boolean;
  reducedMotion: boolean;
  animationSpeed: number;
  breathingRange: number;
  applyBackground: (gradientCss: string) => void;
  scheduleFrame: (callback: () => void) => number;
  cancelFrame: (frameId: number) => void;
}

export interface AnimatedGradientBackgroundProps {
  /** Initial radial ellipse width percentage. */
  startingGap?: number;
  /** Enables subtle continuous breathing motion when reduced motion is off. */
  Breathing?: boolean;
  /** Semantic CSS custom properties or valid CSS color values for each stop. */
  gradientColors?: readonly string[];
  /** Percentage positions corresponding 1:1 with `gradientColors`. */
  gradientStops?: readonly number[];
  /** Width increment per animation frame while breathing. */
  animationSpeed?: number;
  /** Maximum ± percentage oscillation around `startingGap`. */
  breathingRange?: number;
  /** Additional inline styles merged onto the inner gradient layer. */
  containerStyle?: CSSProperties;
  /** Additional class names appended to the outer backdrop wrapper. */
  containerClassName?: string;
  /** Vertical percentage offset added to the radial gradient height. */
  topOffset?: number;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mediaQuery.addEventListener !== "function") {
    return () => {};
  }
  mediaQuery.addEventListener("change", onStoreChange);
  return () => {
    mediaQuery.removeEventListener("change", onStoreChange);
  };
}

export function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export function getReducedMotionServerSnapshot(): boolean {
  return false;
}

/**
 * Hydration-safe reduced motion hook backed solely by `useSyncExternalStore`.
 * Returns `false` during SSR and initial client hydration, then updates synchronously
 * post-hydration and reacts live to OS `prefers-reduced-motion` changes.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
}

const CSS_CUSTOM_PROPERTY_COLOR_PATTERN = /^var\(--[a-z0-9-]+\)$/;
const HEX_COLOR_PATTERN =
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function isAllowedGradientColor(color: string): boolean {
  if (color === "transparent" || color === "currentColor") {
    return true;
  }
  return (
    CSS_CUSTOM_PROPERTY_COLOR_PATTERN.test(color) ||
    HEX_COLOR_PATTERN.test(color)
  );
}

function assertFiniteNumber(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new Error(
      `AnimatedGradientBackground requires a finite number for ${name}. Received ${String(value)}.`,
    );
  }
}

export function validateGradientConfig(
  gradientColors: readonly string[],
  gradientStops: readonly number[],
): void {
  if (gradientColors.length === 0 || gradientStops.length === 0) {
    throw new Error(
      "AnimatedGradientBackground requires at least one color and stop.",
    );
  }

  if (gradientColors.length !== gradientStops.length) {
    throw new Error(
      `gradientColors and gradientStops must have the same length. Received ${gradientColors.length} colors and ${gradientStops.length} stops.`,
    );
  }

  for (let index = 0; index < gradientColors.length; index += 1) {
    const color = gradientColors[index];
    if (typeof color !== "string" || !isAllowedGradientColor(color)) {
      throw new Error(
        `gradientColors must contain only allowlisted CSS color tokens (var(--token), hex, transparent, or currentColor). Invalid value at index ${index}.`,
      );
    }
  }

  for (let index = 0; index < gradientStops.length; index += 1) {
    const stop = gradientStops[index];
    if (!Number.isFinite(stop)) {
      throw new Error(
        `gradientStops must contain only finite numbers. Invalid value at index ${index}.`,
      );
    }
  }
}

function formatGradientStops(
  gradientColors: readonly string[],
  gradientStops: readonly number[],
): string {
  return gradientStops
    .map((stop, index) => `${gradientColors[index]} ${stop}%`)
    .join(", ");
}

function formatRadialGradientCss(
  width: number,
  topOffset: number,
  stopsCss: string,
): string {
  const safeWidth = Math.max(0, width);
  const safeHeight = Math.max(0, width + topOffset);
  return `radial-gradient(${safeWidth}% ${safeHeight}% at 50% 20%, ${stopsCss})`;
}

export function buildRadialGradient(
  width: number,
  topOffset: number,
  gradientColors: readonly string[],
  gradientStops: readonly number[],
): string {
  assertFiniteNumber("width", width);
  assertFiniteNumber("topOffset", topOffset);
  validateGradientConfig(gradientColors, gradientStops);

  const stopsCss = formatGradientStops(gradientColors, gradientStops);
  return formatRadialGradientCss(width, topOffset, stopsCss);
}

export function stepBreathingWidth(
  currentWidth: number,
  direction: BreathingDirection,
  startingGap: number,
  breathingRange: number,
  animationSpeed: number,
): BreathingStepResult {
  assertFiniteNumber("startingGap", startingGap);

  const clampedStartingGap = Math.max(0, startingGap);

  if (
    !Number.isFinite(breathingRange) ||
    !Number.isFinite(animationSpeed) ||
    breathingRange <= 0 ||
    animationSpeed <= 0
  ) {
    return { width: clampedStartingGap, direction };
  }

  const safeCurrentWidth = Number.isFinite(currentWidth)
    ? Math.max(0, currentWidth)
    : clampedStartingGap;
  const upperBound = Math.max(0, clampedStartingGap + breathingRange);
  const lowerBound = Math.max(0, clampedStartingGap - breathingRange);

  let nextDirection: BreathingDirection = direction;
  let nextWidth = safeCurrentWidth + nextDirection * animationSpeed;

  if (nextWidth >= upperBound) {
    nextWidth = upperBound;
    nextDirection = -1;
  } else if (nextWidth <= lowerBound) {
    nextWidth = lowerBound;
    nextDirection = 1;
  }

  return { width: Math.max(0, nextWidth), direction: nextDirection };
}

export function startGradientBreathingLoop(
  options: GradientBreathingLoopOptions,
): () => void {
  const {
    startingGap,
    topOffset,
    gradientColors,
    gradientStops,
    breathing,
    reducedMotion,
    animationSpeed,
    breathingRange,
    applyBackground,
    scheduleFrame,
    cancelFrame,
  } = options;

  assertFiniteNumber("startingGap", startingGap);
  assertFiniteNumber("topOffset", topOffset);
  validateGradientConfig(gradientColors, gradientStops);

  // Pre-format stops once so the rAF loop never re-validates or allocates arrays per frame.
  const stopsCss = formatGradientStops(gradientColors, gradientStops);

  // Paint the static radial gradient once immediately on mount/update.
  applyBackground(formatRadialGradientCss(startingGap, topOffset, stopsCss));

  // Avoid spinning requestAnimationFrame when breathing is disabled or reduced motion is active.
  if (
    !breathing ||
    reducedMotion ||
    !Number.isFinite(breathingRange) ||
    !Number.isFinite(animationSpeed) ||
    breathingRange <= 0 ||
    animationSpeed <= 0
  ) {
    return () => {};
  }

  let width = Math.max(0, startingGap);
  let direction: BreathingDirection = 1;
  let frameId: number | null = null;
  let isDisposed = false;

  const tick = () => {
    if (isDisposed) {
      return;
    }

    const next = stepBreathingWidth(
      width,
      direction,
      startingGap,
      breathingRange,
      animationSpeed,
    );
    width = next.width;
    direction = next.direction;

    applyBackground(formatRadialGradientCss(width, topOffset, stopsCss));
    frameId = scheduleFrame(tick);
  };

  frameId = scheduleFrame(tick);

  return () => {
    isDisposed = true;
    if (frameId !== null) {
      cancelFrame(frameId);
      frameId = null;
    }
  };
}

export function AnimatedGradientBackground({
  startingGap = 125,
  Breathing = false,
  gradientColors = DEFAULT_BRAND_GRADIENT_COLORS,
  gradientStops = DEFAULT_BRAND_GRADIENT_STOPS,
  animationSpeed = 0.015,
  breathingRange = 5,
  containerStyle = {},
  containerClassName = "",
  topOffset = 0,
}: AnimatedGradientBackgroundProps) {
  const initialBackground = useMemo(
    () =>
      buildRadialGradient(
        startingGap,
        topOffset,
        gradientColors,
        gradientStops,
      ),
    [startingGap, topOffset, gradientColors, gradientStops],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const node = containerRef.current;
    if (!node) {
      return;
    }

    return startGradientBreathingLoop({
      startingGap,
      topOffset,
      gradientColors,
      gradientStops,
      breathing: Breathing,
      reducedMotion: prefersReducedMotion,
      animationSpeed,
      breathingRange,
      applyBackground: (gradientCss) => {
        node.style.backgroundImage = gradientCss;
      },
      scheduleFrame: (callback) => window.requestAnimationFrame(callback),
      cancelFrame: (frameId) => window.cancelAnimationFrame(frameId),
    });
  }, [
    startingGap,
    topOffset,
    gradientColors,
    gradientStops,
    Breathing,
    prefersReducedMotion,
    animationSpeed,
    breathingRange,
  ]);

  return (
    <motion.div
      aria-hidden="true"
      initial={
        prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.08 }
      }
      animate={{ opacity: 1, scale: 1 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { duration: 1.2, ease: [0.25, 0.1, 0.25, 1] }
      }
      className={`pointer-events-none absolute inset-0 overflow-hidden ${containerClassName}`.trim()}
    >
      <div
        ref={containerRef}
        style={{ backgroundImage: initialBackground, ...containerStyle }}
        className="h-full w-full"
      />
    </motion.div>
  );
}

export default AnimatedGradientBackground;
