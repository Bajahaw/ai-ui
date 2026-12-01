import {
  BookOpen,
  Database,
  FileText,
  ImageIcon,
  KeyRound,
  ListChecks,
  Lock,
  Palette,
  Server,
  Settings,
  Wrench,
} from "lucide-react";

export type SettingsTab =
  | "global"
  | "appearance"
  | "providers"
  | "models"
  | "mcp"
  | "tools"
  | "skills"
  | "secrets"
  | "documents"
  | "media"
  | "auth";

export type SettingsTabDef = {
  id: SettingsTab;
  label: string;
  icon: typeof Settings;
};

/** Sidebar order for the settings workspace, top to bottom. */
export const SETTINGS_TABS: SettingsTabDef[] = [
  { id: "global", label: "General", icon: Settings },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "providers", label: "Providers", icon: Database },
  { id: "models", label: "Models", icon: ListChecks },
  { id: "mcp", label: "MCP Servers", icon: Server },
  { id: "tools", label: "Tools", icon: Wrench },
  { id: "skills", label: "Skills", icon: BookOpen },
  { id: "secrets", label: "Secrets", icon: KeyRound },
  { id: "documents", label: "Documents", icon: FileText },
  { id: "media", label: "Media", icon: ImageIcon },
  { id: "auth", label: "Account", icon: Lock },
];

export function settingsTabLabel(tab: SettingsTab): string {
  return SETTINGS_TABS.find((option) => option.id === tab)?.label ?? "Settings";
}
