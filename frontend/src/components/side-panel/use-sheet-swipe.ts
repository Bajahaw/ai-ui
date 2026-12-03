import { useEffect, type RefObject } from "react";

/** Dismisses the panel and reports whether the dismiss actually closed it. */
type SheetDismiss = () => boolean;

interface SheetSwipeOptions {
  enabled: boolean;
  onDismiss: SheetDismiss;
  /** False while a nested view would consume the dismiss and stay open. */
  canDismiss?: () => boolean;
  backdropRef?: RefObject<HTMLElement | null>;
}

/** Finger travel before the gesture commits to a direction. */
const START_SLOP = 10;
/** Fraction of the sheet height that counts as a dismiss. */
const DISMISS_RATIO = 0.25;
/** Downward velocity (px/ms) that dismisses regardless of distance. */
const DISMISS_VELOCITY = 0.5;
const SPRING_BACK = "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)";
/**
 * Exit animation: the harder the throw, the shorter the slide. A slow drag
 * gets the full duration scaled by how far it still has to travel; a flick
 * collapses to the minimum so it feels like it keeps the finger's momentum.
 */
const EXIT_EASING = "cubic-bezier(0.4, 0, 1, 1)";
const EXIT_DURATION_MIN = 110;
const EXIT_DURATION_MAX = 200;
/** Release speed (px/ms) at which the exit is treated as a full-speed flick. */
const EXIT_FLICK_SPEED = 2.5;
const EXCLUDED_TARGET =
  "input, textarea, select, [contenteditable='true'], [data-sheet-no-swipe]";

/**
 * Returns the closest ancestor that actually scrolls vertically. A sheet
 * gesture only pulls the panel when that scroller is already at its top,
 * so dragging inside a scrolled list keeps scrolling the list instead.
 */
