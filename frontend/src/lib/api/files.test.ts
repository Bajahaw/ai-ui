import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteFile,
  getFileBytes,
  getFileExtension,
  isDirectImage,
  isThumbnailable,
  isVectorImage,
  resetFileBytesCache,
  retainFileBytes,
  uploadFile,
  uploadFileThumbnail,
} from "./files";

function meta(id: string, name = `${id}.txt`) {
  return {
    id,
    name,
    type: "text/plain",
    size: 3,
    path: `/files/${id}`,
    content: "",
    createdAt: "",
  };
}

describe("file bytes cache", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetFileBytesCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockImplementation(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.startsWith("/api/files/") && !u.includes("upload") && !u.includes("delete")) {
        const id = u.slice("/api/files/".length);
        return {
          ok: true,
          json: async () => meta(id),
        };
      }
      if (u.startsWith("/api/files/delete/")) {
        return { ok: true };
      }
      if (u === "/api/files/upload") {
        return {
          ok: true,
          json: async () => meta("up1", "local.txt"),
        };
      }
      return {
        ok: true,
        arrayBuffer: async () =>
          new TextEncoder().encode(u).buffer as ArrayBuffer,
      };
    });
  });

  afterEach(() => {
    resetFileBytesCache();
    vi.unstubAllGlobals();
  });

  it("fetches bytes once and reuses the cached buffer", async () => {
    const first = await getFileBytes("a");
    const second = await getFileBytes("a");
    expect(first.data).toBe(second.data);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]) === "/files/a")).toHaveLength(
      1,
    );
  });

  it("drops bytes that are not retained", async () => {
    await getFileBytes("a");
    retainFileBytes(["b"]);
    fetchMock.mockClear();
    await getFileBytes("a");
    expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/files/a")).toBe(
      true,
    );
  });

  it("caches upload bytes so sandbox does not re-download", async () => {
    const local = new File(["hello"], "local.txt", { type: "text/plain" });
    await uploadFile(local);
    fetchMock.mockClear();
    const cached = await getFileBytes("up1");
    expect(new TextDecoder().decode(cached.data)).toBe("hello");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("evicts bytes on delete", async () => {
    await getFileBytes("a");
    await deleteFile("a");
    fetchMock.mockClear();
    await getFileBytes("a");
    expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/files/a")).toBe(
      true,
    );
  });
});

describe("derived file thumbnail uploads", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uploads an image against a file ID without uploading or modifying the source", async () => {
    const fetchMock = vi.fn(async () => ({ok: true}));
    vi.stubGlobal("fetch", fetchMock);
    const image = new Blob(["png"], {type: "image/png"});
    const controller = new AbortController();
    await uploadFileThumbnail("office/id", image, controller.signal);
    expect(fetchMock).toHaveBeenCalledWith("/api/files/office%2Fid/thumbnail", expect.objectContaining({
      method: "POST", credentials: "include", body: image, signal: controller.signal,
    }));
    expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toBeInstanceOf(Headers);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reports rejected thumbnail uploads", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ok: false})));
    await expect(uploadFileThumbnail("office", new Blob(["png"]))).rejects.toThrow("Failed to store");
  });

  it.each(["docx", "xlsx", "pptx"])("allows separately stored %s previews without changing legacy/PDF support", (extension) => {
    expect(isThumbnailable(`report.${extension}`)).toBe(true);
    expect(isThumbnailable("report.doc")).toBe(false);
    expect(isThumbnailable("report.pdf")).toBe(true);
    expect(isThumbnailable("photo.png")).toBe(true);
  });

  it("treats browser-rendered images as previewable even when the server skips them", () => {
    expect(isThumbnailable("logo.svg")).toBe(true);
    expect(isThumbnailable("logo.svg", "image/svg+xml")).toBe(true);
    expect(isThumbnailable("photo.avif", "image/avif")).toBe(true);
    expect(isThumbnailable("photo.heic", "image/heic")).toBe(true);
    expect(isThumbnailable("archive.zip", "application/zip")).toBe(false);
    expect(isThumbnailable("notes.txt", "text/plain")).toBe(false);
  });
});

describe("direct image rendering", () => {
  it.each([
    ["logo.svg", "image/svg+xml"],
    ["photo.avif", "image/avif"],
    ["photo.heic", "image/heic"],
    ["icon.ico", "image/x-icon"],
    ["vector.SVG", "application/octet-stream"],
  ])("renders %s from the original resource", (filename, mimeType) => {
    expect(isDirectImage(filename, mimeType)).toBe(true);
  });

  it.each([
    ["photo.png", "image/png"],
    ["scan.pdf", "application/pdf"],
    ["notes.txt", "text/plain"],
    ["archive.zip", ""],
  ])("keeps %s on the thumbnail path", (filename, mimeType) => {
    expect(isDirectImage(filename, mimeType)).toBe(false);
  });

  it("only treats SVG as a vector preview", () => {
    expect(isVectorImage("logo.svg")).toBe(true);
    expect(isVectorImage("logo", "image/svg+xml")).toBe(true);
    expect(isVectorImage("photo.avif", "image/avif")).toBe(false);
    expect(getFileExtension("archive.tar.gz")).toBe("gz");
  });
});
