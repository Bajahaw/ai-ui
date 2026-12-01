import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { File as ApiFile } from "@/lib/api/types";
import type { DocumentPreview } from "@/lib/document-preview";
import { DocumentPreviewContext } from "@/hooks/useDocumentPreview";
import {
  FileLibraryContext,
  type AttachFilesHandler,
} from "@/hooks/useFileLibrary";
import { SettingsPanelContext } from "@/hooks/useSettingsPanel";
import type { SettingsTab } from "@/lib/settings-tabs";

/**
 * Owns the single right-hand panel. A preview, the file library and settings
 * compete for the same slot, so opening one closes the others; last action
 * wins. The library and settings are deliberately global while previews stay
 * scoped to the conversation.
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
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [scope, setScope] = useState(scopeKey);
  const triggerRef = useRef<HTMLElement | null>(null);
  const attachRef = useRef<AttachFilesHandler | null>(null);
  const settingsOpenRef = useRef(false);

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
    settingsOpenRef.current = false;
    setLibraryOpen(false);
    setSettingsTab(null);
    setDocument(next);
  }, []);

  const closePreview = useCallback(() => {
    setDocument(null);
    restoreFocus();
  }, [restoreFocus]);

  const openLibrary = useCallback(() => {
    captureFocus();
    settingsOpenRef.current = false;
    setDocument(null);
    setSettingsTab(null);
    setLibraryOpen(true);
  }, []);

  const closeLibrary = useCallback(() => {
    setLibraryOpen(false);
    restoreFocus();
  }, [restoreFocus]);

  const openSettings = useCallback((tab: SettingsTab = "global") => {
    // Switching sections while the panel is already open must not steal focus
    // from the section that is on screen.
    if (!settingsOpenRef.current) captureFocus();
    settingsOpenRef.current = true;
    setDocument(null);
    setLibraryOpen(false);
    setSettingsTab(tab);
  }, []);

  const closeSettings = useCallback(() => {
    settingsOpenRef.current = false;
    setSettingsTab(null);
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

  const settingsValue = useMemo(
    () => ({
      isOpen: settingsTab !== null,
      activeTab: settingsTab ?? "global",
      openSettings,
      closeSettings,
      restoreFocus,
    }),
    [settingsTab, openSettings, closeSettings, restoreFocus],
  );

  return (
    <FileLibraryContext.Provider value={libraryValue}>
      <SettingsPanelContext.Provider value={settingsValue}>
        <DocumentPreviewContext.Provider value={previewValue}>
          {children}
        </DocumentPreviewContext.Provider>
      </SettingsPanelContext.Provider>
    </FileLibraryContext.Provider>
  );
}
