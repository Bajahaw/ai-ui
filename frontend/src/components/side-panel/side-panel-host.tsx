import { DocumentPreviewPanel } from "@/components/document-viewer/document-preview-panel";
import { FileLibraryPanel } from "@/components/file-manager/FileLibraryPanel";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { useDocumentPreview } from "@/hooks/useDocumentPreview";
import { useFileLibrary } from "@/hooks/useFileLibrary";
import { useSettingsPanel } from "@/hooks/useSettingsPanel";

/**
 * Renders whichever panel currently owns the rail. The provider guarantees
 * only one is active, so this stays a simple switch.
 */
export function SidePanelHost() {
  const library = useFileLibrary();
  const settings = useSettingsPanel();
  const preview = useDocumentPreview();

  if (library.isOpen) return <FileLibraryPanel />;

  if (settings.isOpen) return <SettingsPanel />;

  const document = preview?.document;
  if (!document) return null;

  return (
    <DocumentPreviewPanel
      document={document}
      onDismiss={preview!.closePreview}
      restoreFocus={preview!.restoreFocus}
    />
  );
}
