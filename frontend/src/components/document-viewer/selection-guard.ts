/**
 * pdf.js's TextLayerBuilder installs an "end of content" guard around the text
 * layer so Chromium keeps a drag selection anchored to the text it started in.
 * Neither the bare pdf.js TextLayer nor the canvas-backed Office renderers
 * create it, which shows up as the highlight blinking or jumping while you
 * drag over a page.
 *
 * The Office surface is a transparent overlay of run-sized spans over the
 * canvas. Its pages are created, replaced and recycled by the library, so the
 * guard is attached to each page wrapper as it appears.
 *
 * The library also gives the surface `pointer-events: none` and lets only the
 * runs take the pointer, so a drag that starts in a margin or a gap does
 * nothing. The surface is switched back on so the selection can start from the
 * nearest run, the way it does on a web page.
 */
const SURFACE_SELECTOR = '[data-overlay="text"]';

type PageGuard = {
  page: HTMLElement;
  surfaces: Set<HTMLElement>;
  guard: HTMLElement;
};

export function guardOfficeSelection(host: HTMLElement): () => void {
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  const pageGuards: PageGuard[] = [];
  const byPage = new Map<HTMLElement, PageGuard>();
  let pointerDown = false;
  let disposed = false;

  const decorate = () => {
    for (let index = pageGuards.length - 1; index >= 0; index -= 1) {
      const entry = pageGuards[index];
      if (entry.guard.isConnected) {
        for (const surface of entry.surfaces) {
          if (!surface.isConnected) entry.surfaces.delete(surface);
        }
      } else {
        pageGuards.splice(index, 1);
        byPage.delete(entry.page);
      }
    }
    for (const surface of host.querySelectorAll<HTMLElement>(SURFACE_SELECTOR)) {
      const page = surface.parentElement;
      if (!page) continue;
      // Overrides the library's inline `pointer-events: none` for the overlay.
      surface.style.pointerEvents = "auto";
      let entry = byPage.get(page);
      if (!entry) {
        const guard = doc.createElement("div");
        guard.className = "selection-end";
        page.append(guard);
        entry = { page, surfaces: new Set(), guard };
        byPage.set(page, entry);
        pageGuards.push(entry);
      }
      entry.surfaces.add(surface);
    }
  };

  const setSelecting = (active: (entry: PageGuard) => boolean) => {
    for (const entry of pageGuards) {
      entry.guard.classList.toggle("selecting", active(entry));
    }
  };

  const updateFromSelection = () => {
    const selection = doc.getSelection();
    if (!selection || selection.rangeCount === 0) {
      setSelecting(() => false);
      return;
    }
    setSelecting((entry) => {
      for (
        let rangeIndex = 0;
        rangeIndex < selection.rangeCount;
        rangeIndex += 1
      ) {
        const range = selection.getRangeAt(rangeIndex);
        // While the pointer is down the range can still be collapsed; pdf.js
        // treats that as active so the guard does not drop on the first frame.
        if (range.collapsed && !pointerDown) continue;
        for (const surface of entry.surfaces) {
          if (range.intersectsNode(surface)) return true;
        }
      }
      return false;
    });
  };

  const onPointerDown = (event: PointerEvent) => {
    pointerDown = true;
    const x = event.clientX;
    const y = event.clientY;
    setSelecting((entry) => {
      const rect = entry.page.getBoundingClientRect();
      return (
        x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
      );
    });
  };

  const onPointerUp = () => {
    pointerDown = false;
    setSelecting(() => false);
  };

  decorate();
  const observer = new MutationObserver(decorate);
  observer.observe(host, { childList: true, subtree: true });
  host.addEventListener("pointerdown", onPointerDown);
  doc.addEventListener("selectionchange", updateFromSelection);
  doc.addEventListener("pointerup", onPointerUp);
  win.addEventListener("blur", onPointerUp);

  return () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    host.removeEventListener("pointerdown", onPointerDown);
    doc.removeEventListener("selectionchange", updateFromSelection);
    doc.removeEventListener("pointerup", onPointerUp);
    win.removeEventListener("blur", onPointerUp);
    for (const { guard } of pageGuards) guard.remove();
    pageGuards.length = 0;
    byPage.clear();
  };
}
