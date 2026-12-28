import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conversation } from "./conversation";

const observers: MockResizeObserver[] = [];

class MockResizeObserver {
  targets = new Set<Element>();

  constructor(private callback: ResizeObserverCallback) {
    observers.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve(target: Element) {
    this.targets.delete(target);
  }

  disconnect() {
    this.targets.clear();
  }

  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  observers.length = 0;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(children: ReactNode) {
  await act(async () => {
    root.render(createElement(Conversation, null, children));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function sizeScroller(
  clientHeight: number,
  scrollHeight = 1000,
  scroller = container.querySelector<HTMLElement>('[role="log"]')!,
) {
  Object.defineProperty(scroller, "clientHeight", {
    configurable: true,
    value: clientHeight,
  });
  Object.defineProperty(scroller, "scrollHeight", {
    configurable: true,
    value: scrollHeight,
  });
}

function triggerObserversFor(target: Element) {
  for (const observer of observers) {
    if (observer.targets.has(target)) observer.trigger();
  }
}

describe("Conversation tail spacer", () => {
  it("sizes the spacer from the shrunken viewport after the message list replaces the welcome view", async () => {
    await render(
      createElement("div", { key: "welcome" }, "Welcome"),
    );
    sizeScroller(400);

    await render(
      createElement(
        "div",
        { key: "messages" },
        createElement("span", null, "Hello"),
        createElement("div", {
          "data-chat-tail": "",
          style: { minHeight: "350px" },
        }),
      ),
    );

    const tail = container.querySelector<HTMLElement>("[data-chat-tail]")!;
    expect(tail.style.minHeight).toBe("0px");
  });

  it("overwrites the fallback height when the spacer remounts at the same viewport height", async () => {
    const renderList = (withTail: boolean) =>
      render(
        createElement(
          "div",
          null,
          createElement("span", null, "Hello"),
          withTail
            ? createElement("div", {
                "data-chat-tail": "",
                style: { minHeight: "350px" },
              })
            : null,
        ),
      );

    await renderList(true);
    sizeScroller(400);
    for (const observer of observers) observer.trigger();
    expect(
      container.querySelector<HTMLElement>("[data-chat-tail]")!.style.minHeight,
    ).toBe("0px");

    await renderList(false);
    await renderList(true);
    // In the browser ResizeObserver reports the content growing again when the
    // new spacer mounts; jsdom needs the notification driven manually.
    for (const observer of observers) observer.trigger();

    expect(
      container.querySelector<HTMLElement>("[data-chat-tail]")!.style.minHeight,
    ).toBe("0px");
  });

  it("does not pin the view back to the bottom when a sibling mounts", async () => {
    await render(
      createElement(
        "div",
        null,
        createElement("span", null, "Hello"),
        createElement("div", {
          "data-chat-tail": "",
          style: { minHeight: "350px" },
        }),
      ),
    );
    sizeScroller(400);
    const scroller = container.querySelector<HTMLElement>('[role="log"]')!;
    scroller.scrollTop = 0;

    await act(async () => {
      scroller.dispatchEvent(new Event("scroll"));
    });

    await act(async () => {
      // Mimics ConversationScrollButton mounting as the user scrolls up.
      scroller.append(document.createElement("button"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(scroller.scrollTop).toBe(0);
  });

  it("keeps the scroll offset when content grows while streaming", async () => {
    await render(
      createElement(
        "div",
        null,
        createElement("span", null, "Hello"),
        createElement("div", {
          "data-chat-tail": "",
          style: { minHeight: "350px" },
        }),
      ),
    );
    const scroller = container.querySelector<HTMLElement>('[role="log"]')!;
    sizeScroller(400, 1000, scroller);

    // Reading the last screen of a conversation, within the at-bottom threshold.
    scroller.scrollTop = 600;
    await act(async () => {
      scroller.dispatchEvent(new Event("scroll"));
    });

    // A streaming chunk grows the message list.
    sizeScroller(400, 1400, scroller);
    await act(async () => {
      triggerObserversFor(scroller.firstElementChild!);
    });

    expect(scroller.scrollTop).toBe(600);
  });

  it("pins to the bottom when the viewport resizes above the keyboard", async () => {
    await render(
      createElement(
        "div",
        null,
        createElement("span", null, "Hello"),
        createElement("div", {
          "data-chat-tail": "",
          style: { minHeight: "350px" },
        }),
      ),
    );
    const scroller = container.querySelector<HTMLElement>('[role="log"]')!;
    sizeScroller(400, 1000, scroller);

    scroller.scrollTop = 600;
    await act(async () => {
      scroller.dispatchEvent(new Event("scroll"));
    });

    sizeScroller(300, 1000, scroller);
    await act(async () => {
      triggerObserversFor(scroller);
    });

    expect(scroller.scrollTop).toBe(1000);
  });
});
