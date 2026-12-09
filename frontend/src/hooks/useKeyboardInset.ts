import { useEffect, type RefObject } from "react";

type KeyboardInsetOptions = {
  /** Length of the shrink/grow animation in milliseconds. */
  durationMs?: number;
};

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

/**
 * The composer owns the animated keyboard inset. Focusing it before the
 * browser's default tap handling keeps Chrome from panning the visual viewport
 * to reveal it, which fights the inset and reads as a bounce on the first tap
 * after a navigation. Other fields (dialogs, login, search) keep native focus
 * handling — hijacking those broke typing.
 */
function isChatComposer(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.hasAttribute("data-chat-composer")
  );
}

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
let publishedTop = -1;

/**
 * Write the current viewport height and offset onto <html> for an overlay that
 * just mounted. Call from a layout effect in anything whose CSS reads them.
 */
export function syncKeyboardOverlay() {
  const value = Math.round(insetHeight);
  if (value > 0 && value !== publishedInset) {
    publishedInset = value;
    document.documentElement.style.setProperty("--vv-height", `${value}px`);
  }

  const top = Math.round(window.visualViewport?.offsetTop ?? 0);
  if (top !== publishedTop) {
    publishedTop = top;
    document.documentElement.style.setProperty("--vv-top", `${top}px`);
  }
}

