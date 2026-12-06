"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, Plus, Settings, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { MaewsaveMark } from "@/components/brand/maewsave-mark";
import {
  isDifferentRouteNavigation,
  normalizeRoutePath,
  PageTransition,
} from "@/components/layout/page-transition";
import {
  AnimatedGradientBackground,
  usePrefersReducedMotion,
} from "@/components/ui/animated-gradient-background";
import { FatCatLoader } from "@/components/ui/fat-cat-loader";

export const QUICK_ADD_EVENT = "maewsave:open-quick-add";

export function getMainContainerMaxWidthClass(pathname: string): string {
  return pathname.startsWith("/reconcile") ? "max-w-4xl" : "max-w-[480px]";
}

const ROUTE_LOADER_DELAY_MS = 140;
const ROUTE_LOADER_TIMEOUT_MS = 4000;

interface PendingNavigation {
  targetPath: string;
  visible: boolean;
}

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const tBrand = useTranslations("brand");
  const tNav = useTranslations("nav");
  const tCommon = useTranslations("common");
  const prefersReducedMotion = usePrefersReducedMotion();

  const [prevPathname, setPrevPathname] = useState(pathname);
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (pendingNav !== null) {
      setPendingNav(null);
    }
  }

  const delayTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  const clearNavigationTimers = useCallback(() => {
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearNavigationTimers();
    return clearNavigationTimers;
  }, [pathname, clearNavigationTimers]);

  const beginRouteNavigation = useCallback(
    (href: string) => {
      if (!isDifferentRouteNavigation(pathname, href)) {
        return;
      }

      const targetPath = normalizeRoutePath(href);
      clearNavigationTimers();
      setPendingNav({ targetPath, visible: false });

      delayTimerRef.current = window.setTimeout(() => {
        delayTimerRef.current = null;
        setPendingNav((current) =>
          current && current.targetPath === targetPath
            ? { ...current, visible: true }
            : current,
        );
      }, ROUTE_LOADER_DELAY_MS);

      safetyTimerRef.current = window.setTimeout(() => {
        safetyTimerRef.current = null;
        setPendingNav((current) =>
          current && current.targetPath === targetPath ? null : current,
        );
      }, ROUTE_LOADER_TIMEOUT_MS);
    },
    [pathname, clearNavigationTimers],
  );

  function handleNavLinkClick(
    event: ReactMouseEvent<HTMLAnchorElement>,
    href: string,
  ) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    beginRouteNavigation(href);
  }

  const isLedger = pathname === "/";
  const isBills = pathname.startsWith("/bills");
  const isSettings = pathname.startsWith("/settings");

  function handleQuickAddClick() {
    if (isLedger) {
      window.dispatchEvent(new CustomEvent(QUICK_ADD_EVENT));
      return;
    }
    beginRouteNavigation("/");
    router.push("/?compose=1");
  }

  const showRouteLoader =
    pendingNav !== null &&
    pendingNav.visible &&
    isDifferentRouteNavigation(pathname, pendingNav.targetPath);

  const activePillTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 500, damping: 38 };

  return (
    <div className="relative isolate flex min-h-svh flex-col bg-canvas text-text-primary">
      <div
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        aria-hidden="true"
      >
        <AnimatedGradientBackground
          Breathing={true}
          startingGap={122}
          topOffset={10}
          breathingRange={5}
          animationSpeed={0.014}
        />
      </div>

      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface pt-safe">
        <div className="mx-auto flex h-14 max-w-[480px] items-center justify-between px-4">
          <Link
            href="/"
            onClick={(event) => handleNavLinkClick(event, "/")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl text-text-primary"
          >
            <MaewsaveMark
              size={28}
              className="shrink-0 text-brand-accent"
              decorative
            />
            <span className="text-[17px] font-semibold tracking-tight">
              {tBrand("name")}
            </span>
          </Link>

          <Link
            href="/settings"
            onClick={(event) => handleNavLinkClick(event, "/settings")}
            aria-label={tNav("settings")}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
              isSettings
                ? "bg-elevated text-brand-accent"
                : "text-text-secondary hover:bg-elevated hover:text-text-primary"
            }`}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main
        className={`relative mx-auto w-full ${getMainContainerMaxWidthClass(pathname)} flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom,0px))]`}
      >
        <PageTransition>{children}</PageTransition>
      </main>

      <AnimatePresence>
        {showRouteLoader && (
          <FatCatLoader
            key="app-route-loader-overlay"
            compact
            label={tCommon("loading")}
            className="pointer-events-none fixed inset-0 z-30 px-4"
          />
        )}
      </AnimatePresence>

      <nav
        aria-label={tNav("primaryNav")}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface pb-safe"
      >
        <div className="mx-auto grid h-16 max-w-[480px] grid-cols-3 items-center px-4">
          <Link
            href="/"
            onClick={(event) => handleNavLinkClick(event, "/")}
            aria-current={isLedger ? "page" : undefined}
            className={`relative flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-[12px] font-medium transition-colors ${
              isLedger
                ? "text-brand-accent"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {isLedger && (
              <motion.span
                layoutId={
                  prefersReducedMotion ? undefined : "bottom-nav-active-pill"
                }
                aria-hidden="true"
                transition={activePillTransition}
                className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-accent"
              />
            )}
            <Wallet className="h-5 w-5" aria-hidden="true" />
            <span>{tNav("ledger")}</span>
          </Link>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={handleQuickAddClick}
              aria-label={tNav("quickAdd")}
              className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-accent text-brand-accent-fg transition-opacity active:opacity-85"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>

          <Link
            href="/bills"
            onClick={(event) => handleNavLinkClick(event, "/bills")}
            aria-current={isBills ? "page" : undefined}
            className={`relative flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1 text-[12px] font-medium transition-colors ${
              isBills
                ? "text-brand-accent"
                : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {isBills && (
              <motion.span
                layoutId={
                  prefersReducedMotion ? undefined : "bottom-nav-active-pill"
                }
                aria-hidden="true"
                transition={activePillTransition}
                className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-accent"
              />
            )}
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
            <span>{tNav("bills")}</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
