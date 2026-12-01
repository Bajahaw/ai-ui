import { useState } from "react";
import type { ThumbnailFile } from "@/lib/document-rendering/office-thumbnail";
import { getPreviewKind } from "@/lib/document-preview";
import {
  fileResourceUrl,
  fileThumbnailUrl,
  isDirectImage,
  isVectorImage,
} from "@/lib/api/files";
import { cn } from "@/lib/utils";
import { FileTypeGlyph } from "./file-type-glyph";
import { OfficeThumbnail } from "./office-thumbnail";

interface FileThumbProps {
  /** Server thumbnail URL. Omit to derive it from `file`. */
  src?: string;
  alt: string;
  className?: string;
  file?: ThumbnailFile;
  /** Used when there is no `file`, e.g. legacy attachments. */
  name?: string;
  mimeType?: string;
  fallback?: "page" | "icon";
  fallbackClassName?: string;
}

/**
 * Picks the cheapest usable preview: direct browser rendering for vector and
 * un-rasterized images, the stored/generated JPEG for photos and PDFs, a
 * client render for Office files, and a typed glyph for everything else.
 */
export function FileThumb({
  src,
  alt,
  className,
  file,
  name,
  mimeType,
  fallback = "page",
  fallbackClassName,
}: FileThumbProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const filename = file?.name ?? name ?? alt;
  const type = file?.type || mimeType;
  const kind = getPreviewKind("/thumbnail", {
    filename,
    mimeType: type,
  });

  if (file && (kind === "docx" || kind === "xlsx" || kind === "pptx"))
    return (
      <OfficeThumbnail
        key={`${file.id}:${file.path}`}
        file={file}
        alt={alt}
        className={className}
        fallback={fallback}
        fallbackClassName={fallbackClassName}
      />
    );

  let resolved = "";
  if (isDirectImage(filename, type) && file)
    resolved = fileResourceUrl(file.path);
  else if (kind === "pdf" || kind === "image")
    resolved = src || (file ? fileThumbnailUrl(file.path) : "");

  if (!resolved || failedSrc === resolved) {
    return (
      <FileTypeGlyph
        name={filename}
        mimeType={type}
        variant={fallback}
        className={fallbackClassName}
      />
    );
  }

  const image = (
    <img
      src={resolved}
      alt={alt}
      className={cn(
        "size-full",
        // Document pages are portrait, so let them crop from the top instead of
        // letterboxing against the wider card frame.
        kind === "pdf"
          ? "object-cover object-top"
          : isVectorImage(filename, type)
            ? "object-contain"
            : "object-cover",
        className,
      )}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(resolved)}
    />
  );

  // Vectors are often transparent and assume a light page, so keep the matte
  // stable across themes instead of compositing them onto the dark surface.
  if (isVectorImage(filename, type))
    return (
      <span className="flex size-full items-center justify-center overflow-hidden p-[4%]">
        <span className="flex size-full items-center justify-center overflow-hidden rounded-md bg-white p-[7%] ring-1 ring-inset ring-black/5">
          {image}
        </span>
      </span>
    );

  return image;
}
