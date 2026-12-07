"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
}

export interface VisualViewportLike {
  height: number;
  offsetTop?: number;
}

export interface BottomSheetViewportBounds {
  heightPx: number;
  offsetTopPx: number;
}

export interface ScrollLockTarget {
  documentElement: {
    style: {
      overflow: string;
      overscrollBehavior: string;
    };
  };
  body: {
    style: {
      position: string;
      top: string;
      left: string;
      right: string;
      width: string;
      overflow: string;
    };
  };
  scrollY: number;
  scrollTo: (x: number, y: number) => void;
}

export interface ScrollLockSnapshot {
  scrollY: number;
  html: {
    overflow: string;
    overscrollBehavior: string;
  };
  body: {
    position: string;
    top: string;
    left: string;
    right: string;
    width: string;
    overflow: string;
  };
}

const DISMISS_THRESHOLD_PX = 84;
const MAX_DRAG_OFFSET_PX = 240;
const FOCUS_SCROLL_PADDING_PX = 12;
const SNAP_BACK_CLEANUP_MS = 180;

function subscribeHydration(): () => void {
  return () => {};
}

export function getClientHydratedSnapshot(): boolean {
  return true;
}

export function getServerHydratedSnapshot(): boolean {
  return false;
}

export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydration,
    getClientHydratedSnapshot,
    getServerHydratedSnapshot,
  );
}

/**
 * Computes pixel height and vertical offset from `window.visualViewport`
 * so the BottomSheet overlay stays pinned to the visible area above the iOS soft keyboard.
 */
export function computeBottomSheetViewportBounds(
  viewport: VisualViewportLike | null | undefined,
): BottomSheetViewportBounds | null {
  if (
    !viewport ||
    typeof viewport.height !== "number" ||
    !Number.isFinite(viewport.height) ||
    viewport.height <= 0
  ) {
    return null;
  }

  const heightPx = Math.round(viewport.height);
  if (heightPx <= 0) {
    return null;
  }

  const rawOffset = viewport.offsetTop;
  const offsetTopPx =
    typeof rawOffset === "number" &&
    Number.isFinite(rawOffset) &&
    rawOffset > 0
      ? Math.round(rawOffset)
      : 0;

  return { heightPx, offsetTopPx };
}

/**
 * Applies true iOS body scroll lock (`position: fixed; top: -scrollY`) and
 * returns a snapshot of prior inline styles + scroll position for exact restoration.
 */
export function applyIosScrollLock(target: ScrollLockTarget): ScrollLockSnapshot {
  const scrollY =
    Number.isFinite(target.scrollY) && target.scrollY > 0
      ? Math.round(target.scrollY)
      : 0;
  const htmlStyle = target.documentElement.style;
  const bodyStyle = target.body.style;

  const snapshot: ScrollLockSnapshot = {
    scrollY,
    html: {
      overflow: htmlStyle.overflow,
      overscrollBehavior: htmlStyle.overscrollBehavior,
    },
    body: {
      position: bodyStyle.position,
      top: bodyStyle.top,
      left: bodyStyle.left,
      right: bodyStyle.right,
      width: bodyStyle.width,
      overflow: bodyStyle.overflow,
    },
  };

  htmlStyle.overflow = "hidden";
  htmlStyle.overscrollBehavior = "none";

  bodyStyle.position = "fixed";
  bodyStyle.top = scrollY === 0 ? "0px" : `-${scrollY}px`;
  bodyStyle.left = "0";
  bodyStyle.right = "0";
  bodyStyle.width = "100%";
  bodyStyle.overflow = "hidden";

  return snapshot;
}

/**
 * Restores prior inline styles on `<html>` and `<body>` and restores `window.scrollY`.
 */
export function restoreIosScrollLock(
  target: ScrollLockTarget,
  snapshot: ScrollLockSnapshot,
): void {
  const htmlStyle = target.documentElement.style;
  const bodyStyle = target.body.style;

  htmlStyle.overflow = snapshot.html.overflow;
  htmlStyle.overscrollBehavior = snapshot.html.overscrollBehavior;

  bodyStyle.position = snapshot.body.position;
  bodyStyle.top = snapshot.body.top;
  bodyStyle.left = snapshot.body.left;
  bodyStyle.right = snapshot.body.right;
  bodyStyle.width = snapshot.body.width;
  bodyStyle.overflow = snapshot.body.overflow;

  target.scrollTo(0, snapshot.scrollY);
}

