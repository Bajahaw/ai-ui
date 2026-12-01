import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { File as ApiFile } from "@/lib/api/types";
import type { DocumentPreview } from "@/lib/document-preview";
import { DocumentPreviewContext } from "@/hooks/useDocumentPreview";
import {
  FileLibraryContext,
  type AttachFilesHandler,
} from "@/hooks/useFileLibrary";

/**
 * Owns the single right-hand panel. A preview and the file library compete for
 * the same slot, so opening one closes the other; last action wins. The library
 * is deliberately global while previews stay scoped to the conversation.
 */
export function SidePanelProvider({
  scopeKey,
  children,
}: {
  scopeKey: string;
  children?: ReactNode;
}) {
  const [document, setDocument] = useState<DocumentPreview | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [scope, setScope] = useState(scopeKey);
  const triggerRef = useRef<HTMLElement | null>(null);
  const attachRef = useRef<AttachFilesHandler | null>(null);

  // Reset on conversation navigation without remounting the chat or sidebar.
  if (scope !== scopeKey) {
    setScope(scopeKey);
    setDocument(null);
  }

  const restoreFocus = useCallback(() => {
    if (triggerRef.current?.isConnected)
      triggerRef.current.focus({ preventScroll: true });
  }, []);

  const captureFocus = () => {
    triggerRef.current =
      window.document.activeElement instanceof HTMLElement
        ? window.document.activeElement
        : null;
  };

  const openPreview = useCallback((next: DocumentPreview) => {
    captureFocus();
    setLibraryOpen(false);
    setDocument(next);
  }, []);

  const closePreview = useCallback(() => {
    setDocument(null);
    restoreFocus();
  }, [restoreFocus]);

  const openLibrary = useCallback(() => {
    captureFocus();
    setDocument(null);
    setLibraryOpen(true);
  }, []);

  const closeLibrary = useCallback(() => {
    setLibraryOpen(false);
    restoreFocus();
  }, [restoreFocus]);

  const setAttachHandler = useCallback((handler: AttachFilesHandler | null) => {
    attachRef.current = handler;
  }, []);

  const attach = useCallback((files: ApiFile[]) => {
    attachRef.current?.(files);
  }, []);

  const previewValue = useMemo(
    () => ({ document, openPreview, closePreview, restoreFocus }),
    [document, openPreview, closePreview, restoreFocus],
  );

  const libraryValue = useMemo(
    () => ({
      isOpen: libraryOpen,
      openLibrary,
      closeLibrary,
      restoreFocus,
      attach,
      setAttachHandler,
    }),
    [
      libraryOpen,
      openLibrary,
      closeLibrary,
      restoreFocus,
      attach,
      setAttachHandler,
    ],
  );

  return (
    <FileLibraryContext.Provider value={libraryValue}>
      <DocumentPreviewContext.Provider value={previewValue}>
        {children}
      </DocumentPreviewContext.Provider>
    </FileLibraryContext.Provider>
  );
}
