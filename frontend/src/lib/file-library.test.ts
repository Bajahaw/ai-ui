import { describe, expect, it } from "vitest";
import type { File as ApiFile } from "@/lib/api/types";
import {
  categoryCounts,
  fileCategory,
  filterFiles,
  sortFiles,
  toDocumentPreview,
} from "@/lib/file-library";

const makeFile = (overrides: Partial<ApiFile>): ApiFile => ({
  id: "file-1",
  name: "report.pdf",
  type: "application/pdf",
  size: 1024,
  path: "data/resources/file-1.pdf",
  content: "",
  createdAt: "2026-01-01T00:00:00Z",
  ...overrides,
});

describe("fileCategory", () => {
  it("groups files by their family", () => {
    expect(fileCategory(makeFile({}))).toBe("pdfs");
    expect(
      fileCategory(makeFile({ name: "photo.png", type: "image/png" })),
    ).toBe("images");
    expect(
      fileCategory(makeFile({ name: "notes.md", type: "text/markdown" })),
    ).toBe("text");
    expect(
      fileCategory(makeFile({ name: "archive.zip", type: "application/zip" })),
    ).toBe("other");
    expect(
      fileCategory(
        makeFile({ name: "legacy.doc", type: "application/msword" }),
      ),
    ).toBe("documents");
    expect(
      fileCategory(
        makeFile({
          name: "budget.xlsx",
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
      ),
    ).toBe("spreadsheets");
    expect(
      fileCategory(
        makeFile({
          name: "deck.pptx",
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }),
      ),
    ).toBe("presentations");
    expect(
      fileCategory(makeFile({ name: "book.epub", type: "application/epub+zip" })),
    ).toBe("documents");
  });

  it("treats opaque uploads by extension", () => {
    expect(
      fileCategory(
        makeFile({
          name: "data.csv",
          type: "application/octet-stream",
        }),
      ),
    ).toBe("spreadsheets");
  });
});

describe("sortFiles", () => {
  const older = makeFile({ id: "a", name: "zebra.txt", size: 10 });
  const newer = makeFile({
    id: "b",
    name: "alpha.txt",
    size: 500,
    uploadedAt: "2026-02-01T00:00:00Z",
  });

  it("sorts newest first by default", () => {
    expect(sortFiles([older, newer], "recent").map((f) => f.id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("sorts by name and size", () => {
    expect(sortFiles([older, newer], "name").map((f) => f.id)).toEqual([
      "b",
      "a",
    ]);
    expect(sortFiles([older, newer], "size").map((f) => f.id)).toEqual([
      "b",
      "a",
    ]);
  });
});

describe("filterFiles", () => {
  const files = [
    makeFile({ id: "pdf", name: "Quarterly Report.pdf" }),
    makeFile({
      id: "img",
      name: "photo.png",
      type: "image/png",
      content: "scanned receipt text",
    }),
    makeFile({ id: "md", name: "notes.md", type: "text/markdown" }),
  ];

  it("filters by category", () => {
    expect(filterFiles(files, { category: "images" }).map((f) => f.id)).toEqual(
      ["img"],
    );
    expect(filterFiles(files, { category: "text" }).map((f) => f.id)).toEqual([
      "md",
    ]);
  });

  it("matches names case-insensitively and ignores surrounding space", () => {
    expect(
      filterFiles(files, { query: "  quarterLY " }).map((f) => f.id),
    ).toEqual(["pdf"]);
  });

  it("can restrict to files with extracted text", () => {
    expect(
      filterFiles(files, { withTextOnly: true }).map((f) => f.id),
    ).toEqual(["img"]);
  });
});

describe("toDocumentPreview", () => {
  it("resolves the resource URL and renderer kind", () => {
    expect(toDocumentPreview(makeFile({ name: "notes.md", type: "text/plain" })))
      .toMatchObject({
        href: "/data/resources/file-1.pdf",
        filename: "notes.md",
        kind: "text",
      });
  });

  it("falls back to the unsupported renderer", () => {
    expect(
      toDocumentPreview(
        makeFile({ name: "bundle.zip", type: "application/zip" }),
      ).kind,
    ).toBe("unsupported");
  });
});

describe("categoryCounts", () => {
  it("counts every file once", () => {
    const counts = categoryCounts([
      makeFile({ id: "1" }),
      makeFile({ id: "2", name: "a.png", type: "image/png" }),
      makeFile({ id: "3", name: "b.md", type: "text/markdown" }),
      makeFile({ id: "4", name: "c.zip", type: "application/zip" }),
      makeFile({ id: "5", name: "d.xlsx", type: "application/octet-stream" }),
    ]);
    expect(counts).toEqual({
      all: 5,
      images: 1,
      documents: 0,
      spreadsheets: 1,
      presentations: 0,
      pdfs: 1,
      text: 1,
      other: 1,
    });
  });
});