/**
 * Computes the scrollTop delta needed to keep a focused control visible inside
 * the sheet scroll body without invoking `element.scrollIntoView()` on `window`.
 */
export function computeScrollContainerDelta(
  containerRect: { top: number; bottom: number },
  targetRect: { top: number; bottom: number },
  paddingPx = FOCUS_SCROLL_PADDING_PX,
): number {
  const topAllowance = targetRect.top - paddingPx;
  if (topAllowance < containerRect.top) {
    return topAllowance - containerRect.top;
  }

  const bottomOverflow = targetRect.bottom + paddingPx - containerRect.bottom;
  if (bottomOverflow > 0) {
    const maxDownwardShift = topAllowance - containerRect.top;
    return Math.min(bottomOverflow, Math.max(0, maxDownwardShift));
  }

  return 0;
}

/**
 * Computes downward drag offset only when vertical movement dominates horizontal
 * movement, preventing diagonal swipe jitter on mobile touch handles.
 */
export function computeVerticalDragOffset(
  deltaX: number,
  deltaY: number,
  maxDragPx = MAX_DRAG_OFFSET_PX,
): number {
  if (
    !Number.isFinite(deltaX) ||
    !Number.isFinite(deltaY) ||
    !Number.isFinite(maxDragPx) ||
    maxDragPx <= 0
  ) {
    return 0;
  }

  if (Math.abs(deltaX) > Math.abs(deltaY) || deltaY <= 0) {
    return 0;
  }

  return Math.min(deltaY, maxDragPx);
}

