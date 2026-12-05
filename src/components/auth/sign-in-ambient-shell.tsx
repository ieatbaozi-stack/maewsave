"use client";

import { motion, type Transition } from "framer-motion";
import type { ReactNode } from "react";
import {
  AnimatedGradientBackground,
  usePrefersReducedMotion,
} from "@/components/ui/animated-gradient-background";

export const SIGN_IN_MOTION_EASE = [0.22, 1, 0.36, 1] as const;

export interface SignInOpacityMotion {
  initial: { opacity: number };
  animate: { opacity: number };
  transition: Transition;
}

export interface SignInCardMotionSet {
  card: SignInOpacityMotion;
  mark: SignInOpacityMotion;
  preferences: SignInOpacityMotion;
}

/**
 * Opacity-only motion presets so ancestors around sign-in form inputs
 * never create CSS transform layers that destabilize iOS virtual keyboard focus.
 */
export function getSignInCardMotion(reducedMotion: boolean): SignInCardMotionSet {
  if (reducedMotion) {
    return {
      card: {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      },
      mark: {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      },
      preferences: {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      },
    };
  }

  return {
    card: {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.45, ease: SIGN_IN_MOTION_EASE },
    },
    mark: {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.4, delay: 0.08, ease: SIGN_IN_MOTION_EASE },
    },
    preferences: {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0.4, delay: 0.12, ease: SIGN_IN_MOTION_EASE },
    },
  };
}

interface SignInAmbientShellProps {
  brandMark: ReactNode;
  brandName: string;
  signInTitle: string;
  signInDescription: string;
  actions: ReactNode;
  preferences: ReactNode;
}

export function SignInAmbientShell({
  brandMark,
  brandName,
  signInTitle,
  signInDescription,
  actions,
  preferences,
}: SignInAmbientShellProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const motionConfig = getSignInCardMotion(prefersReducedMotion);

  return (
    <main className="relative isolate flex min-h-svh flex-col bg-canvas px-4 pt-safe pb-safe">
      <div
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        aria-hidden="true"
      >
        <AnimatedGradientBackground
          Breathing={true}
          startingGap={125}
          topOffset={0}
          breathingRange={5}
          animationSpeed={0.015}
        />
      </div>

      <div className="relative z-10 mx-auto my-auto w-full max-w-[420px] py-8 space-y-6">
        <motion.section
          initial={motionConfig.card.initial}
          animate={motionConfig.card.animate}
          transition={motionConfig.card.transition}
          className="rounded-2xl border border-border-subtle bg-surface p-6 space-y-6"
        >
          <div className="flex flex-col items-center text-center space-y-3">
            <motion.div
              initial={motionConfig.mark.initial}
              animate={motionConfig.mark.animate}
              transition={motionConfig.mark.transition}
              className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border-subtle bg-elevated text-brand-accent"
            >
              {brandMark}
            </motion.div>

            <div className="space-y-1">
              <p className="text-[13px] font-semibold uppercase tracking-wider text-text-secondary">
                {brandName}
              </p>
              <h1 className="text-[22px] font-semibold text-text-primary">
                {signInTitle}
              </h1>
              <p className="text-[14px] text-text-secondary">
                {signInDescription}
              </p>
            </div>
          </div>

          {actions}
        </motion.section>

        <motion.div
          initial={motionConfig.preferences.initial}
          animate={motionConfig.preferences.animate}
          transition={motionConfig.preferences.transition}
        >
          {preferences}
        </motion.div>
      </div>
    </main>
  );
}
