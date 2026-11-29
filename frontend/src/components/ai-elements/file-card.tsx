import React from "react";
import {
  DownloadIcon,
  ExternalLinkIcon,
  EyeIcon,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { useDocumentPreview } from "@/hooks/useDocumentPreview";
import { fileLinkName, getPreviewKind } from "@/lib/document-preview";
import { fileTypeInfo } from "@/lib/file-type";

function labelText(node: React.ReactNode): string {
  return React.Children.toArray(node)
    .map((child): string => {
      if (typeof child === "string" || typeof child === "number")
        return String(child);
      if (React.isValidElement<{ children?: React.ReactNode }>(child))
        return labelText(child.props.children);
      return "";
    })
    .join("");
}

function fileAppearance(href: string) {
  const type = fileTypeInfo(fileLinkName(href));
  return {
    extension: type.extension,
    Icon: type.Icon,
    typeLabel: type.label,
    tone: type.tone,
    surface: type.surface,
  };
}

interface FileCardProps {
  href: string;
  filename: React.ReactNode;
  isExternal?: boolean;
}

export function FileCard({
  href,
  filename,
  isExternal = false,
}: FileCardProps) {
  const preview = useDocumentPreview();
  const kind = getPreviewKind(href);
  const canPreview = !!preview && !!kind;
  const name = labelText(filename) || fileLinkName(href);
  const { extension, Icon, typeLabel, tone, surface } = fileAppearance(href);
  const isSameOrigin =
    !isExternal &&
    new URL(href, window.location.origin).origin === window.location.origin;

  return (
    <div className="group relative my-4 max-w-full">
      <a
        href={href}
        {...(isSameOrigin
          ? { download: true }
          : { target: "_blank", rel: "noopener noreferrer" })}
        className="block rounded-xl no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={canPreview ? `Preview ${name}` : undefined}
        aria-haspopup={
          canPreview && window.innerWidth < 1024 ? "dialog" : undefined
        }
        onClick={(event) => {
          if (
            !preview ||
            !kind ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          preview.openPreview({ href, filename: name, kind });
        }}
      >
        <Card className="flex items-center justify-between p-4 rounded-xl transition-colors !duration-100 hover:bg-secondary/20">
          <div className="flex items-center gap-4 overflow-hidden">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg ${surface}`}
            >
              <Icon className={`h-6 w-6 ${tone}`} />
            </div>
            <div className="flex flex-col overflow-hidden">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm text-foreground">
                  {filename}
                </span>
                {isExternal && <ExternalLinkIcon className="h-3 w-3" />}
              </div>
              <span className="truncate text-xs text-muted-foreground">
                {extension && extension !== typeLabel.toUpperCase()
                  ? `${typeLabel} • ${extension}`
                  : typeLabel}
              </span>
            </div>
          </div>
          <div className="mx-4 shrink-0">
            {canPreview ? (
              <EyeIcon className="mr-8 h-4 w-4 text-muted-foreground" />
            ) : (
              <DownloadIcon className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </Card>
      </a>
      {canPreview && (
        <a
          href={href}
          {...(isSameOrigin
            ? { download: true }
            : { target: "_blank", rel: "noopener noreferrer" })}
          className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Download ${name}`}
          title="Download"
        >
          <DownloadIcon className="size-4" />
        </a>
      )}
    </div>
  );
}
