import { fileTypeInfo } from "@/lib/file-type";
import { cn } from "@/lib/utils";

interface FileTypeGlyphProps {
  name?: string;
  mimeType?: string;
  /** page = outlined document with extension, badge = tinted square, icon = bare glyph */
  variant?: "page" | "badge" | "icon";
  className?: string;
}

function PageOutline() {
  return (
    <svg
      viewBox="0 0 40 50"
      fill="none"
      aria-hidden="true"
      className="h-[1.25em] w-auto"
    >
      <path
        d="M12 2.5h11l11.5 11V41a6.5 6.5 0 0 1-6.5 6.5H12A6.5 6.5 0 0 1 5.5 41V9A6.5 6.5 0 0 1 12 2.5Z"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M23 2.5V9a4.5 4.5 0 0 0 4.5 4.5h7"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Distinctive fallback art for a file that has no renderable thumbnail.
 * Purely decorative: the filename next to it carries the accessible label.
 */
export function FileTypeGlyph({
  name = "",
  mimeType,
  variant = "page",
  className,
}: FileTypeGlyphProps) {
  const type = fileTypeInfo(name, mimeType);
  const Icon = type.Icon;

  if (variant === "icon")
    return (
      <Icon
        aria-hidden="true"
        strokeWidth={1.75}
        className={cn("shrink-0", type.tone, className)}
      />
    );

  if (variant === "badge")
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-lg",
          type.tone,
          type.surface,
          className,
        )}
      >
        <Icon strokeWidth={1.7} className="size-[56%]" />
      </span>
    );

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center leading-none",
        type.tone,
        className,
      )}
    >
      <PageOutline />
      <span className="absolute bottom-[15%] text-center text-[0.19em] font-semibold uppercase leading-none tracking-tight">
        {type.extension}
      </span>
    </span>
  );
}
