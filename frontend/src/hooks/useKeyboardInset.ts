import { useEffect, type RefObject } from "react";

type KeyboardInsetOptions = {
  /** Exponential smoothing time constant in seconds. */
  tau?: number;
};

const DEFAULT_TAU = 0.075;

// TEMPORARY: stop the browser from scrolling/panning the visual viewport to
// reveal a focused field, so the app's own shrink is the only thing moving.
const PREVENT_FOCUS_SCROLL = true;

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** A field the on-screen keyboard would open for. */
function isTextEntry(element: Element | null): element is HTMLElement {
  if (!element) return false;
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(element.type);
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

/**
 * Publishes `visualViewport.height` as `--vv-height` and animates it.
 *
 * Per-frame writes go to `surfaceRef` when given (the chat column), so a frame
 * only invalidates that subtree. The root value is published on viewport events
 * for dialogs / the side panel, which are not visible during the chat shrink.
 *
 * --vv-top is read by the CSS with a 0px fallback but not set here, so the only
 * motion is the shrink.
 */
export function useKeyboardInset(
  surfaceRef?: RefObject<HTMLElement | null>,
  { tau = DEFAULT_TAU }: KeyboardInsetOptions = {},
) {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const surface = surfaceRef?.current ?? root;

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouch =
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches) ||
      navigator.maxTouchPoints > 0;
    // Desktop window resizes should snap, not ease.
    const animate = !reduceMotion && isTouch;

    let current = viewport.height;
    let target = current;
    let paintedHeight = -1;
    let frame = 0;
    let last = 0;
    let disposed = false;

    const paintHeight = () => {
      if (Math.abs(current - paintedHeight) < 0.01) return;
      paintedHeight = current;
      surface.style.setProperty("--vv-height", `${current.toFixed(2)}px`);
    };

    const publishRootHeight = () => {
      root.style.setProperty("--vv-height", `${Math.round(viewport.height)}px`);
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (!animate) {
        current = target;
      } else {
        current += (target - current) * (1 - Math.exp(-dt / tau));
        if (Math.abs(target - current) < 0.5) current = target;
      }

      paintHeight();

      if (current === target) {
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (frame || disposed) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const read = () => {
      if (disposed) return;

      target = viewport.height;
      publishRootHeight();

      if (!animate) {
        current = target;
        paintHeight();
        return;
      }

      start();
    };

    const handlePointerDown = (event: PointerEvent) => {
      const element = event.target as Element | null;
      if (!isTextEntry(element)) return;
      if (document.activeElement === element) return;
      // Focus ourselves before the browser handles the tap so it has no reason
      // to scroll/pan the page to reveal the field.
      event.preventDefault();
      element.focus({ preventScroll: true });
    };

    paintHeight();
    publishRootHeight();
    viewport.addEventListener("resize", read, { passive: true });
    viewport.addEventListener("scroll", read, { passive: true });
    if (PREVENT_FOCUS_SCROLL) {
      document.addEventListener("pointerdown", handlePointerDown, true);
    }

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", read);
      viewport.removeEventListener("scroll", read);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      surface.style.removeProperty("--vv-height");
      if (surface !== root) root.style.removeProperty("--vv-height");
      root.style.removeProperty("--vv-top");
    };
  }, [surfaceRef, tau]);
}
