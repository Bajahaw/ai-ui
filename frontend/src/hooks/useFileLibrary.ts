import { createContext, useContext } from "react";
import type { File as ApiFile } from "@/lib/api/types";

export type AttachFilesHandler = (files: ApiFile[]) => void;

export type FileLibraryContextValue = {
  /** The library occupies the side panel, so this also means "panel is open". */
  isOpen: boolean;
  openLibrary: () => void;
  closeLibrary: () => void;
  /** Returns focus to whatever opened the panel. */
  restoreFocus: () => void;
  /** Applies the composer's handler; no-op until one registers. */
  attach: AttachFilesHandler;
  setAttachHandler: (handler: AttachFilesHandler | null) => void;
};

export const FileLibraryContext = createContext<FileLibraryContextValue | null>(
  null,
);

export function useFileLibrary(): FileLibraryContextValue {
  const context = useContext(FileLibraryContext);
  if (!context) {
    throw new Error("useFileLibrary must be used within a SidePanelProvider");
  }
  return context;
}
