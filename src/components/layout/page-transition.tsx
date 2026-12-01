"use client";

import { motion, type Transition } from "framer-motion";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { usePrefersReducedMotion } from "@/components/ui/animated-gradient-background";

export const PAGE_TRANSITION_EASE = [0.22, 1, 0.36, 1] as const;

export interface PageTransitionMotionConfig {
  initial: { opacity: number; y: number };
  animate: { opacity: number; y: number };
  transition: Transition;
}

export function getPageTransitionMotion(
  reducedMotion: boolean,
): PageTransitionMotionConfig {
  if (reducedMotion) {
    return {
      initial: { opacity: 1, y: 0 },
      animate: { opacity: 1, y: 0 },
      transition: { duration: 0 },
    };
  }

  return {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.24, ease: PAGE_TRANSITION_EASE },
  };
}

/**
 * Normalizes internal route paths by stripping query strings, hash fragments,
 * and trailing slashes (preserving root "/").
 */
export function normalizeRoutePath(href: string): string {
  const withoutHash = href.split("#")[0] ?? "";
  const withoutQuery = withoutHash.split("?")[0] ?? "";
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) {
    return withoutQuery.replace(/\/+$/, "") || "/";
  }
  return withoutQuery || "/";
}

export function isDifferentRouteNavigation(
  currentPathname: string,
  targetHref: string,
): boolean {
  return normalizeRoutePath(currentPathname) !== normalizeRoutePath(targetHref);
}

export interface PageTransitionProps {
  children?: ReactNode;
  className?: string;
}

export function PageTransition({
  children,
  className = "",
}: PageTransitionProps) {
  const pathname = usePathname();
  const prefersReducedMotion = usePrefersReducedMotion();
  const motionConfig = getPageTransitionMotion(prefersReducedMotion);

  return (
    <motion.div
      key={pathname ?? "root"}
      initial={motionConfig.initial}
      animate={motionConfig.animate}
      transition={motionConfig.transition}
      className={className || undefined}
    >
      {children}
    </motion.div>
  );
}

export default PageTransition;
