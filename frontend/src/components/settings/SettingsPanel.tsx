import { useEffect, useRef, useState } from "react";
import { Loader2, Settings, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/side-panel/side-panel";
import { usePanelDismiss } from "@/components/side-panel/use-panel-dismiss";
import { useSettingsData } from "@/hooks/useSettingsData";
import { useSettingsPanel } from "@/hooks/useSettingsPanel";
import { SETTINGS_TABS, settingsTabLabel, type SettingsTab } from "@/lib/settings-tabs";
import { cn } from "@/lib/utils";
import { ProvidersSection } from "./ProvidersSection";
import { GlobalSettingsSection } from "./GlobalSettingsSection";
import { AppearanceSection } from "./AppearanceSection";
import { MediaSection } from "./MediaSection";
import { ModelsSection } from "./ModelsSection";
import { MCPServersSection } from "./MCPServersSection";
import { ToolsSection } from "./ToolsSection";
import { DocumentsSection } from "./DocumentsSection";
import { AuthSection } from "./AuthSection";
import { SkillsSection } from "./SkillsSection";
import { SecretsSection } from "./SecretsSection";

export function SettingsPanel() {
  const settings = useSettingsPanel();
  return (
    <SidePanel
      title="Settings"
      onDismiss={settings.closeSettings}
      restoreFocus={settings.restoreFocus}
      wide
    >
      <SettingsWorkspace />
    </SidePanel>
  );
}

function SettingsWorkspace() {
  const settings = useSettingsPanel();
  const { loaded, loading, fetchAll } = useSettingsData();
  const { requestDismiss } = usePanelDismiss();
  const [activeTab, setActiveTab] = useState<SettingsTab>(settings.activeTab);
  const contentRef = useRef<HTMLDivElement>(null);

  // Each section starts at its own top rather than inheriting the scroll
  // position of the section the user just left.
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  // Follow the requested section if it changes while the panel is open.
  const [prevRequested, setPrevRequested] = useState(settings.activeTab);
  if (settings.activeTab !== prevRequested) {
    setPrevRequested(settings.activeTab);
    setActiveTab(settings.activeTab);
  }

  useEffect(() => {
    if (!loaded && !loading) {
      fetchAll();
    }
  }, [loaded, loading, fetchAll]);

  // A tab strip on narrow panels, a vertical rail once there is room for one.
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-2.5">
        <div className="flex min-w-0 items-center gap-2 pl-1">
          <Settings className="size-4 shrink-0 text-muted-foreground" />
          <h2 className="truncate text-sm font-semibold">Settings</h2>
          <span className="hidden truncate text-xs text-muted-foreground @[420px]:inline">
            · {settingsTabLabel(activeTab)}
          </span>
        </div>
        <div className="ml-auto flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={requestDismiss}
            aria-label="Close settings"
            title="Close settings (Esc)"
          >
            <X className="size-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col @[600px]:flex-row">
        <nav
          aria-label="Settings sections"
          className="shrink-0 border-b @[600px]:w-44 @[600px]:border-r @[600px]:border-b-0"
        >
          <div className="flex gap-1 overflow-x-auto p-2 [scrollbar-width:none] @[600px]:h-full @[600px]:flex-col @[600px]:overflow-x-visible @[600px]:overflow-y-auto @[600px]:p-3">
            {SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors @[600px]:w-full @[600px]:justify-start @[600px]:py-2.5 @[600px]:text-sm",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div
          ref={contentRef}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [touch-action:pan-y]"
        >
          {!loaded && loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
                <span>Loading settings…</span>
              </div>
            </div>
          ) : (
            <div className="p-4 @[600px]:p-6">
              <SettingsSection tab={activeTab} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SettingsSection({ tab }: { tab: SettingsTab }) {
  switch (tab) {
    case "providers":
      return <ProvidersSection />;
    case "models":
      return <ModelsSection />;
    case "appearance":
      return <AppearanceSection />;
    case "media":
      return <MediaSection />;
    case "mcp":
      return <MCPServersSection />;
    case "tools":
      return <ToolsSection />;
    case "skills":
      return <SkillsSection />;
    case "secrets":
      return <SecretsSection />;
    case "documents":
      return <DocumentsSection />;
    case "auth":
      return <AuthSection />;
    case "global":
    default:
      return <GlobalSettingsSection />;
  }
}