function findVerticalScroller(
  from: Element | null,
  sheet: HTMLElement,
): HTMLElement | null {
  let node = from;
  while (node && node !== sheet) {
    if (node instanceof HTMLElement) {
      const overflowY = getComputedStyle(node).overflowY;
      if (
        (overflowY === "auto" ||
          overflowY === "scroll" ||
          overflowY === "overlay") &&
        node.scrollHeight > node.clientHeight + 1
      ) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

/**
 * Lets the mobile sheet be pulled down to dismiss, like a native bottom
 * sheet. Attach listeners natively so the move handler can prevent the
 * browser's own scroll once the gesture is clearly a downward pull.
 */
export function useSheetSwipeDismiss(
  sheetRef: RefObject<HTMLElement | null>,
  { enabled, onDismiss, canDismiss, backdropRef }: SheetSwipeOptions,
) {
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!enabled || !sheet) return;
    const backdrop = backdropRef?.current ?? null;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let tracking = false;
    let dragging = false;
    let exiting = false;
    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastTime = 0;
    let velocity = 0;
    let offset = 0;
    let suppressClick = false;
    let suppressTimer: number | undefined;
    let resetTimer: number | undefined;
    let dismissTimer: number | undefined;

    const resetStyles = () => {
      sheet.style.transition = "";
      sheet.style.transform = "";
      sheet.style.willChange = "";
      sheet.style.visibility = "";
      sheet.style.pointerEvents = "";
      if (backdrop) {
        backdrop.style.transition = "";
        backdrop.style.opacity = "";
      }
    };

    const paint = (distance: number) => {
      offset = Math.max(0, distance);
      sheet.style.transform = offset ? `translateY(${offset}px)` : "";
      if (backdrop) {
        const height = sheet.offsetHeight || window.innerHeight;
        const progress = Math.min(1, offset / height);
        backdrop.style.opacity = String(Math.max(0, 1 - progress));
      }
    };

    const springBack = () => {
      dragging = false;
      tracking = false;
      exiting = false;
      sheet.style.transition = SPRING_BACK;
      if (backdrop) backdrop.style.transition = "opacity 220ms ease-out";
      // Flush the new transitions so the transform change below animates
      // instead of landing in the same style recalculation.
      void sheet.offsetHeight;
      if (backdrop) void backdrop.offsetHeight;
      paint(0);
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(resetStyles, 240);
    };

    const finishDismiss = () => {
      if (!sheet.isConnected) return;
      if (!onDismiss()) {
        // An interceptor claimed the dismiss; bring the sheet back.
        sheet.style.visibility = "";
        sheet.style.pointerEvents = "";
        springBack();
      }
    };

    const playExit = (duration: number) => {
      exiting = true;
      dragging = false;
      tracking = false;
      sheet.style.pointerEvents = "none";
      sheet.style.willChange = "transform";
      const height = sheet.offsetHeight || window.innerHeight;
      sheet.style.transition = `transform ${duration}ms ${EXIT_EASING}`;
      if (backdrop) {
        backdrop.style.transition = `opacity ${duration}ms ease-in`;
      }
      // Flush the new transitions so the transform change below animates
      // instead of landing in the same style recalculation.
      void sheet.offsetHeight;
      if (backdrop) void backdrop.offsetHeight;
      paint(height);
      window.clearTimeout(resetTimer);
      dismissTimer = window.setTimeout(() => {
        // Hide for a frame before React removes the node so a compositor
        // teardown cannot repaint the sheet at its resting position.
        sheet.style.visibility = "hidden";
        if (backdrop) backdrop.style.opacity = "0";
        dismissTimer = window.setTimeout(finishDismiss, 16);
      }, duration);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (exiting) return;
      if (event.touches.length !== 1) {
        if (dragging) springBack();
        tracking = false;
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest(EXCLUDED_TARGET)) return;
      const scroller =
        target instanceof Element
          ? findVerticalScroller(target, sheet)
          : null;
      if (scroller && scroller.scrollTop > 1) return;

      window.clearTimeout(resetTimer);
      window.clearTimeout(suppressTimer);
      suppressClick = false;
      tracking = true;
      dragging = false;
      offset = 0;
      velocity = 0;
      sheet.style.transition = "";
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      lastY = touch.clientY;
      lastTime = event.timeStamp;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking && !dragging) return;
      if (event.touches.length !== 1) {
        if (dragging) springBack();
        tracking = false;
        return;
      }
      const touch = event.touches[0];

      if (!dragging) {
        const dx = touch.clientX - startX;
        const dy = touch.clientY - startY;
        if (Math.abs(dx) < START_SLOP && Math.abs(dy) < START_SLOP) return;
        // Hand horizontal pans and upward drags back to the content.
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) {
          tracking = false;
          return;
        }
        dragging = true;
        sheet.style.transition = "none";
        sheet.style.willChange = "transform";
      }

      const dy = touch.clientY - startY;
      // Once the pull owns the gesture, keep owning it until the finger
      // lifts. If we stop preventing default when the finger reverses, the
      // inner list resumes native scrolling mid-drag and the sheet snaps.
      if (event.cancelable) event.preventDefault();
      paint(dy);
      const elapsed = event.timeStamp - lastTime;
      if (elapsed > 0) velocity = (touch.clientY - lastY) / elapsed;
      lastY = touch.clientY;
      lastTime = event.timeStamp;
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!dragging) {
        tracking = false;
        return;
      }
      tracking = false;
      dragging = false;

      const endY = event.changedTouches[0]?.clientY ?? lastY;
      const sinceMove = event.timeStamp - lastTime;
      // Ignore stale samples: a finger that rested before lifting is a
      // deliberate drop, not a flick.
      const recentVelocity =
        sinceMove < 120
          ? Math.max(velocity, (endY - lastY) / Math.max(1, sinceMove))
          : 0;
      const height = sheet.offsetHeight || window.innerHeight;

      suppressClick = offset > START_SLOP;
      window.clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => {
        suppressClick = false;
      }, 350);

      const shouldDismiss =
        offset > height * DISMISS_RATIO ||
        (recentVelocity > DISMISS_VELOCITY && offset > 16);

      if (!shouldDismiss) {
        springBack();
        return;
      }
      // A nested view (an open file, for example) consumes the dismiss and
      // stays open, so put the sheet back instead of sliding it out.
      if (canDismiss?.() === false || reduceMotion) {
        if (!onDismiss()) springBack();
        return;
      }

      // Shorter slide for a hard throw, longer for a slow drag that still
      // has most of the height left to cover.
      const remaining = Math.max(0, 1 - Math.min(1, offset / height));
      const flick = Math.min(
        1,
        Math.max(0, recentVelocity / EXIT_FLICK_SPEED),
      );
      const exitDuration = Math.round(
        EXIT_DURATION_MIN +
          (EXIT_DURATION_MAX - EXIT_DURATION_MIN) *
            remaining *
            (1 - flick),
      );
      playExit(exitDuration);
    };

    const onTouchCancel = () => {
      if (dragging) springBack();
      tracking = false;
    };

    // A pull that ends over a button can still emit a click; swallow it so
    // the gesture never activates whatever happened to be under the finger.
    const onClick = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };

    sheet.addEventListener("touchstart", onTouchStart, { passive: true });
    sheet.addEventListener("touchmove", onTouchMove, { passive: false });
    sheet.addEventListener("touchend", onTouchEnd);
    sheet.addEventListener("touchcancel", onTouchCancel);
    sheet.addEventListener("click", onClick, true);

    return () => {
      sheet.removeEventListener("touchstart", onTouchStart);
      sheet.removeEventListener("touchmove", onTouchMove);
      sheet.removeEventListener("touchend", onTouchEnd);
      sheet.removeEventListener("touchcancel", onTouchCancel);
      sheet.removeEventListener("click", onClick, true);
      window.clearTimeout(resetTimer);
      window.clearTimeout(suppressTimer);
      window.clearTimeout(dismissTimer);
      resetStyles();
    };
  }, [backdropRef, canDismiss, enabled, onDismiss, sheetRef]);
}
