import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

const SCROLL_AREA_VIEWPORT = "[data-radix-scroll-area-viewport]";

function isScrollContainer(element: HTMLElement) {
  const { overflowY } = window.getComputedStyle(element);
  return (
    overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay"
  );
}

/**
 * The container that actually scrolls the list: the Radix ScrollArea viewport
 * when the list is rendered inside one, otherwise the nearest overflow
 * container. Settings can live in a dialog or docked in the side panel, and
 * the virtualizer must not assume which one wraps it.
 */
export function findScrollContainer(
  list: HTMLElement | null,
): HTMLElement | null {
  if (!list) return null;
  const radixViewport = list.closest<HTMLElement>(SCROLL_AREA_VIEWPORT);
  if (radixViewport) return radixViewport;
  for (let node = list.parentElement; node; node = node.parentElement) {
    if (isScrollContainer(node)) return node;
  }
  return null;
}

/** How far the list starts from the top of its scroll container's content. */
export function listOffsetWithin(
  list: HTMLElement,
  container: HTMLElement,
): number {
  return (
    list.getBoundingClientRect().top -
    container.getBoundingClientRect().top +
    container.scrollTop
  );
}

/**
 * Virtualizes a list that scrolls with an ancestor rather than its own box.
 * Rows are positioned relative to the list, so the hook reports the list's
 * offset from the top of the scroll container as `scrollMargin`.
 */
export function useScrollVirtualizer({
  listRef,
  count,
  estimateSize,
  overscan,
}: {
  listRef: RefObject<HTMLElement | null>;
  count: number;
  estimateSize: (index: number) => number;
  overscan?: number;
}) {
  const [scrollMargin, setScrollMargin] = useState(0);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const hasList = count > 0;

  const getScrollElement = () => {
    const found = findScrollContainer(listRef.current);
    if (found) scrollContainerRef.current = found;
    return scrollContainerRef.current;
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!hasList || !list) return;

    const container = findScrollContainer(list);
    if (!container) return;
    scrollContainerRef.current = container;

    const measure = () => {
      const offset = listOffsetWithin(list, container);
      setScrollMargin((previous) =>
        Math.abs(previous - offset) < 1 ? previous : offset,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    const content = container.firstElementChild;
    if (content instanceof HTMLElement) observer.observe(content);
    return () => observer.disconnect();
  }, [hasList, listRef]);

  return useVirtualizer({
    count,
    getScrollElement,
    estimateSize,
    overscan,
    scrollMargin,
  });
}