function isFormInputControl(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: BottomSheetProps) {
  const tCommon = useTranslations("common");
  const titleId = useId();
  const isHydrated = useIsHydrated();
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isSnappingBack, setIsSnappingBack] = useState(false);

  const onCloseRef = useRef(onClose);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const dragOffsetRef = useRef(0);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const focusRafRef = useRef<number | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const scheduleScrollFocusedControl = useCallback((target: HTMLElement) => {
    if (focusRafRef.current !== null) {
      window.cancelAnimationFrame(focusRafRef.current);
    }
    focusRafRef.current = window.requestAnimationFrame(() => {
      focusRafRef.current = null;
      const container = scrollBodyRef.current;
      if (!container || !target.isConnected || !container.contains(target)) {
        return;
      }
      const delta = computeScrollContainerDelta(
        container.getBoundingClientRect(),
        target.getBoundingClientRect(),
      );
      if (delta !== 0) {
        container.scrollTop = Math.max(0, container.scrollTop + delta);
      }
    });
  }, []);

  useEffect(() => {
    if (!isSnappingBack) {
      return;
    }
    const timer = window.setTimeout(() => {
      setIsSnappingBack(false);
    }, SNAP_BACK_CLEANUP_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isSnappingBack]);

  useEffect(() => {
    if (!open || !isHydrated) {
      return;
    }

    openerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const scrollSnapshot = applyIosScrollLock({
      documentElement: document.documentElement,
      body: document.body,
      scrollY: window.scrollY,
      scrollTo: (x, y) => window.scrollTo(x, y),
    });

    sheetRef.current?.focus({ preventScroll: true });

    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
      scrollBodyRef.current.scrollLeft = 0;
    }

    const syncViewportBounds = () => {
      const overlay = overlayRef.current;
      if (!overlay) {
        return;
      }
      const bounds = computeBottomSheetViewportBounds(window.visualViewport);
      if (!bounds) {
        overlay.style.height = "";
        overlay.style.transform = "";
      } else {
        overlay.style.height = `${bounds.heightPx}px`;
        overlay.style.transform =
          bounds.offsetTopPx > 0
            ? `translate3d(0, ${bounds.offsetTopPx}px, 0)`
            : "";
      }

      const active = document.activeElement;
      if (
        isFormInputControl(active) &&
        scrollBodyRef.current?.contains(active)
      ) {
        scheduleScrollFocusedControl(active);
      }
    };

    syncViewportBounds();

    const visualViewport = window.visualViewport;
    if (visualViewport) {
      visualViewport.addEventListener("resize", syncViewportBounds);
      visualViewport.addEventListener("scroll", syncViewportBounds);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      if (focusRafRef.current !== null) {
        window.cancelAnimationFrame(focusRafRef.current);
        focusRafRef.current = null;
      }
      if (visualViewport) {
        visualViewport.removeEventListener("resize", syncViewportBounds);
        visualViewport.removeEventListener("scroll", syncViewportBounds);
      }
      window.removeEventListener("keydown", handleKeyDown);

      restoreIosScrollLock(
        {
          documentElement: document.documentElement,
          body: document.body,
          scrollY: scrollSnapshot.scrollY,
          scrollTo: (x, y) => window.scrollTo(x, y),
        },
        scrollSnapshot,
      );

      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open, isHydrated, scheduleScrollFocusedControl]);

  if (!open || !isHydrated) {
    return null;
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const firstTouch = event.touches[0];
    if (!firstTouch) {
      return;
    }
    touchStartXRef.current = firstTouch.clientX;
    touchStartYRef.current = firstTouch.clientY;
    dragOffsetRef.current = 0;
    setIsSnappingBack(false);
    setDragOffsetPx(0);
    setIsDragging(true);
  }

  function handleTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (touchStartXRef.current === null || touchStartYRef.current === null) {
      return;
    }
    const firstTouch = event.touches[0];
    if (!firstTouch) {
      return;
    }
    const deltaX = firstTouch.clientX - touchStartXRef.current;
    const deltaY = firstTouch.clientY - touchStartYRef.current;
    const clamped = computeVerticalDragOffset(deltaX, deltaY);
    dragOffsetRef.current = clamped;
    setDragOffsetPx(clamped);
  }

  function handleTouchEnd() {
    const finalOffset = dragOffsetRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    dragOffsetRef.current = 0;
    setDragOffsetPx(0);
    setIsDragging(false);
    if (finalOffset >= DISMISS_THRESHOLD_PX) {
      setIsSnappingBack(false);
      onCloseRef.current();
    } else if (finalOffset > 0) {
      setIsSnappingBack(true);
    }
  }

  function handleTouchCancel() {
    const hadOffset = dragOffsetRef.current > 0;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    dragOffsetRef.current = 0;
    setDragOffsetPx(0);
    setIsDragging(false);
    if (hadOffset) {
      setIsSnappingBack(true);
    }
  }

  function handleBodyScroll(event: React.UIEvent<HTMLDivElement>) {
    if (event.currentTarget.scrollLeft !== 0) {
      event.currentTarget.scrollLeft = 0;
    }
  }

  function handleBodyFocusCapture(event: React.FocusEvent<HTMLDivElement>) {
    if (!isFormInputControl(event.target)) {
      return;
    }
    scheduleScrollFocusedControl(event.target);
  }

  const shouldAnimateSnapBack =
    !isDragging && (dragOffsetPx > 0 || isSnappingBack);

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-x-0 top-0 z-50 flex h-svh items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="absolute inset-0 bg-canvas/85"
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
      />

      <div
        ref={sheetRef}
        tabIndex={-1}
        onTransitionEnd={() => {
          if (isSnappingBack) {
            setIsSnappingBack(false);
          }
        }}
        style={
          dragOffsetPx > 0
            ? { transform: `translateY(${dragOffsetPx}px)` }
            : undefined
        }
        className={`relative z-10 flex max-h-[min(90svh,calc(100%-env(safe-area-inset-top,0px)-0.75rem))] w-full min-w-0 max-w-[480px] flex-col overflow-hidden rounded-t-3xl border border-border-subtle bg-surface outline-none sm:rounded-2xl ${
          shouldAnimateSnapBack ? "transition-transform duration-150" : ""
        }`}
      >
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className="shrink-0 touch-none border-b border-border-subtle px-4 pt-3 pb-3"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-subtle sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2
              id={titleId}
              className="text-[18px] font-semibold text-text-primary"
            >
              {title}
            </h2>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              aria-label={tCommon("close")}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-secondary transition-colors hover:bg-elevated hover:text-text-primary"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={scrollBodyRef}
          onScroll={handleBodyScroll}
          onFocusCapture={handleBodyFocusCapture}
          className="min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain overscroll-x-none touch-pan-y px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
