import { describe, expect, it } from "vitest";
import { fileExtension, fileFamily, fileTypeInfo } from "./file-type";

describe("file type families", () => {
  it.each([
    ["report.pdf", undefined, "pdf", "PDF"],
    ["Report.DOCX", undefined, "word", "DOCX"],
    ["budget.xlsx", undefined, "sheet", "XLSX"],
    ["export.csv", undefined, "sheet", "CSV"],
    ["deck.pptx", undefined, "slides", "PPTX"],
    ["photo.svg", undefined, "image", "SVG"],
    ["clip.mp4", undefined, "video", "MP4"],
    ["bundle.zip", undefined, "archive", "ZIP"],
    ["main.ts", undefined, "code", "TS"],
    ["config.yaml", undefined, "code", "YAML"],
    ["notes.md", undefined, "text", "MD"],
    ["archive.tar?download=1", undefined, "archive", "TAR"],
  ])("classifies %s", (filename, mimeType, family, extension) => {
    const type = fileTypeInfo(filename, mimeType);
    expect(type.family).toBe(family);
    expect(type.extension).toBe(extension);
  });

  it("falls back to the MIME type when there is no usable extension", () => {
    expect(fileFamily("upload-123", "application/pdf")).toBe("pdf");
    expect(fileFamily("upload-123", "IMAGE/PNG; charset=binary")).toBe("image");
    expect(fileFamily("upload-123", "application/vnd.ms-excel")).toBe("sheet");
    expect(fileFamily("upload-123", "text/html")).toBe("code");
    expect(fileFamily("upload-123", "audio/mpeg")).toBe("audio");
    expect(fileFamily("upload-123", "application/zip")).toBe("archive");
    expect(fileTypeInfo("upload-123", "image/png").extension).toBe("IMG");
  });

  it("keeps an unknown extension visible instead of hiding the type", () => {
    const type = fileTypeInfo("model.xyz");
    expect(type.family).toBe("other");
    expect(type.extension).toBe("XYZ");
    expect(type.label).toBe("File");
    expect(fileExtension("no-extension")).toBe("");
    expect(fileExtension("VERY-LONG-EXT.abcdefghijkl")).toBe("ABCDEFGHIJKL");
    expect(fileTypeInfo("VERY-LONG-EXT.abcdefghijkl").extension).toBe(
      "ABCDE",
    );
  });

  it("gives every family a distinct tone and surface", () => {
    const tones = ["report.pdf", "report.docx", "report.xlsx", "report.pptx"]
      .map((name) => fileTypeInfo(name).tone);
    expect(new Set(tones).size).toBe(tones.length);
    expect(fileTypeInfo("report.pdf").surface).toContain("bg-red-500/10");
  });
});
