import { useEffect, type RefObject } from "react";

type KeyboardInsetOptions = {
  /** Length of the shrink/grow animation in milliseconds. */
  durationMs?: number;
};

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

const DEFAULT_DURATION = 210;

// Keep in sync with `.virtual-keyboard` in globals.css: the chat column and the
// simulated keyboard must use the same curve, or the composer visibly leads or
// lags the keyboard edge while they move.
//
// Front-loaded in both directions: most of the movement happens in the first
// frames, then it settles. Opening clears the rising keyboard immediately;
// closing drops the chat back as the keyboard leaves instead of waiting for it.
const EASE = [0.28, 0.75, 0.35, 1] as const;

/** A cubic-bezier timing function evaluated at `x` (time progress 0..1). */
function cubicBezier(
  x: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  let t = x;
  for (let i = 0; i < 5; i += 1) {
    const xt = ((ax * t + bx) * t + cx) * t;
    const slope = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(slope) < 1e-6) break;
    t -= (xt - x) / slope;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  return ((ay * t + by) * t + cy) * t;
}

const easeAt = (progress: number) =>
  cubicBezier(progress, EASE[0], EASE[1], EASE[2], EASE[3]);

// TEMPORARY: stop the browser from scrolling/panning the visual viewport to
// reveal a focused field, so the app's own shrink is the only thing moving.
const PREVENT_FOCUS_SCROLL = true;

/** Anything whose CSS reads the root `--vv-height`. */
function needsRootHeight() {
  return (
    document.querySelector(
      ".keyboard-aware-overlay, [data-slot='dialog-content']",
    ) !== null
  );
}

// Latest animated height, and the value currently on <html>. Overlays publish
// it when they mount so they cannot inherit a stale value from a transition
// that happened while nothing was listening.
let insetHeight = 0;
let publishedInset = -1;

/**
 * Write the current viewport height onto <html> for an overlay that just
 * mounted. Call from a layout effect in anything whose CSS reads --vv-height.
 */
export function syncKeyboardOverlay() {
  const value = Math.round(insetHeight);
  if (value <= 0 || value === publishedInset) return;
  publishedInset = value;
  document.documentElement.style.setProperty("--vv-height", `${value}px`);
}

/**
 * Animates the chat column to the visible viewport height above the keyboard.
 *
 * Per-frame motion is written as an inline `height` on `surfaceRef`, never as an
 * inherited custom property. Changing one of those marks every descendant dirty,
 * so the whole message list restyles on every frame; a trace showed 24ms of
 * style recalc per 53ms frame from exactly that.
 *
 * `--vv-height` is published on <html> only when the shrink settles and only
 * while a side panel or dialog is mounted. It is an inherited property, so each
 * write restyles the whole document; those overlays are not visible while the
 * chat animates and nothing else reads it.
 */
export function useKeyboardInset(
  surfaceRef?: RefObject<HTMLElement | null>,
  { durationMs = DEFAULT_DURATION }: KeyboardInsetOptions = {},
) {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const surface = surfaceRef?.current ?? root;
    // Writing a px height is only safe on a dedicated element.
    const usesInlineHeight = surface !== root;

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouch =
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches) ||
      navigator.maxTouchPoints > 0;

    let current = viewport.height;
    let target = current;
    // Value the current ease started from. On retargets this is adjusted so the
    // curve continues from `current` without restarting its velocity.
    let from = current;
    let startedAt = 0;
    // A tween is pending or running. `startedAt` stays 0 until the first frame.
    let animating = false;
    let paintedHeight = -1;
    let frame = 0;
    let disposed = false;
    // Desktop window resizes should snap, not ease.
    let animate = !reduceMotion && isTouch;

    const paintHeight = () => {
      insetHeight = current;
      if (Math.abs(current - paintedHeight) < 0.01) return;
      paintedHeight = current;
      const value = `${current.toFixed(2)}px`;
      surface.style.setProperty(usesInlineHeight ? "height" : "--vv-height", value);
    };

    const publishRootHeight = () => {
      // --vv-height on <html> is inherited, so writing it restyles the whole
      // document (~15ms in a trace). Nothing reads it unless a side panel or
      // dialog is mounted, so skip the write in the normal chat case.
      if (!needsRootHeight()) return;
      const value = Math.round(current);
      if (value === publishedInset) return;
      publishedInset = value;
      root.style.setProperty("--vv-height", `${value}px`);
    };

    /** Curve progress at `now`. 0 until the first frame, since the CSS
     *  transition on the simulated keyboard also starts moving on frame two. */
    const progress = (now: number) => {
      if (!animating) return 1;
      if (!startedAt) return 0;
      return Math.min(Math.max((now - startedAt) / durationMs, 0), 1);
    };

    const tick = (now: number) => {
      if (!startedAt) startedAt = now;
      const p = progress(now);

      if (p >= 1) {
        current = target;
        animating = false;
        startedAt = 0;
        frame = 0;
        paintHeight();
        // One write for the overlays, after the motion is done. Doing this per
        // frame is what made the whole document restyle while animating.
        publishRootHeight();
        return;
      }

      current = from + (target - from) * easeAt(p);
      paintHeight();
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      if (frame || disposed) return;
      frame = requestAnimationFrame(tick);
    };

    const retarget = (next: number, now: number) => {
      if (Math.abs(next - target) < 0.01) return;

      const p = progress(now);

      if (animating && p < 1) {
        // Keep the same deadline and speed profile: shift the curve's origin so
        // it still passes through the current value, then swap the endpoint.
        // Re-basing the timer instead (from = current, startedAt = now) restarts
        // the ease from its fastest point, which reads as a burst per event.
        const e = easeAt(p);
        from = e > 0.999 ? current : (current - next * e) / (1 - e);
        target = next;
        return;
      }

      from = current;
      target = next;
      startedAt = 0;
      animating = true;
      start();
    };

    const read = () => {
      if (disposed) return;

      animate = !reduceMotion && isTouch;
      const next = viewport.height;

      if (!animate) {
        target = next;
        from = next;
        startedAt = 0;
        animating = false;
        current = next;
        paintHeight();
        publishRootHeight();
        return;
      }

      retarget(next, performance.now());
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
    read();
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
      if (usesInlineHeight) surface.style.removeProperty("height");
      else surface.style.removeProperty("--vv-height");
      if (surface !== root) root.style.removeProperty("--vv-height");
      root.style.removeProperty("--vv-top");
      publishedInset = -1;
    };
  }, [surfaceRef, durationMs]);
}
