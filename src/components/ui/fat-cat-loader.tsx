"use client";

import { motion, type Transition } from "framer-motion";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import { usePrefersReducedMotion } from "@/components/ui/animated-gradient-background";

export const FAT_CAT_FADE_EASE = [0.22, 1, 0.36, 1] as const;
export const FAT_CAT_PROGRESS_EASE = [0.4, 0, 0.2, 1] as const;

export interface FatCatLoaderMotionConfig {
  container: {
    initial: { opacity: number; scale: number };
    animate: { opacity: number; scale: number };
    exit: { opacity: number; scale: number };
    transition: Transition;
  };
  mascot: {
    animate: {
      y: number | number[];
      rotate: number | number[];
      scale: number | number[];
    };
    transition: Transition;
  };
  halo: {
    animate: {
      opacity: number | number[];
      scale: number | number[];
    };
    transition: Transition;
  };
  progress: {
    initial: { x: string };
    animate: { x: string | string[] };
    transition: Transition;
  };
}

export function getFatCatLoaderMotion(
  reducedMotion: boolean,
): FatCatLoaderMotionConfig {
  if (reducedMotion) {
    return {
      container: {
        initial: { opacity: 1, scale: 1 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 1 },
        transition: { duration: 0 },
      },
      mascot: {
        animate: { y: 0, rotate: 0, scale: 1 },
        transition: { duration: 0 },
      },
      halo: {
        animate: { opacity: 0.28, scale: 1 },
        transition: { duration: 0 },
      },
      progress: {
        initial: { x: "0%" },
        animate: { x: "0%" },
        transition: { duration: 0 },
      },
    };
  }

  return {
    container: {
      initial: { opacity: 0, scale: 0.95 },
      animate: { opacity: 1, scale: 1 },
      exit: { opacity: 0, scale: 0.96 },
      transition: { duration: 0.24, ease: FAT_CAT_FADE_EASE },
    },
    mascot: {
      animate: {
        y: [0, -6, 0, -3, 0],
        rotate: [0, -6, 5, -3, 0],
        scale: [1, 1.04, 0.98, 1.02, 1],
      },
      transition: {
        duration: 1.6,
        repeat: Infinity,
        ease: "easeInOut",
      },
    },
    halo: {
      animate: {
        opacity: [0.18, 0.42, 0.18],
        scale: [0.98, 1.1, 0.98],
      },
      transition: {
        duration: 1.6,
        repeat: Infinity,
        ease: "easeInOut",
      },
    },
    progress: {
      initial: { x: "-100%" },
      animate: { x: ["-100%", "220%"] },
      transition: {
        duration: 1.35,
        repeat: Infinity,
        ease: FAT_CAT_PROGRESS_EASE,
      },
    },
  };
}

export type FatCatLoaderSize = "default" | "tall";

export interface FatCatLoaderProps {
  /** Localized loading status text (e.g., `t("loading")` from `next-intl`). */
  label: string;
  /** Centers vertically within the full viewport (`min-h-dvh`) instead of in-flow container. */
  fullscreen?: boolean;
  /** In-flow container height preset (`default`: `min-h-[240px]`, `tall`: `min-h-[55dvh]`). Ignored when `fullscreen`, `compact`, or a custom `min-h-*` class is provided. */
  size?: FatCatLoaderSize;
  /** Compact solid medallion card suitable for non-blocking route transition overlays. */
  compact?: boolean;
  /** Additional classes merged onto the outer wrapper. */
  className?: string;
}

const CUSTOM_MIN_HEIGHT_PATTERN = /\bmin-h-/;

export function getFatCatLoaderContainerClass({
  fullscreen = false,
  size = "default",
  compact = false,
  className = "",
}: Pick<
  FatCatLoaderProps,
  "fullscreen" | "size" | "compact" | "className"
>): string {
  const hasCustomMinHeight = CUSTOM_MIN_HEIGHT_PATTERN.test(className);

  let baseLayoutClass: string;
  if (compact) {
    baseLayoutClass = "flex items-center justify-center";
  } else if (fullscreen) {
    baseLayoutClass = hasCustomMinHeight
      ? "flex w-full items-center justify-center px-4 pt-safe pb-safe"
      : "flex min-h-dvh w-full items-center justify-center px-4 pt-safe pb-safe";
  } else {
    const heightClass = hasCustomMinHeight
      ? ""
      : size === "tall"
        ? "min-h-[55dvh] "
        : "min-h-[240px] ";
    baseLayoutClass = `flex ${heightClass}w-full items-center justify-center px-4 py-8`;
  }

  return `${baseLayoutClass} ${className}`.trim();
}

export function FatCatLoader({
  label,
  fullscreen = false,
  size = "default",
  compact = false,
  className = "",
}: FatCatLoaderProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const motionConfig = getFatCatLoaderMotion(prefersReducedMotion);

  const outerLayoutClass = getFatCatLoaderContainerClass({
    fullscreen,
    size,
    compact,
    className,
  });

  const markSize = compact ? 40 : 48;

  const content = (
    <>
      <div
        className={`relative flex items-center justify-center ${
          compact ? "h-16 w-16" : "h-20 w-20"
        }`}
      >
        <motion.span
          aria-hidden="true"
          animate={motionConfig.halo.animate}
          transition={motionConfig.halo.transition}
          className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-brand-accent"
        />
        <div
          className={`relative flex items-center justify-center rounded-2xl border border-border-subtle bg-surface text-brand-accent ${
            compact ? "h-16 w-16" : "h-20 w-20"
          }`}
        >
          <motion.div
            animate={motionConfig.mascot.animate}
            transition={motionConfig.mascot.transition}
            className="flex items-center justify-center"
          >
            <MaewsaveMark size={markSize} decorative />
          </motion.div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className={`relative h-1.5 overflow-hidden rounded-full bg-elevated ${
          compact ? "w-28" : "w-32"
        }`}
      >
        <motion.div
          initial={motionConfig.progress.initial}
          animate={motionConfig.progress.animate}
          transition={motionConfig.progress.transition}
          className={
            prefersReducedMotion
              ? "mx-auto h-full w-16 rounded-full bg-brand-accent"
              : compact
                ? "h-full w-10 rounded-full bg-brand-accent"
                : "h-full w-12 rounded-full bg-brand-accent"
          }
        />
      </div>

      <p className="text-[13px] font-medium text-text-secondary">{label}</p>
    </>
  );

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-busy="true"
      initial={motionConfig.container.initial}
      animate={motionConfig.container.animate}
      exit={motionConfig.container.exit}
      transition={motionConfig.container.transition}
      className={outerLayoutClass}
    >
      {compact ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-border-subtle bg-surface px-6 py-4">
          {content}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">{content}</div>
      )}
    </motion.div>
  );
}

export default FatCatLoader;
