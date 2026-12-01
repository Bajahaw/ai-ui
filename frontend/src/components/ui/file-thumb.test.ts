import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileThumb } from "./file-thumb";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(
  name: string,
  type: string,
  path = `data/resources/${name}`,
) {
  await act(async () =>
    root.render(
      createElement(FileThumb, {
        file: { id: name, name, type, path },
        alt: name,
      }),
    ),
  );
}

describe("FileThumb preview selection", () => {
  it("renders SVGs from the original resource instead of a generated JPEG", async () => {
    await render("logo.svg", "image/svg+xml");
    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/data/resources/logo.svg");
    expect(image?.className).toContain("object-contain");
    expect(container.textContent).not.toContain("SVG");
  });

  it("uses the stored thumbnail for raster images and PDFs", async () => {
    await render("photo.png", "image/png");
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/data/resources/thumbs/photo.jpg",
    );

    await render("report.pdf", "application/pdf");
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/data/resources/thumbs/report.jpg",
    );
    expect(container.querySelector("img")?.className).toContain("object-cover");
  });

  it("shows a typed mark for formats with no renderable preview", async () => {
    await render("assets.zip", "application/zip");
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("ZIP");
  });

  it("falls back to the typed mark when a thumbnail fails to load", async () => {
    await render("photo.png", "image/png");
    const image = container.querySelector("img")!;
    await act(async () => image.dispatchEvent(new Event("error")));
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("PNG");
  });
});