/**
 * Animates the chat column to the visible viewport height above the keyboard,
 * and keeps the fixed app shell on the visual viewport's origin.
 *
 * Per-frame motion is written as an inline `height` on `surfaceRef`, never as an
 * inherited custom property. Changing one of those marks every descendant dirty,
 * so the whole message list restyles on every frame; a trace showed 24ms of
 * style recalc per 53ms frame from exactly that.
 *
 * With `interactive-widget=resizes-visual` the layout viewport no longer moves,
 * so the browser can pan the visual viewport to reveal a focused field, which
 * leaves the composer stranded above a gap. A translate on the shell cancels
 * that pan. Pinch zoom is not compensated: the browser scales the layout
 * itself, and the column stays at the layout height while zoomed.
 *
 * `--vv-height` is published on <html> only when the shrink settles and only
 * while a side panel or dialog is mounted. It is an inherited property, so each
 * write restyles the whole document; those overlays are not visible while the
 * chat animates and nothing else reads it. `--vv-top` is published for dialogs
 * only (they are portalled outside the translated shell).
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
    // The fixed app shell is laid out from the layout viewport's origin, but
    // when the browser pans the visual viewport to reveal a focused field the
    // visible area starts further down/right. Shifting the shell keeps it
    // aligned with what is actually on screen. Everything that reads
    // --vv-height/--vv-top lives inside the shell except dialogs, which are
    // portalled to <body>.
    const shell =
      surface === root
        ? null
        : ((surface.closest(".app-shell") as HTMLElement | null) ?? surface);

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isTouch =
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches) ||
      navigator.maxTouchPoints > 0;

    // Where the keyboard height comes from. The animation below is shared; only
    // the signal differs, and the source is exposed on <html> for debugging.
    const virtualKeyboard = (navigator as any).virtualKeyboard;
    const nativeBridge = (window as any).AndroidKeyboard;
    const nativeAvailable =
      isTouch &&
      nativeBridge &&
      typeof nativeBridge.available === "function" &&
      nativeBridge.available();
    const virtualAvailable =
      isTouch &&
      virtualKeyboard &&
      window.isSecureContext &&
      "overlaysContent" in virtualKeyboard;
    const source: "native" | "virtualKeyboard" | "visualViewport" =
      nativeAvailable
        ? "native"
        : virtualAvailable
          ? "virtualKeyboard"
          : "visualViewport";
    const overlayMode = source !== "visualViewport";
    root.dataset.keyboardSource = source;

    // Keyboard height above the layout viewport, in CSS px. Only used by the
    // overlay sources; the visualViewport fallback derives it from the viewport.
    let keyboardInset = 0;
    const cleanups: Array<() => void> = [];

    // Pinch zoom is left to the browser: the whole layout is scaled and panned
    // natively, so the column must stay at the full layout height or the
    // un-scaled part below it shows as a gap. The visual viewport height is
    // only ours to follow while the page is at 1x on a touch device (the
    // on-screen keyboard). Desktop browsers resize the layout viewport for
    // page zoom, and some do not refresh visualViewport metrics for it.
    const isZoomed = () => Math.abs(viewport.scale - 1) > 0.01;
    const layoutHeight = () => root.clientHeight || viewport.height;
    let lastLayout = layoutHeight();
    const targetHeight = () => {
      // Overlay sources: the keyboard sits on top of a full-height layout, so
      // the column is the layout height minus the inset. Nothing native moves.
      if (overlayMode) return Math.max(0, lastLayout - keyboardInset);
      return isZoomed() || !isTouch ? lastLayout : viewport.height;
    };

    let current = targetHeight();
    let target = current;
    // Value the current ease started from. On retargets this is adjusted so the
    // curve continues from `current` without restarting its velocity.
    let from = current;
    let startedAt = 0;
    // A tween is pending or running. `startedAt` stays 0 until the first frame.
    let animating = false;
    let paintedHeight = -1;
    let paintedLeft = -1;
    let paintedTop = -1;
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

    /** Move the fixed shell so its origin meets the visual viewport's. */
    const paintViewportOffset = () => {
      // Overlay mode keeps the layout still; there is no browser pan to cancel.
      if (!shell || overlayMode) return;
      // While zoomed the browser owns the geometry; translating here would pin
      // the content to the visual viewport and cancel native panning.
      const zoomed = isZoomed();
      const left = zoomed ? 0 : viewport.offsetLeft;
      const top = zoomed ? 0 : viewport.offsetTop;
      if (left === paintedLeft && top === paintedTop) return;
      paintedLeft = left;
      paintedTop = top;
      if (left === 0 && top === 0) {
        shell.style.removeProperty("transform");
      } else {
        shell.style.setProperty("transform", `translate3d(${left}px, ${top}px, 0)`);
      }
    };

    const publishRootTop = () => {
      // Dialogs are portalled to <body>, outside the shifted shell, so they
      // need the offset as a variable. The side panel lives inside the shell
      // and must not read it (it would be shifted twice). --vv-top is inherited,
      // so only write it while a dialog is mounted.
      if (!document.querySelector("[data-slot='dialog-content']")) return;
      const value = Math.round(viewport.offsetTop);
      if (value === publishedTop) return;
      publishedTop = value;
      root.style.setProperty("--vv-top", `${value}px`);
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

      // The browser can pan/zoom the visual viewport at any time, whether or
      // not the height is changing; keep the shell pinned to it first.
      paintViewportOffset();
      publishRootTop();

      lastLayout = layoutHeight();
      animate = !reduceMotion && isTouch;
      const next = targetHeight();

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
      if (!isChatComposer(element)) return;
      if (document.activeElement === element) return;
      // Focus inside the same gesture, without letting the browser scroll to the
      // field. The keyboard still opens; the inset animates the shrink.
      event.preventDefault();
      element.focus({ preventScroll: true });
    };

    // Attach the chosen source. The animation loop below is the same for all of
    // them; these callbacks only feed `keyboardInset` and ask for a new frame.
    if (source === "virtualKeyboard") {
      try {
        virtualKeyboard.overlaysContent = true;
      } catch {
        /* unsupported; the inset stays 0 */
      }
      const onGeometry = () => {
        const height = virtualKeyboard.boundingRect?.height;
        keyboardInset = typeof height === "number" ? Math.max(0, height) : 0;
        read();
      };
      virtualKeyboard.addEventListener("geometrychange", onGeometry);
      cleanups.push(() => {
        virtualKeyboard.removeEventListener("geometrychange", onGeometry);
        try {
          virtualKeyboard.overlaysContent = false;
        } catch {
          /* ignore */
        }
      });
      const initial = virtualKeyboard.boundingRect?.height;
      keyboardInset = typeof initial === "number" ? Math.max(0, initial) : 0;
    } else if (source === "native") {
      (window as any).__aiuiKeyboardInset = (px: number) => {
        keyboardInset = Number.isFinite(px) ? Math.max(0, px) : 0;
        read();
      };
      cleanups.push(() => {
        delete (window as any).__aiuiKeyboardInset;
      });
      if (typeof nativeBridge.currentInset === "function") {
        const initial = Number(nativeBridge.currentInset());
        keyboardInset = Number.isFinite(initial) ? Math.max(0, initial) : 0;
      }
    }

    paintHeight();
    paintViewportOffset();
    publishRootHeight();
    publishRootTop();
    read();
    viewport.addEventListener("resize", read, { passive: true });
    viewport.addEventListener("scroll", read, { passive: true });
    // Page zoom and window resizes do not always fire a visualViewport resize
    // (desktop browsers in particular), and the panel height is written in px.
    window.addEventListener("resize", read);
    document.addEventListener("pointerdown", handlePointerDown, true);

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      cleanups.forEach((fn) => fn());
      viewport.removeEventListener("resize", read);
      viewport.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      if (usesInlineHeight) surface.style.removeProperty("height");
      else surface.style.removeProperty("--vv-height");
      shell?.style.removeProperty("transform");
      if (surface !== root) root.style.removeProperty("--vv-height");
      root.style.removeProperty("--vv-top");
      publishedInset = -1;
      publishedTop = -1;
    };
  }, [surfaceRef, durationMs]);
}
