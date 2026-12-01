import { createContext, useContext } from "react";
import type { SettingsTab } from "@/lib/settings-tabs";

export type SettingsPanelContextValue = {
  /** Settings occupy the side panel, so this also means "panel is open". */
  isOpen: boolean;
  /** Section shown when the panel opens; defaults to "global". */
  activeTab: SettingsTab;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  /** Returns focus to whatever opened the panel. */
  restoreFocus: () => void;
};

export const SettingsPanelContext =
  createContext<SettingsPanelContextValue | null>(null);

export function useSettingsPanel(): SettingsPanelContextValue {
  const context = useContext(SettingsPanelContext);
  if (!context) {
    throw new Error("useSettingsPanel must be used within a SidePanelProvider");
  }
  return context;
}
