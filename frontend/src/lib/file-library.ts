import { fileResourceUrl } from "@/lib/api/files";
import type { File as ApiFile } from "@/lib/api/types";
import { fileFamily } from "@/lib/file-type";
import { getPreviewKind, type DocumentPreview } from "@/lib/document-preview";

export type LibraryCategory =
  | "all"
  | "images"
  | "documents"
  | "spreadsheets"
  | "presentations"
  | "pdfs"
  | "text"
  | "other";

export const LIBRARY_CATEGORIES: { id: LibraryCategory; label: string }[] = [
  { id: "all", label: "All files" },
  { id: "images", label: "Images" },
  { id: "documents", label: "Documents" },
  { id: "spreadsheets", label: "Spreadsheets" },
  { id: "presentations", label: "Presentations" },
  { id: "pdfs", label: "PDFs" },
  { id: "text", label: "Text & code" },
  { id: "other", label: "Other" },
];

export type LibrarySort = "recent" | "oldest" | "name" | "size";

export const LIBRARY_SORTS: { id: LibrarySort; label: string }[] = [
  { id: "recent", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "name", label: "Name (A–Z)" },
  { id: "size", label: "Largest first" },
];

/** Timestamp used for sorting and display, preferring the upload time. */
export function fileTimestamp(file: ApiFile): number {
  return new Date(file.uploadedAt || file.createdAt).getTime() || 0;
}

export function toDocumentPreview(file: ApiFile): DocumentPreview {
  const href = fileResourceUrl(file.path);
  return {
    href,
    filename: file.name,
    downloadFilename: file.name,
    text: file.content || undefined,
    kind:
      getPreviewKind(href, { filename: file.name, mimeType: file.type }) ??
      "unsupported",
  };
}

export function fileCategory(file: ApiFile): Exclude<LibraryCategory, "all"> {
  const family = fileFamily(file.name, file.type);
  switch (family) {
    case "image":
      return "images";
    case "word":
      return "documents";
    case "sheet":
      return "spreadsheets";
    case "slides":
      return "presentations";
    case "pdf":
      return "pdfs";
    case "text":
    case "code":
      return "text";
    default:
      // EPUBs are documents even though the generic type table has no entry.
      return /\.epub$/i.test(file.name) ? "documents" : "other";
  }
}

export function sortFiles(files: ApiFile[], sort: LibrarySort): ApiFile[] {
  const sorted = [...files];
  switch (sort) {
    case "oldest":
      return sorted.sort((a, b) => fileTimestamp(a) - fileTimestamp(b));
    case "name":
      return sorted.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
    case "size":
      return sorted.sort((a, b) => b.size - a.size);
    default:
      return sorted.sort((a, b) => fileTimestamp(b) - fileTimestamp(a));
  }
}

export function filterFiles(
  files: ApiFile[],
  {
    category = "all",
    query = "",
    withTextOnly = false,
  }: {
    category?: LibraryCategory;
    query?: string;
    withTextOnly?: boolean;
  } = {},
): ApiFile[] {
  const needle = query.trim().toLowerCase();
  return files.filter((file) => {
    if (category !== "all" && fileCategory(file) !== category) return false;
    if (withTextOnly && !file.content) return false;
    if (!needle) return true;
    return (
      file.name.toLowerCase().includes(needle) ||
      (file.type || "").toLowerCase().includes(needle)
    );
  });
}

/** Category totals for the filter menu, independent of the search box. */
export function categoryCounts(files: ApiFile[]): Record<LibraryCategory, number> {
  const counts: Record<LibraryCategory, number> = {
    all: files.length,
    images: 0,
    documents: 0,
    spreadsheets: 0,
    presentations: 0,
    pdfs: 0,
    text: 0,
    other: 0,
  };
  for (const file of files) counts[fileCategory(file)] += 1;
  return counts;
}
