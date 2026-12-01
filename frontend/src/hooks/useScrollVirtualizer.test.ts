import { afterEach, describe, expect, it, vi } from "vitest";
import { findScrollContainer, listOffsetWithin } from "./useScrollVirtualizer";

function el(html: string): HTMLElement {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("findScrollContainer", () => {
  it("finds a plain overflow container above the list", () => {
    const root = el(`
      <div id="scroller" style="overflow-y: auto">
        <div class="content">
          <div class="section"><div id="list"></div></div>
        </div>
      </div>
    `);
    document.body.append(root);
    const list = root.querySelector<HTMLElement>("#list")!;
    expect(findScrollContainer(list)).toBe(root);
  });

  it("prefers the Radix ScrollArea viewport even before computed styles settle", () => {
    const root = el(`
      <div id="outer" style="overflow-y: auto">
        <div data-radix-scroll-area-viewport style="overflow-y: visible">
          <div><div id="list"></div></div>
        </div>
      </div>
    `);
    document.body.append(root);
    const list = root.querySelector<HTMLElement>("#list")!;
    expect(findScrollContainer(list)?.hasAttribute("data-radix-scroll-area-viewport")).toBe(
      true,
    );
  });

  it("returns null when nothing scrolls the list", () => {
    const root = el(`<div><div id="list"></div></div>`);
    document.body.append(root);
    const list = root.querySelector<HTMLElement>("#list")!;
    expect(findScrollContainer(list)).toBeNull();
  });
});

describe("listOffsetWithin", () => {
  it("includes the current scroll position so the offset stays stable", () => {
    const container = el(`<div></div>`);
    const list = el(`<div></div>`);
    document.body.append(container, list);

    vi.spyOn(container, "getBoundingClientRect").mockReturnValue({
      top: 100,
    } as DOMRect);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue({
      top: 900,
    } as DOMRect);
    container.scrollTop = 300;

    expect(listOffsetWithin(list, container)).toBe(1100);
  });
});
