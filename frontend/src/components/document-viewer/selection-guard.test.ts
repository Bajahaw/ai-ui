import { afterEach, describe, expect, it } from "vitest";
import { guardOfficeSelection } from "./selection-guard";

let hosts: HTMLElement[] = [];

afterEach(() => {
  for (const host of hosts) host.remove();
  hosts = [];
});

function mountHost() {
  const host = document.createElement("div");
  document.body.append(host);
  hosts.push(host);
  return host;
}

/** Mimics the library: a positioned page wrapper around a text overlay. */
function addPage(host: HTMLElement) {
  const page = document.createElement("div");
  page.style.position = "relative";
  const surface = document.createElement("div");
  surface.setAttribute("data-overlay", "text");
  const run = document.createElement("span");
  run.setAttribute("data-ooxml-selection-run", "docx");
  run.textContent = "first run";
  surface.append(run);
  page.append(surface);
  host.append(page);
  return { page, surface };
}

function guardOf(page: HTMLElement) {
  return page.querySelector<HTMLElement>(".selection-end");
}

describe("Office selection guard", () => {
  it("guards existing pages and follows the pointer", () => {
    const host = mountHost();
    const { page, surface } = addPage(host);
    const stop = guardOfficeSelection(host);

    expect(guardOf(page)).not.toBeNull();
    // The library disables pointer events on the surface; a drag from a margin
    // must still start a selection in it.
    expect(surface.style.pointerEvents).toBe("auto");

    host.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 }),
    );
    expect(guardOf(page)!.classList.contains("selecting")).toBe(true);

    document.dispatchEvent(new Event("pointerup"));
    expect(guardOf(page)!.classList.contains("selecting")).toBe(false);

    stop();
    expect(guardOf(page)).toBeNull();
  });

  it("decorates pages the viewer renders later", async () => {
    const host = mountHost();
    guardOfficeSelection(host);

    const { page } = addPage(host);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(guardOf(page)).not.toBeNull();
  });
});
