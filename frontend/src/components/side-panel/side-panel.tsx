import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { syncKeyboardOverlay } from "@/hooks/useKeyboardInset";
import { PanelDismissContext } from "./use-panel-dismiss";
import { useSheetSwipeDismiss } from "./use-sheet-swipe";
import "./side-panel.css";

const desktopQuery = "(min-width: 1024px)";

function subscribeToViewport(callback: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function isDesktop() {
  return window.matchMedia(desktopQuery).matches;
}

interface SidePanelProps {
  /** Accessible name for the panel. */
  title: string;
  onDismiss: () => void;
  /** Focus target after the mobile sheet closes. */
  restoreFocus?: () => void;
  /** Wider rail for grid and list workspaces. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * The right-hand rail: a docked aside on desktop and a full-height sheet on
 * smaller screens. Panels own their headers; the shell owns Escape, focus and
 * the dismiss stack.
 *
 * The mobile sheet is a plain fixed layer rather than a modal dialog. Radix's
 * modal dialog installs a touch-scroll lock that can swallow drag gestures in
 * nested scrollers on phones; the layer below keeps native scrolling intact.
 */
export function SidePanel({
  title,
  onDismiss,
  restoreFocus,
  wide,
  children,
}: SidePanelProps) {
  const desktop = useSyncExternalStore(
    subscribeToViewport,
    isDesktop,
    () => false,
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const interceptorRef = useRef<(() => boolean) | null>(null);

  // The sheet is sized from --vv-height; publish the live value on mount so it
  // cannot pick up a stale one from an earlier keyboard transition.
  useLayoutEffect(() => {
    syncKeyboardOverlay();
  }, []);

  const registerDismissInterceptor = useCallback(
    (interceptor: (() => boolean) | null) => {
      interceptorRef.current = interceptor;
    },
    [],
  );
  const requestDismiss = useCallback(() => {
    if (interceptorRef.current?.()) return false;
    onDismiss();
    return true;
  }, [onDismiss]);
  const canDismiss = useCallback(() => interceptorRef.current === null, []);

  useSheetSwipeDismiss(panelRef, {
    enabled: !desktop,
    onDismiss: requestDismiss,
    canDismiss,
    backdropRef,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Menus and dialogs nested in the panel handle their own Escape first.
      // They render in portals, so they are never contained by the panel.
      const nested = window.document.querySelector(
        '[role="alertdialog"], [role="dialog"][data-state="open"], [role="menu"][data-state="open"]',
      );
      if (nested && !panelRef.current?.contains(nested)) return;
      event.preventDefault();
      requestDismiss();
    };
    window.document.addEventListener("keydown", onKeyDown);
    return () => window.document.removeEventListener("keydown", onKeyDown);
  }, [requestDismiss]);

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, [desktop]);

  // The mobile sheet is unmounted on close, so restore focus from cleanup.
  useEffect(() => {
    if (desktop) return;
    return () => restoreFocus?.();
  }, [desktop, restoreFocus]);

  const value = useMemo(
    () => ({ requestDismiss, registerDismissInterceptor }),
    [requestDismiss, registerDismissInterceptor],
  );

  if (desktop) {
    return (
      <aside
        ref={panelRef}
        tabIndex={-1}
        aria-label={title}
        className={cn(
          "side-panel flex min-h-0 shrink-0 flex-col border-l bg-background outline-none",
          wide && "side-panel--wide",
        )}
      >
        <PanelDismissContext.Provider value={value}>
          {children}
        </PanelDismissContext.Provider>
      </aside>
    );
  }

  return (
    <div className="keyboard-aware-overlay fixed inset-0 z-50">
      <div
        ref={backdropRef}
        className="side-panel-backdrop absolute inset-0 bg-black/50"
        data-state="open"
        aria-hidden="true"
        onClick={requestDismiss}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        aria-labelledby={titleId}
        data-state="open"
        tabIndex={-1}
        className="side-panel-sheet absolute inset-x-0 bottom-0 flex min-h-0 flex-col overflow-hidden rounded-t-3xl border bg-background shadow-xl outline-none"
        onTouchStart={(event) => event.stopPropagation()}
        onTouchEnd={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="sr-only">
          {title}
        </h2>
        <div
          className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-muted-foreground/30"
          aria-hidden="true"
        />
        <PanelDismissContext.Provider value={value}>
          {children}
        </PanelDismissContext.Provider>
      </div>
    </div>
  );
}
