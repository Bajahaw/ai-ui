import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ConversationSidebar } from "@/components/ai-elements/conversation-sidebar";
import { ChatInterface } from "@/components/ChatInterface";
import { SidePanelProvider } from "@/components/side-panel/side-panel-provider";
import { SidePanelHost } from "@/components/side-panel/side-panel-host";
import { useConversations } from "@/hooks/useConversations";
import { useAuth } from "@/hooks/useAuth";
import { useFileLibrary } from "@/hooks/useFileLibrary";
import { useSettingsData } from "@/hooks/useSettingsData";
import { useSettingsPanel } from "@/hooks/useSettingsPanel";
import { useKeyboardInset } from "@/hooks/useKeyboardInset";
import { Attachment } from "@/lib/api/types";
import { goToNewChat, seedHomeUnderCurrentEntry } from "@/lib/history";
import { isLargeScreen } from "@/lib/viewport";
import { modKeyLabel } from "@/lib/platform";
import { useNavigate, useParams } from "react-router-dom";

import {
  FolderOpen,
  Loader2,
  MessageSquareIcon,
  SettingsIcon,
} from "lucide-react";

function AppContent() {
  const { isAuthenticated, isCheckingAuth } = useAuth();
  const { checkingMCPUpdates } = useSettingsData();
  const library = useFileLibrary();
  const settingsPanel = useSettingsPanel();
  const { isOpen: settingsOpen, openSettings, closeSettings } = settingsPanel;
  const { convId } = useParams<{ convId?: string }>();
  const navigate = useNavigate();
  const [webSearch, setWebSearch] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    window.innerWidth < 768,
  );

  // Shrinks the chat column above the mobile keyboard (--vv-height).
  const chatContainerRef = useRef<HTMLDivElement>(null);
  useKeyboardInset(chatContainerRef);

  // Conversations with a send in flight; "" is a new chat not yet created.
  const sendingConversationsRef = useRef(new Set<string>());
  const [lastMessageSignature, setLastMessageSignature] = useState<string>("");
  const [lastMessageTime, setLastMessageTime] = useState<number>(0);
  const [focusComposerSignal, setFocusComposerSignal] = useState(0);

  // Touch handling for swipe gestures
  const touchStartRef = useRef<number | null>(null);
  const minSwipeDistance = 50;
  const maxEdgeStart = 50; // Only allow opening swipe from the left edge

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartRef.current = e.targetTouches[0].clientX;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;

    const touchEnd = e.changedTouches[0].clientX;
    const distance = touchStartRef.current - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;
    const startFromLeftEdge = touchStartRef.current < maxEdgeStart;

    // Reset touch start
    touchStartRef.current = null;

    // Only handle gestures on mobile
    if (window.innerWidth >= 768) return;

    if (isRightSwipe && startFromLeftEdge && sidebarCollapsed) {
      setSidebarCollapsed(false);
    } else if (isLeftSwipe && !sidebarCollapsed) {
      setSidebarCollapsed(true);
    }
  };

  // Conversation management with optimistic updates
  const {
    conversations,
    currentConversation,
    activeConversationId,
    sendMessageStream,
    retryMessageStream,
    selectConversation,
    startNewChat,
    getCurrentMessages,
    isLoading: conversationsLoading,
    isConversationLoading,
    hasHydrated,
    error: conversationsError,
    clearError,
    deleteConversation,
    renameConversation,
    switchBranch,
    getBranchInfo,
    updateMessage,
    cancelStream,
    stats,
  } = useConversations();

  useLayoutEffect(() => {
    seedHomeUnderCurrentEntry();
  }, []);

  // Global shortcut: Mod+B toggles the sidebar (VS Code style).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "b") return;
      e.preventDefault();
      setSidebarCollapsed((collapsed) => !collapsed);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Global shortcut: Mod+, toggles settings, matching VS Code and the docked
  // panel's dismissal behaviour.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key !== ",") return;
      if (!isAuthenticated || isCheckingAuth) return;
      e.preventDefault();
      if (settingsOpen) closeSettings();
      else openSettings();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    settingsOpen,
    openSettings,
    closeSettings,
    isAuthenticated,
    isCheckingAuth,
  ]);

  useEffect(() => {
    if (!isAuthenticated || isCheckingAuth) {
      return;
    }

    if (!convId) {
      if (activeConversationId) {
        startNewChat();
      }
      return;
    }

    if (activeConversationId !== convId) {
      selectConversation(convId);
    }
  }, [
    convId,
    activeConversationId,
    isAuthenticated,
    isCheckingAuth,
    selectConversation,
    startNewChat,
    navigate,
  ]);

  useEffect(() => {
    if (
      !convId ||
      !isAuthenticated ||
      isCheckingAuth ||
      !hasHydrated ||
      conversationsLoading
    ) {
      return;
    }

    const exists = conversations.some(
      (conversation) => conversation.id === convId,
    );
    if (!exists) {
      goToNewChat(navigate);
    }
  }, [
    convId,
    conversations,
    hasHydrated,
    conversationsLoading,
    isAuthenticated,
    isCheckingAuth,
    navigate,
  ]);

  // Returns whether the send was accepted, so the composer keeps rejected input.
  const handleSendMessage = (
    message: string,
    webSearchEnabled: boolean,
    model: string,
    attachments?: Attachment[],
  ): boolean => {
    // Enhanced duplicate prevention for StrictMode and race conditions
    const currentTime = Date.now();
    const timeSinceLastMessage = currentTime - lastMessageTime;

    // One send at a time per conversation; other conversations are independent.
    const sending = sendingConversationsRef.current;
    let lockKey = activeConversationId ?? "";
    if (sending.has(lockKey)) {
      return false;
    }

    // Prevent duplicate messages within 1 second with same content (StrictMode protection)
    const attachmentKey = attachments?.map((a) => a.file.id).join(",") ?? "";
    const messageSignature = `${message}|${attachmentKey}`;
    if (messageSignature === lastMessageSignature && timeSinceLastMessage < 1000) {
      return false;
    }

    sending.add(lockKey);
    setLastMessageSignature(messageSignature);
    setLastMessageTime(currentTime);

    void (async () => {
      try {
        // Use streaming for better UX
        await sendMessageStream(
          activeConversationId,
          message,
          model,
          webSearchEnabled,
          attachments,
          (newConvId) => {
            // Free the new-chat slot as soon as the conversation has an ID.
            sending.delete(lockKey);
            lockKey = newConvId;
            sending.add(lockKey);
            navigate(`/c/${newConvId}`, { replace: Boolean(convId) });
          },
        );
      } finally {
        sending.delete(lockKey);
      }
    })();
    return true;
  };

  const handleRetryMessage = async (messageId: string, model: string) => {
    if (!activeConversationId || !currentConversation) return;

    try {
      const failedMessage = currentConversation.messages.find(
        (m: any) => m.id === messageId,
      );
      if (!failedMessage) return;

      if (failedMessage.role === "user") {
        await sendMessageStream(
          activeConversationId,
          failedMessage.content,
          model,
          webSearch,
          failedMessage.attachments,
        );
      } else if (failedMessage.role === "assistant") {
        // Use streaming retry for assistant messages
        await retryMessageStream(messageId, model);
      }
    } catch (error) {
      console.error("Retry failed:", error);
    }
  };

  const handleUpdateMessage = async (messageId: string, newContent: string) => {
    if (!activeConversationId) return;

    try {
      await updateMessage(messageId, newContent);
    } catch (error) {
      console.error("Failed to update message:", error);
    }
  };

  // On small screens the sidebar overlays the chat, so picking a conversation
  // should reveal it without a second tap to dismiss the sidebar.
  const closeSidebarOnSmallScreen = () => {
    if (!isLargeScreen()) {
      setSidebarCollapsed(true);
    }
  };

  const handleNewChat = () => {
    if (convId) {
      goToNewChat(navigate);
    }
    setWebSearch(false);
    clearError();
    closeSidebarOnSmallScreen();
    setFocusComposerSignal((n) => n + 1);
  };

  const handleConversationSelect = (conversationId: string) => {
    closeSidebarOnSmallScreen();
    if (conversationId === convId) {
      return;
    }
    navigate(`/c/${conversationId}`, { replace: Boolean(convId) });
  };

  const handleToggleSidebar = () => {
    setSidebarCollapsed((collapsed) => !collapsed);
  };

  const handleWebSearchToggle = (enabled: boolean) => {
    setWebSearch(enabled);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await deleteConversation(conversationId);
      if (convId === conversationId) {
        goToNewChat(navigate);
      }
    } catch (error) {
      console.error("Failed to delete conversation:", error);
    }
  };

  const handleRenameConversation = async (
    conversationId: string,
    newTitle: string,
  ) => {
    try {
      await renameConversation(conversationId, newTitle);
    } catch (error) {
      console.error("Failed to rename conversation:", error);
    }
  };

  // Use convId (URL) as the source of truth for what to display.
  // This prevents the old conversation from briefly flashing during navigation
  // when activeConversationId hasn't been cleared yet by React's state flush.
  const displayedConversation = convId ? currentConversation : undefined;

  // Get current messages for display
  const currentMessages = displayedConversation
    ? getCurrentMessages(displayedConversation)
    : [];

  // Treat the conversation as still loading when the URL has a convId but the
  // conversation or its messages haven't been resolved yet.  This suppresses the
  // Welcome/stats placeholder during the transient window on hard reload.
  const isConvPendingRoute =
    !!convId && (!displayedConversation || currentMessages.length === 0);

  // Use the ordering provided by the conversation manager directly.
  // The manager tracks createdAt/updatedAt and maintains the intended order,
  // so avoid re-sorting here which can ignore client-side timestamps or temporary ids.
  const safeConversations = useMemo(() => {
    return Array.isArray(conversations) ? [...conversations] : [];
  }, [conversations]);

  return (
    <div
      className="app-shell flex fixed inset-0 overflow-hidden overscroll-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Overlay for mobile */}
      {!sidebarCollapsed && window.innerWidth < 768 && (
        <div className="sidebar-overlay" onClick={handleToggleSidebar} />
      )}

      {/* Sidebar */}
      <ConversationSidebar
        conversations={safeConversations}
        activeConversationId={activeConversationId}
        onConversationSelect={handleConversationSelect}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        isLoading={conversationsLoading}
      />

      {/* Main Content */}
      <div
        ref={chatContainerRef}
        className="chat-container overflow-hidden relative"
      >
        {/* Solid header below lg; floating overlay on lg+ */}
        <div className="flex justify-between items-center p-3 pb-2 shrink-0 sm:p-4 sm:pb-2 lg:absolute lg:top-0 lg:inset-x-0 lg:z-20 lg:pointer-events-none">
          <div className="flex items-center gap-3 lg:pointer-events-auto">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleToggleSidebar}
              className="hover:bg-accent"
              title={`Toggle sidebar (${modKeyLabel}B)`}
              aria-keyshortcuts="Control+B Meta+B"
            >
              <MessageSquareIcon className="size-4" />
            </Button>
          </div>
          <div className="flex items-center gap-2 lg:pointer-events-auto">
            {checkingMCPUpdates && (
              <Loader2
                className="size-3.5 animate-spin text-muted-foreground"
                aria-label="Checking MCP servers for updates"
              >
                <title>Checking MCP servers for updates</title>
              </Loader2>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                settingsOpen ? closeSettings() : openSettings()
              }
              disabled={!isAuthenticated || isCheckingAuth}
              className="hover:bg-accent"
              title={`Settings (${modKeyLabel},)`}
              aria-keyshortcuts="Control+Comma Meta+Comma"
              aria-expanded={settingsOpen}
            >
              <SettingsIcon className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                library.isOpen ? library.closeLibrary() : library.openLibrary()
              }
              className="hover:bg-accent"
              title="File library"
            >
              <FolderOpen className="size-4" />
            </Button>
          </div>
        </div>

        {/* Error Display */}
        {conversationsError && (
          <div className="flex justify-center px-6 mb-4 lg:absolute lg:top-12 lg:inset-x-0 lg:z-20 lg:mb-0 lg:pointer-events-none">
            <div className="w-full max-w-3xl p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg lg:pointer-events-auto lg:shadow-sm">
              <div className="flex justify-between items-center">
                <p className="text-red-700 dark:text-red-300 text-sm">
                  {conversationsError}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearError}
                  className="text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-800/30"
                >
                  ✕
                </Button>
              </div>
            </div>
          </div>
        )}

        <ChatInterface
          messages={currentMessages}
          webSearch={webSearch}
          currentConversation={displayedConversation}
          stats={stats}
          isAuthenticated={isAuthenticated}
          isAuthChecking={isCheckingAuth}
          isConversationLoading={isConversationLoading || isConvPendingRoute}
          onWebSearchToggle={handleWebSearchToggle}
          onSendMessage={handleSendMessage}
          onRetryMessage={handleRetryMessage}
          onSwitchBranch={switchBranch}
          getBranchInfo={getBranchInfo}
          onUpdateMessage={handleUpdateMessage}
          onCancelStream={cancelStream}
          focusComposerSignal={focusComposerSignal}
        />
      </div>

      <SidePanelHost />
    </div>
  );
}

function App() {
  const { convId } = useParams<{ convId?: string }>();
  return (
    <SidePanelProvider scopeKey={convId ?? ""}>
      <AppContent />
    </SidePanelProvider>
  );
}

export default App;
