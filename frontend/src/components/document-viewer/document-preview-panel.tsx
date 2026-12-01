import {
  DownloadIcon,
  FileIcon,
  FileImageIcon,
  FileTextIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPreviewLabel, type DocumentPreview } from "@/lib/document-preview";
import { SidePanel } from "@/components/side-panel/side-panel";
import { usePanelDismiss } from "@/components/side-panel/use-panel-dismiss";
import { DocumentBody } from "./document-body";

function DocumentPreviewHeader({ document }: { document: DocumentPreview }) {
  const { requestDismiss } = usePanelDismiss();
  const Icon =
    document.kind === "image"
      ? FileImageIcon
      : document.kind === "pdf" || document.kind === "text"
        ? FileTextIcon
        : FileIcon;

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-3">
      <Icon
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <h2
        className="min-w-0 flex-1 truncate text-sm font-medium"
        title={document.filename}
      >
        {document.filename}
      </h2>
      <span className="text-xs text-muted-foreground">
        {getPreviewLabel(document)}
      </span>
      <Button variant="ghost" size="icon" asChild>
        <a
          href={document.href}
          download={document.downloadFilename ?? true}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Download ${document.filename}`}
          title="Download"
        >
          <DownloadIcon />
        </a>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={requestDismiss}
        aria-label="Close document preview"
        title="Close preview (Esc)"
      >
        <XIcon />
      </Button>
    </header>
  );
}

export function DocumentPreviewPanel({
  document,
  onDismiss,
  restoreFocus,
}: {
  document: DocumentPreview;
  onDismiss: () => void;
  restoreFocus?: () => void;
}) {
  return (
    <SidePanel
      title={document.filename}
      onDismiss={onDismiss}
      restoreFocus={restoreFocus}
    >
      <DocumentPreviewHeader document={document} />
      <DocumentBody document={document} />
    </SidePanel>
  );
}
