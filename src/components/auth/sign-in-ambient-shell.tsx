"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";
import {
  AnimatedGradientBackground,
  usePrefersReducedMotion,
} from "@/components/ui/animated-gradient-background";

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

  return (
    <main className="relative isolate flex min-h-dvh flex-col justify-center overflow-hidden bg-canvas px-4 pt-safe pb-safe">
      <AnimatedGradientBackground
        Breathing={true}
        startingGap={125}
        topOffset={0}
        breathingRange={5}
        animationSpeed={0.015}
      />

      <div className="relative z-10 mx-auto w-full max-w-[420px] py-8 space-y-6">
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
          }
          className="rounded-2xl border border-border-subtle bg-surface p-6 space-y-6"
        >
          <div className="flex flex-col items-center text-center space-y-3">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 0.4, delay: 0.08, ease: [0.22, 1, 0.36, 1] }
              }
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
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 0.4, delay: 0.12, ease: [0.22, 1, 0.36, 1] }
          }
        >
          {preferences}
        </motion.div>
      </div>
    </main>
  );
}
