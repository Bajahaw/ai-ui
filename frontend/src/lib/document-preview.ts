export type OfficePreviewKind = "docx" | "xlsx" | "pptx";

/** Add new renderer kinds here as more document formats become previewable. */
export type DocumentPreview = {
  href: string;
  filename: string;
  /** Original upload name, separate from a generated link's display label. */
  downloadFilename?: string;
  /** Text already extracted for the file, so the text viewer can skip a fetch. */
  text?: string;
  kind: "pdf" | "image" | OfficePreviewKind | "text" | "unsupported";
};

const imageExtensions = /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico|apng)$/i;
const officeMimeTypes: Record<string, OfficePreviewKind> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "pptx",
};
const imageMimeTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/x-ms-bmp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/apng",
]);

/**
 * Plain-text formats worth rendering as source. `text/html` is deliberately
 * absent: active markup must not be treated as a harmless preview.
 */
const textMimeTypes = new Set([
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "text/csv",
  "text/tab-separated-values",
  "text/xml",
  "application/json",
  "application/ld+json",
  "application/xml",
  "application/yaml",
  "application/x-yaml",
  "application/toml",
  "application/javascript",
  "application/x-javascript",
  "application/typescript",
  "application/sql",
  "application/graphql",
  "application/x-sh",
]);

const textExtensions =
  /\.(txt|text|md|markdown|mdx|rst|log|json|jsonl|ndjson|csv|tsv|xml|yaml|yml|toml|ini|cfg|conf|env|properties|css|scss|less|js|mjs|cjs|jsx|ts|tsx|vue|svelte|go|py|rb|rs|java|kt|kts|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|fish|ps1|sql|graphql|gql|lua|pl|r|swift|dart|ex|exs|erl|hs|clj)$/i;

export function fileLinkName(href: string): string {
  try {
    const pathname = new URL(href, "http://localhost").pathname;
    return decodeURIComponent(pathname.split("/").pop() || "Document");
  } catch {
    return "Document";
  }
}

export function getPreviewKind(
  href: string,
  metadata: { filename?: string; mimeType?: string } = {},
): Exclude<DocumentPreview["kind"], "unsupported"> | null {
  try {
    const url = new URL(href, "http://localhost");
    if (!["http:", "https:"].includes(url.protocol)) return null;
    const mimeType = metadata.mimeType?.split(";")[0].trim().toLowerCase();
    if (mimeType === "application/pdf") return "pdf";
    if (mimeType && imageMimeTypes.has(mimeType)) return "image";
    if (mimeType && Object.hasOwn(officeMimeTypes, mimeType))
      return officeMimeTypes[mimeType];
    if (mimeType && textMimeTypes.has(mimeType)) return "text";
    // Specific MIME types take precedence over misleading extensions. Generic
    // upload MIME types still allow detection using the original filename.
    if (
      mimeType &&
      ![
        "application/octet-stream",
        "binary/octet-stream",
        "image/unknown",
      ].includes(mimeType)
    )
      return null;
    const name = metadata.filename || decodeURIComponent(url.pathname);
    if (/\.pdf$/i.test(name)) return "pdf";
    const officeExtension = name.match(/\.(docx|xlsx|pptx)$/i)?.[1];
    if (officeExtension)
      return officeExtension.toLowerCase() as OfficePreviewKind;
    if (imageExtensions.test(name)) return "image";
    return textExtensions.test(name) ? "text" : null;
  } catch {
    return null;
  }
}

export function getPreviewLabel(document: DocumentPreview): string {
  if (document.kind === "pdf") return "PDF";
  if (["docx", "xlsx", "pptx"].includes(document.kind))
    return document.kind.toUpperCase();
  const extension = document.filename.match(/\.([a-z0-9]{1,10})$/i)?.[1];
  if (extension) return extension.toUpperCase();
  if (document.kind === "image") return "Image";
  return document.kind === "text" ? "Text" : "File";
}
