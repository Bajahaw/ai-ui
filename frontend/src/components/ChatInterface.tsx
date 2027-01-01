import {
  Fragment,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  memo,
  forwardRef,
  useImperativeHandle,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { useModels } from "@/hooks/useModels";
import { useSettings } from "@/hooks/useSettings";
import { useSettingsData } from "@/hooks/useSettingsData";
import {
  MCP_ONBOARDING_SKIPPED_KEY,
  getOnboardingStep,
  isDefaultMCPServer,
} from "@/lib/onboarding";

import {
  Message as MessageComponent,
  MessageContent,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputButton,
  PromptInputModelSelect,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTextareaHandle,
  PromptInputToolbar,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";

import { Welcome } from "@/components/ai-elements/welcome";

import {
  CHAT_TAIL_SPACE,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  // GlobeIcon,
  AlertCircleIcon,
  RotateCcwIcon,
  CopyIcon,
  EditIcon,
  InfoIcon,
  CheckIcon,
  XIcon,
  Plus,
  UploadIcon,
  ImageIcon,
  FileIcon,
  ReplyIcon,
  Volume2Icon,
  SquareIcon,
} from "lucide-react";
import { Loader } from "@/components/ai-elements/loader";
import { Actions, Action } from "@/components/ai-elements/actions";
import { Attachment, FrontendMessage, WelcomeStats } from "@/lib/api/types";
import { BranchNavigation } from "@/components/BranchNavigation";
import { ClientConversation } from "@/lib/clientConversationManager";
import {
  EditableMessage,
  EditableMessageRef,
} from "@/components/ai-elements/editable-message";
import {
  FilePreview,
  AttachmentMessage,
  UploadedFile,
} from "@/components/ui/file-upload";
import { ThoughtsToolsGroup } from "@/components/ai-elements/thoughts-tools-group";
import { Response } from "@/components/ai-elements/response";
import {
  buildMessageTimeline,
  getMessageFullText,
} from "@/lib/messageTimeline";
import { collectConversationFileIds } from "@/lib/sandbox/runner";
import { uploadFile, FileUploadError } from "@/lib/api/files";
import { synthesizeMessageSpeech } from "@/lib/api/tts";
import { useFileLibrary } from "@/hooks/useFileLibrary";
import { ModelOption } from "@/components/ai-elements/model-select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// Dynamic models are now loaded from providers via useModels hook

interface ChatInterfaceProps {
  messages: FrontendMessage[];
  webSearch: boolean;
  currentConversation: ClientConversation | undefined;
  stats?: WelcomeStats;
  isAuthenticated?: boolean;
  isAuthChecking?: boolean;
  isConversationLoading?: boolean;
  onWebSearchToggle: (enabled: boolean) => void;
  onSendMessage: (
    message: string,
    webSearch: boolean,
    model: string,
    attachments?: import("@/lib/api/types").Attachment[],
  ) => boolean;
  onRetryMessage: (messageId: string, model: string) => Promise<void>;
  onSwitchBranch: (messageId: number, branchIndex: number) => void;
  getBranchInfo: (messageId: number) => {
    count: number;
    activeIndex: number;
    hasMultiple: boolean;
  };
  onUpdateMessage: (messageId: string, newContent: string) => Promise<void>;
  onCancelStream: () => Promise<void>;
  /** Increment to request composer focus (e.g. after "New Chat"). */
  focusComposerSignal?: number;
}

type PromptAreaHandle = {
  focus(options?: FocusOptions): void;
  addFiles(files: File[]): void;
  insertText(text: string): void;
};

type PromptAreaProps = {
  /** Returns false if the send was rejected; the composer keeps its input. */
  onSend: (message: string, attachments?: Attachment[]) => boolean;
  placeholder: string;
  isDisabled: boolean;
  models: ModelOption[];
  modelsLoading: boolean;
  model: string;
  onModelChange: (model: string) => void;
  settingsLoading: boolean;
  isModelValid: boolean;
  hasPendingMessages: boolean;
  hasRecentError: boolean;
  onStop: () => void;
  isAuthenticated: boolean;
};

const PromptArea = memo(
  forwardRef<PromptAreaHandle, PromptAreaProps>(function PromptArea(
    {
      onSend,
      placeholder,
      isDisabled,
      models,
      modelsLoading,
      model,
      onModelChange,
      settingsLoading,
      isModelValid,
      hasPendingMessages,
      hasRecentError,
      onStop,
      isAuthenticated,
    },
    ref,
  ) {
    const [isInputEmpty, setIsInputEmpty] = useState(true);
    const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
    const [pendingFileNames, setPendingFileNames] = useState<string[]>([]);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const library = useFileLibrary();
    const promptInputRef = useRef<PromptInputTextareaHandle>(null);
    const imageInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleInputChange = useCallback(
      (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setIsInputEmpty(e.target.value.trim() === "");
      },
      [],
    );

    const handleAttachFiles = useCallback(
      (files: import("@/lib/api/types").File[]) => {
        // The library stays open after attaching, so guard against re-adding
        // a file that is already queued in the composer.
        setUploadedFiles((prev) => {
          const queued = new Set(prev.map((entry) => entry.fileData.id));
          const additions = files
            .filter((fileData) => !queued.has(fileData.id))
            .map((fileData) => ({
              file: new File([], fileData.name),
              fileData,
            }));
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
        setUploadError(null);
      },
      [],
    );

    // The side panel lives above the composer, so the panel asks us to attach.
    useEffect(() => {
      library.setAttachHandler(handleAttachFiles);
      return () => library.setAttachHandler(null);
    }, [library, handleAttachFiles]);

    const handleRemoveFile = useCallback((index: number) => {
      setUploadedFiles((prev) => prev.filter((_, i) => i !== index));
      setUploadError(null);
    }, []);

    const handleFilesPasted = useCallback(
      async (files: File[]) => {
        if (hasPendingMessages || files.length === 0) return;
        // Add all file names as pending immediately
        const names = files.map((f) => f.name);
        setPendingFileNames((prev) => [...prev, ...names]);
        setUploadError(null);

        for (const file of files) {
          try {
            const fileData = await uploadFile(file);
            setUploadedFiles((prev) => [...prev, { file, fileData }]);
          } catch (error) {
            const errorMessage =
              error instanceof FileUploadError
                ? error.message
                : "Failed to upload file";
            setUploadError(errorMessage);
          }
          // Remove this file from pending regardless of success/failure
          setPendingFileNames((prev) => {
            const idx = prev.indexOf(file.name);
            return idx === -1 ? prev : prev.filter((_, i) => i !== idx);
          });
        }
      },
      [hasPendingMessages],
    );

    const handlePickLocalFiles = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files ? Array.from(e.target.files) : [];
        e.target.value = "";
        if (files.length > 0) handleFilesPasted(files);
      },
      [handleFilesPasted],
    );

    useImperativeHandle(
      ref,
      () => ({
        focus: (options?: FocusOptions) =>
          promptInputRef.current?.focus(options),
        addFiles: (files: File[]) => {
          handleFilesPasted(files);
        },
        insertText: (text: string) => {
          promptInputRef.current?.insertText(text);
          setIsInputEmpty(false);
        },
      }),
      [handleFilesPasted],
    );

    const handleSubmit = useCallback(
      (e: React.FormEvent) => {
        e.preventDefault();
        // Enter still submits the form while this conversation is streaming.
        if (hasPendingMessages) return;
        if (!promptInputRef.current?.value.trim() && uploadedFiles.length === 0)
          return;
        if (!isModelValid) return;
        const message = promptInputRef.current?.value ?? "";
        const attachments: Attachment[] | undefined =
          uploadedFiles.length > 0
            ? uploadedFiles.map(({ fileData }) => ({
                id: fileData.id,
                messageId: -1,
                file: fileData,
              }))
            : undefined;
        if (!onSend(message, attachments)) return;
        promptInputRef.current?.clear();
        setIsInputEmpty(true);
        setUploadedFiles([]);
        setPendingFileNames([]);
        setUploadError(null);
        promptInputRef.current?.focus({ preventScroll: true });
      },
      [hasPendingMessages, isModelValid, uploadedFiles, onSend],
    );

    return (
      <div className="flex-shrink-0 flex justify-center !px-3 !pb-3 !pt-0 sm:!px-6 sm:!pb-6">
        <PromptInput
          onSubmit={handleSubmit}
          className="chat-interface w-full max-w-3xl mx-auto"
        >
          {(uploadedFiles.length > 0 || pendingFileNames.length > 0) && (
            <div className="px-3 py-2 border-b">
              <div className="flex flex-wrap gap-2">
                {uploadedFiles.map((file, index) => (
                  <FilePreview
                    key={file.fileData.id}
                    file={file}
                    onRemove={() => handleRemoveFile(index)}
                  />
                ))}
                {pendingFileNames.map((name, index) => (
                  <div
                    key={`pending-${index}-${name}`}
                    className="flex items-center gap-2 p-2 bg-muted/50 rounded-lg border max-w-xs animate-pulse"
                  >
                    <div className="flex-shrink-0 size-10 rounded border bg-background flex items-center justify-center">
                      <Loader size={16} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{name}</div>
                      <div className="text-xs text-muted-foreground">Uploading...</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {uploadError && (
            <div className="p-3 border-b">
              <div className="flex items-center gap-2 text-destructive text-base">
                <AlertCircleIcon size={16} />
                <span>{uploadError}</span>
                <button
                  onClick={() => setUploadError(null)}
                  className="ml-auto text-muted-foreground hover:text-foreground"
                >
                  <XIcon size={14} />
                </button>
              </div>
            </div>
          )}
          <PromptInputTextarea
            ref={promptInputRef}
            onChange={handleInputChange}
            placeholder={placeholder}
            disabled={isDisabled}
            onFilesPasted={handleFilesPasted}
          />
          <PromptInputToolbar>
            <PromptInputTools>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handlePickLocalFiles}
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handlePickLocalFiles}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <PromptInputButton
                    variant="ghost"
                    disabled={hasPendingMessages || isDisabled}
                    title={
                      !isAuthenticated
                        ? "Sign in to attach files"
                        : "Attach files"
                    }
                  >
                    <Plus size={16} />
                  </PromptInputButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-44">
                  <DropdownMenuItem
                    onSelect={() => imageInputRef.current?.click()}
                  >
                    <ImageIcon className="h-4 w-4" />
                    Photos
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => fileInputRef.current?.click()}
                  >
                    <FileIcon className="h-4 w-4" />
                    Files
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <PromptInputModelSelect
                models={models}
                value={isModelValid ? model : undefined}
                onChange={onModelChange}
                loading={modelsLoading}
                disabled={settingsLoading || isDisabled}
                helperMessage="Add AI providers in settings"
                variant="ghost"
                size="sm"
                showCount={models.length > 0}
                triggerClassName="max-sm:max-w-[200px] max-sm:flex max-sm:items-center max-sm:gap-1 font-medium max-sm:[&>span]:min-w-0 max-sm:[&>span]:flex-1 max-sm:[&>span]:truncate"
              />
            </PromptInputTools>
            <PromptInputSubmit
              disabled={
                isDisabled ||
                (!hasPendingMessages &&
                  isInputEmpty &&
                  uploadedFiles.length === 0) ||
                (!hasPendingMessages && (!model || models.length === 0))
              }
              status={
                hasPendingMessages
                  ? "streaming"
                  : hasRecentError
                    ? "error"
                    : undefined
              }
              onStop={onStop}
            />
          </PromptInputToolbar>
        </PromptInput>
      </div>
    );
  }),
);

export const ChatInterface = ({
  messages,
  webSearch,
  currentConversation,
  stats,
  isAuthenticated = false,
  isAuthChecking = false,
  isConversationLoading = false,
  // onWebSearchToggle,
  onSendMessage,
  onRetryMessage,
  onSwitchBranch,
  getBranchInfo,
  onUpdateMessage,
  onCancelStream,
  focusComposerSignal = 0,
}: ChatInterfaceProps) => {
  const isComposerDisabled = isAuthChecking || !isAuthenticated;
  const [isDragOver, setIsDragOver] = useState(false);
  const [replySelection, setReplySelection] = useState<{
    text: string;
    x: number;
    y: number;
    placement: "above" | "below";
  } | null>(null);
  const dragCounterRef = useRef(0);
  const { models, isLoading: modelsLoading } = useModels();
  const {
    updateSingleSetting,
    getSingleSetting,
    isLoading: settingsLoading,
  } = useSettings();

  const {
    data: settingsData,
    loaded: settingsDataLoaded,
    fetchAll: fetchSettingsData,
  } = useSettingsData();

  useEffect(() => {
    if (!settingsDataLoaded) {
      fetchSettingsData();
    }
  }, [settingsDataLoaded, fetchSettingsData]);

  const [mcpOnboardingSkipped, setMcpOnboardingSkipped] = useState(
    () => localStorage.getItem(MCP_ONBOARDING_SKIPPED_KEY) === "1",
  );
  const skipMcpOnboarding = useCallback(() => {
    localStorage.setItem(MCP_ONBOARDING_SKIPPED_KEY, "1");
    setMcpOnboardingSkipped(true);
  }, []);
  const onboardingStep = isAuthenticated
    ? getOnboardingStep({
        loaded: settingsDataLoaded,
        providerCount: settingsData.providers.length,
        customMCPServerCount: settingsData.mcpServers.filter(
          (s) => !isDefaultMCPServer(s.id),
        ).length,
        totalMessages: stats?.totalMessages ?? 0,
        mcpSkipped: mcpOnboardingSkipped,
      })
    : null;

  // Auto-select default model when models become available
  const [model, setModel] = useState<string>("");
  const [retryingMessageId, setRetryingMessageId] = useState<string | null>(
    null,
  );
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [updatingMessageId, setUpdatingMessageId] = useState<string | null>(
    null,
  );
  // Read-aloud TTS (one message at a time)
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );
  const [ttsLoadingMessageId, setTtsLoadingMessageId] = useState<string | null>(
    null,
  );
  const [ttsErrorMessageId, setTtsErrorMessageId] = useState<string | null>(
    null,
  );
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsObjectUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const editableMessageRefs = useRef<Record<string, EditableMessageRef | null>>(
    {},
  );
  const messageRenderKeysRef = useRef<WeakMap<FrontendMessage, string>>(
    new WeakMap(),
  );
  const messageRenderKeysByIdRef = useRef<Map<string, string>>(new Map());
  const nextMessageRenderKeyRef = useRef(0);
  const conversationRef = useRef<HTMLDivElement>(null);
  const promptAreaRef = useRef<PromptAreaHandle>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const isConversationLoadingRef = useRef(isConversationLoading);
  const hasFocusedInitialLoadRef = useRef(false);
  const previousConversationIdRef = useRef<string | undefined>(undefined);
  const pendingInitialScrollConversationIdRef = useRef<string | null>(null);
  const initialScrollUserInteractedRef = useRef(false);
  const conversationCreatedBySendRef = useRef(false);

  // Keep a ref in sync so scroll-settle closures always see the current loading state.
  useEffect(() => {
    isConversationLoadingRef.current = isConversationLoading;
  }, [isConversationLoading]);

  // Focus composer once on initial app load when it becomes usable.
  useEffect(() => {
    if (hasFocusedInitialLoadRef.current) return;
    if (isComposerDisabled) return;

    const input = promptAreaRef.current;
    if (!input) return;

    input.focus({ preventScroll: true });
    hasFocusedInitialLoadRef.current = true;
  }, [isComposerDisabled]);

  // Focus composer on explicit request (New Chat). Skipped on touch devices so
  // the on-screen keyboard doesn't pop up unasked.
  useEffect(() => {
    if (!focusComposerSignal || isComposerDisabled) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const frame = requestAnimationFrame(() =>
      promptAreaRef.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, [focusComposerSignal, isComposerDisabled]);

  // Scroll to bottom when user sends a message
  const scrollToBottom = useCallback(() => {
    const container = conversationRef.current;
    if (!container) return;

    // Use setTimeout to ensure the DOM has updated with the new message
    setTimeout(() => {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }, 100);
  }, []);

  // Reset interaction flag when conversation changes.
  // Initial scroll is handled by a dedicated effect so it also works with lazy-loaded messages.
  useEffect(() => {
    const currentId = currentConversation?.id;
    const previousId = previousConversationIdRef.current;

    // Check if this is a real conversation switch (not temp ID -> real ID transition)
    // Temp IDs start with "conv-", real IDs are UUIDs (contain dashes in UUID format)
    const isTempId = (id: string | undefined) => id?.startsWith("conv-");
    const isRealConversationSwitch =
      currentId !== previousId &&
      !(isTempId(previousId) && !isTempId(currentId)); // Not transitioning from temp to real

    // Update the ref
    previousConversationIdRef.current = currentId;

    // Only reset interaction and auto-scroll when truly switching conversations.
    // The first message of a new chat assigns an ID mid-stream; that is not a
    // switch and must not re-arm the sticky initial scroll.
    if (isRealConversationSwitch) {
      const createdBySend =
        conversationCreatedBySendRef.current &&
        messages.some((message) => message.status === "pending");
      conversationCreatedBySendRef.current = false;
      if (!createdBySend) {
        setHasInteracted(false);
        pendingInitialScrollConversationIdRef.current = currentId ?? null;
        initialScrollUserInteractedRef.current = false;
        messageRenderKeysRef.current = new WeakMap();
        messageRenderKeysByIdRef.current.clear();
        nextMessageRenderKeyRef.current = 0;
      }
    }
  }, [currentConversation?.id, messages]);

  useEffect(() => {
    const currentId = currentConversation?.id;
    if (!currentId) return;
    if (pendingInitialScrollConversationIdRef.current !== currentId) return;

    // If initial loading completed with no messages, clear the pending initial scroll.
    if (!isConversationLoading && messages.length === 0) {
      pendingInitialScrollConversationIdRef.current = null;
      return;
    }

    if (messages.length === 0) return;

    const container = conversationRef.current;
    if (!container) return;
    const observedContent = container.firstElementChild;
    let settleTimeoutId: number | null = null;

    const scrollToConversationBottom = () => {
      container.scrollTop = container.scrollHeight;
    };

    const clearPendingInitialScroll = () => {
      if (pendingInitialScrollConversationIdRef.current === currentId) {
        pendingInitialScrollConversationIdRef.current = null;
      }
    };

    const scheduleSettle = () => {
      if (settleTimeoutId !== null) {
        window.clearTimeout(settleTimeoutId);
      }

      // Don't start the settle countdown while data is still loading — images and SVGs
      // inside the freshly-loaded messages haven't had a chance to paint yet.
      if (isConversationLoadingRef.current) return;

      settleTimeoutId = window.setTimeout(() => {
        if (initialScrollUserInteractedRef.current) return;
        clearPendingInitialScroll();
      }, 2500);
    };

    const stopStickyInitialScroll = () => {
      initialScrollUserInteractedRef.current = true;
      clearPendingInitialScroll();
    };

    const resizeObserver = new ResizeObserver(() => {
      if (pendingInitialScrollConversationIdRef.current !== currentId) return;
      if (initialScrollUserInteractedRef.current) return;

      scrollToConversationBottom();
      scheduleSettle();
    });

    const mutationObserver = new MutationObserver(() => {
      if (pendingInitialScrollConversationIdRef.current !== currentId) return;
      if (initialScrollUserInteractedRef.current) return;

      scrollToConversationBottom();
      scheduleSettle();
    });

    if (observedContent instanceof HTMLElement) {
      resizeObserver.observe(observedContent);
      mutationObserver.observe(observedContent, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    }

    container.addEventListener("wheel", stopStickyInitialScroll, {
      passive: true,
    });
    container.addEventListener("touchstart", stopStickyInitialScroll, {
      passive: true,
    });
    container.addEventListener("pointerdown", stopStickyInitialScroll);

    scrollToConversationBottom();
    requestAnimationFrame(scrollToConversationBottom);
    scheduleSettle();

    return () => {
      if (settleTimeoutId !== null) {
        window.clearTimeout(settleTimeoutId);
      }

      resizeObserver.disconnect();
      mutationObserver.disconnect();
      container.removeEventListener("wheel", stopStickyInitialScroll);
      container.removeEventListener("touchstart", stopStickyInitialScroll);
      container.removeEventListener("pointerdown", stopStickyInitialScroll);
    };
  }, [currentConversation?.id, messages.length, isConversationLoading]);

  /**
   * Synchronize local model state with the default model setting
   * This ensures the prompt input always reflects the current default model
   */
  const savedModel =
    models.length > 0 && !settingsLoading ? getSingleSetting("defaultModel") : "";
  // Check if saved model is still available in current providers
  const isSavedModelAvailable =
    !!savedModel && models.some((m) => m.id === savedModel);
  // Saved model is no longer available, update to first available
  const fallbackModel =
    savedModel && !isSavedModelAvailable ? models[0].id : "";

  // No default model and no local model: the auto-select hook handles it,
  // which prevents race conditions between auto-select and this component.
  if (isSavedModelAvailable && !model) {
    setModel(savedModel); // Sync is only needed if no local model is set
  } else if (fallbackModel && model !== fallbackModel) {
    setModel(fallbackModel);
  }

  useEffect(() => {
    if (!fallbackModel) return;
    updateSingleSetting("defaultModel", fallbackModel).catch((error) => {
      console.error("Failed to update default model setting:", error);
    });
    console.warn(
      `Saved model "${savedModel}" is no longer available. Falling back to "${fallbackModel}".`,
    );
  }, [fallbackModel, savedModel, updateSingleSetting]);

  /**
   * Handle model selection change and persist to settings
   * Updates both local state and saves preference to backend
   * This ensures the model choice is remembered across sessions
   */
  const handleModelChange = async (newModel: string) => {
    setModel(newModel);

    // Default model should only be updated from settings
    // try {
    //   await updateSingleSetting("defaultModel", newModel);
    // } catch (error) {
    //   console.error("Failed to save model preference:", error);
    // }
  };

  // Check if there are any pending messages
  const hasPendingMessages = messages.some(
    (message) => message.status === "pending",
  );

  // Escape stops an in-flight response. Skipped where Escape already has a
  // meaning: open dialogs/menus/pickers, and fields with their own handler
  // (conversation search, rename, inline edit) — but not the composer, where
  // Escape is free and stopping mid-draft is the expected behaviour.
  useEffect(() => {
    if (!hasPendingMessages) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      // Radix surfaces own Escape while open; don't cancel underneath them.
      const openOverlay = document.querySelector(
        '[role="dialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]',
      );
      if (openOverlay) return;

      const target = e.target instanceof Element ? e.target : null;
      const field = target?.closest(
        'input, textarea, [contenteditable="true"]',
      );
      if (field && !field.hasAttribute("data-chat-composer")) return;

      e.preventDefault();
      void onCancelStream();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasPendingMessages, onCancelStream]);

  // Check if there are recent error messages (within last 2 messages)
  const hasRecentError = messages.slice(-2).some((message) => !!message.error);

  // Validate selected model exists in the loaded models list
  const isModelValid = useMemo(() => {
    return !!model && models.some((m) => m.id === model);
  }, [model, models]);

  // Clear inline warning when model becomes valid
  // (no-op — model warning state removed)

  const handleSend = useCallback(
    (message: string, attachments?: Attachment[]) => {
      if (!onSendMessage(message, webSearch, model, attachments)) return false;
      setHasInteracted(true);
      initialScrollUserInteractedRef.current = true;
      pendingInitialScrollConversationIdRef.current = null;
      if (!currentConversation?.id) {
        conversationCreatedBySendRef.current = true;
      }
      if (messages.length > 0) scrollToBottom();
      return true;
    },
    [
      messages.length,
      webSearch,
      model,
      scrollToBottom,
      onSendMessage,
      currentConversation?.id,
    ],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current++;
    if (e.dataTransfer?.types.includes("Files")) {
      setIsDragOver(true);
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDragOver(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounterRef.current = 0;
      setIsDragOver(false);

      if (isComposerDisabled || hasPendingMessages) return;

      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        promptAreaRef.current?.addFiles(files);
      }
    },
    [isComposerDisabled, hasPendingMessages],
  );

  // Text selection → Reply button (show after mouseup or touchend). Selections
  // inside an open document preview qualify too, so the button is portalled
  // and positioned in viewport coordinates.
  const showReplyForSelection = useCallback((placement: "above" | "below") => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString().trim()) {
      return;
    }

    const anchorNode = selection.anchorNode;
    if (!anchorNode) return;
    const inConversation =
      conversationRef.current?.contains(anchorNode) ?? false;
    const anchorElement =
      anchorNode.nodeType === Node.ELEMENT_NODE
        ? (anchorNode as Element)
        : anchorNode.parentElement;
    const inDocument = anchorElement?.closest("[data-quote-source]") != null;
    if (!inConversation && !inDocument) return;

    const rect = selection.getRangeAt(0).getBoundingClientRect();

    replyPlacementRef.current = placement;
    setReplySelection({
      text: selection.toString().trim(),
      x: rect.left + rect.width / 2,
      y: placement === "above" ? rect.top : rect.bottom,
      placement,
    });
  }, []);

  const handleMouseUp = useCallback(() => {
    setTimeout(() => showReplyForSelection("above"), 10);
  }, [showReplyForSelection]);

  const handleTouchEnd = useCallback(() => {
    // Longer delay on touch to let native selection handles settle
    setTimeout(() => showReplyForSelection("below"), 300);
  }, [showReplyForSelection]);

  // Clear reply button when selection is cleared (click/tap elsewhere)
  const handleMouseDown = useCallback((e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("[data-reply-btn]")) return;
    setReplySelection(null);
  }, []);

  const handleTouchStart = useCallback((e: TouchEvent) => {
    if ((e.target as HTMLElement).closest("[data-reply-btn]")) return;
    setReplySelection(null);
  }, []);

  // Track last known placement so we can restore after scroll
  const replyPlacementRef = useRef<"above" | "below">("above");

  // Hide on scroll, reposition when scroll stops
  const scrollTimeoutRef = useRef<number | null>(null);
  const [replyHidden, setReplyHidden] = useState(false);

  const handleConversationScroll = useCallback(() => {
    if (!replySelection) return;
    setReplyHidden(true);
    if (scrollTimeoutRef.current) window.clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = window.setTimeout(() => {
      // Recalculate position after scroll settles
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.toString().trim()) {
        setReplySelection(null);
        setReplyHidden(false);
        return;
      }
      showReplyForSelection(replyPlacementRef.current);
      setReplyHidden(false);
    }, 150);
  }, [replySelection, showReplyForSelection]);

  useEffect(() => {
    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("touchend", handleTouchEnd);
    // Capture phase so scrolling any panel, the preview included, hides it.
    document.addEventListener("scroll", handleConversationScroll, true);
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("touchstart", handleTouchStart);
    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("touchend", handleTouchEnd);
      document.removeEventListener("scroll", handleConversationScroll, true);
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("touchstart", handleTouchStart);
      if (scrollTimeoutRef.current) window.clearTimeout(scrollTimeoutRef.current);
    };
  }, [handleMouseUp, handleTouchEnd, handleMouseDown, handleTouchStart, handleConversationScroll]);

  const handleReply = useCallback(() => {
    if (!replySelection) return;
    const quoted = replySelection.text
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    promptAreaRef.current?.insertText(`${quoted}\n\n`);
    // preventScroll: focusing the composer must not let the browser pan the
    // visual viewport to reveal it; the keyboard inset handles that itself.
    promptAreaRef.current?.focus({ preventScroll: true });
    setReplySelection(null);
    window.getSelection()?.removeAllRanges();
  }, [replySelection]);

  const copyMessage = useCallback(
    (messageId: string | null, fallbackContent: string) => {
      const element = messageId
        ? editableMessageRefs.current[messageId]?.getContentElement()
        : null;

      if (element) {
        const range = document.createRange();
        range.selectNodeContents(element);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        // execCommand('copy') is deprecated but remains the only way to copy
        // a live selection with full computed styles (fonts, tables, colours, etc.).
        // The modern Clipboard API does not support selection-based copying.
        const success = document.execCommand("copy");
        selection?.removeAllRanges();
        if (!success) {
          navigator.clipboard.writeText(fallbackContent).catch(console.error);
        }
      } else {
        navigator.clipboard.writeText(fallbackContent).catch(console.error);
      }
    },
    [],
  );

  // Releases the audio element, request and object URL (no state updates).
  const releaseReadAloud = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current = null;
    }
    if (ttsObjectUrlRef.current) {
      URL.revokeObjectURL(ttsObjectUrlRef.current);
      ttsObjectUrlRef.current = null;
    }
  }, []);

  const stopReadAloud = useCallback(() => {
    releaseReadAloud();
    setSpeakingMessageId(null);
    setTtsLoadingMessageId(null);
  }, [releaseReadAloud]);

  useEffect(() => {
    return () => {
      stopReadAloud();
    };
  }, [stopReadAloud]);

  // Stop playback when switching conversations
  const conversationId = currentConversation?.id;
  const [ttsConversationId, setTtsConversationId] = useState(conversationId);
  if (conversationId !== ttsConversationId) {
    setTtsConversationId(conversationId);
    setSpeakingMessageId(null);
    setTtsLoadingMessageId(null);
    setTtsErrorMessageId(null);
  }
  useEffect(() => {
    releaseReadAloud();
  }, [conversationId, releaseReadAloud]);

  // Auto-mounted conversation files for browser_sandbox: the model only sees a filesystem.
  const conversationFileIds = useMemo(
    () => collectConversationFileIds(messages),
    [messages],
  );

  const handleReadAloud = useCallback(
    async (message: FrontendMessage) => {
      if (message.role !== "assistant") return;
      if (!getMessageFullText(message).trim()) return;
      // Backend numeric id required for GET /api/tts/messages/{id}
      if (!/^\d+$/.test(message.id)) return;

      // Toggle off if this message is already speaking or loading
      if (
        speakingMessageId === message.id ||
        ttsLoadingMessageId === message.id
      ) {
        stopReadAloud();
        return;
      }

      stopReadAloud();
      setTtsErrorMessageId(null);
      setTtsLoadingMessageId(message.id);

      const abort = new AbortController();
      ttsAbortRef.current = abort;

      try {
        const blob = await synthesizeMessageSpeech(message.id, abort.signal);
        if (abort.signal.aborted) return;

        const objectUrl = URL.createObjectURL(blob);
        ttsObjectUrlRef.current = objectUrl;
        const audio = new Audio(objectUrl);
        ttsAudioRef.current = audio;

        audio.onended = () => {
          stopReadAloud();
        };
        audio.onerror = () => {
          setTtsErrorMessageId(message.id);
          stopReadAloud();
        };

        setTtsLoadingMessageId(null);
        setSpeakingMessageId(message.id);
        await audio.play();
      } catch (err) {
        if (abort.signal.aborted) return;
        console.error("Read aloud failed:", err);
        setTtsErrorMessageId(message.id);
        stopReadAloud();
      }
    },
    [speakingMessageId, ttsLoadingMessageId, stopReadAloud],
  );

  const handleRetryMessage = useCallback(
    async (messageId: string) => {
      // Prevent retry when model is invalid
      if (!isModelValid) {
        return;
      }

      // Match send-message behavior: keep extra bottom space and move viewport
      // so the retried streaming response stays in view.
      setHasInteracted(true);
      initialScrollUserInteractedRef.current = true;
      pendingInitialScrollConversationIdRef.current = null;
      scrollToBottom();

      setRetryingMessageId(messageId);
      try {
        await onRetryMessage(messageId, model);
      } finally {
        setRetryingMessageId(null);
      }
    },
    [isModelValid, scrollToBottom, onRetryMessage, model],
  );

  const handleUpdateMessage = async (messageId: string, newContent: string) => {
    setUpdatingMessageId(messageId);
    try {
      await onUpdateMessage(messageId, newContent);
      setEditingMessageId(null);
    } catch (error) {
      console.error("Failed to update message:", error);
    } finally {
      setUpdatingMessageId(null);
    }
  };

  // Create a simple cache for branch info that only updates when conversation data changes
  const branchInfoCache = useMemo(() => {
    const cache = new Map<string, { branchInfo: any; parentId: number }>();

    // Pre-compute branch info for all messages to avoid repeated calculations
    for (const message of messages) {
      if (message.role === "assistant") {
        const messageId = parseInt(message.id);
        // messages may be undefined until fetched — use optional chaining
        const assistantMessage =
          currentConversation?.backendConversation?.messages?.[messageId];

        if (assistantMessage?.parentId) {
          const parentId = assistantMessage.parentId;
          const branchInfo = getBranchInfo(parentId);
          cache.set(message.id, { branchInfo, parentId });
        } else {
          // For messages not yet in backend conversation (newly added), provide default info
          cache.set(message.id, {
            branchInfo: { count: 1, activeIndex: 0, hasMultiple: false },
            parentId: messageId,
          });
        }
      } else {
        cache.set(message.id, {
          branchInfo: { count: 1, activeIndex: 0, hasMultiple: false },
          parentId: parseInt(message.id),
        });
      }
    }

    return cache;
    // getBranchInfo reads mutable manager state, so activeBranches is kept as the invalidation key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    messages,
    currentConversation?.backendConversation,
    currentConversation?.activeBranches,
    getBranchInfo,
  ]);

  const renderMessageActions = useCallback(
    (message: FrontendMessage) => {
      // If assistant message is pending, replace action buttons with a small spinner
      if (message.role === "assistant" && message.status === "pending") {
        return (
          <div className="flex items-center py-2 text-muted-foreground">
            <Loader size={16} />
          </div>
        );
      }
      const messageInfo = branchInfoCache.get(message.id);
      if (!messageInfo) return null;

      const { branchInfo, parentId } = messageInfo;

      return (
        <div className="flex items-center gap-2">
          {/* Action buttons */}
          <Actions className="opacity-60 hover:opacity-100 transition-opacity">
            {message.status !== "pending" &&
              editingMessageId !== message.id && (
                <Action
                  tooltip="Edit message"
                  onClick={() => setEditingMessageId(message.id)}
                  disabled={updatingMessageId === message.id}
                >
                  <EditIcon className="size-4" />
                </Action>
              )}

            {editingMessageId === message.id && (
              <>
                <Action
                  tooltip="Save changes"
                  onClick={() =>
                    editableMessageRefs.current[message.id]?.triggerSave()
                  }
                  disabled={updatingMessageId === message.id}
                >
                  <CheckIcon className="size-4" />
                </Action>
                <Action
                  tooltip="Cancel editing"
                  onClick={() => setEditingMessageId(null)}
                  disabled={updatingMessageId === message.id}
                >
                  <XIcon className="size-4" />
                </Action>
              </>
            )}

            <Action
              tooltip={message.error ? "Copy error" : "Copy message"}
              onClick={() => {
                const fullText = getMessageFullText(message);
                // Rich copy only covers the final text block; messages with
                // text between tool calls are copied as markdown instead.
                const singleBlock = fullText === (message.content || "").trim();
                copyMessage(
                  message.error || !singleBlock ? null : message.id,
                  message.error ? message.error || "Error occurred" : fullText,
                );
              }}
            >
              <CopyIcon className="size-4" />
            </Action>

            {message.role === "assistant" &&
              !message.error &&
              getMessageFullText(message) &&
              message.status !== "pending" && (
                <Action
                  tooltip={
                    ttsErrorMessageId === message.id
                      ? "Read aloud failed — check TTS model in Settings → Media"
                      : speakingMessageId === message.id
                        ? "Stop reading"
                        : ttsLoadingMessageId === message.id
                          ? "Loading audio…"
                          : "Read aloud"
                  }
                  onClick={() => handleReadAloud(message)}
                  disabled={
                    ttsLoadingMessageId !== null &&
                    ttsLoadingMessageId !== message.id
                  }
                  className={
                    ttsErrorMessageId === message.id
                      ? "text-destructive hover:text-destructive-foreground hover:bg-destructive"
                      : speakingMessageId === message.id
                        ? "text-primary"
                        : ""
                  }
                >
                  {ttsLoadingMessageId === message.id ? (
                    <div className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : speakingMessageId === message.id ? (
                    <SquareIcon className="size-4" />
                  ) : (
                    <Volume2Icon className="size-4" />
                  )}
                </Action>
              )}

            {message.role === "assistant" && message.status !== "pending" && (
              <Action
                tooltip={
                  message.error
                    ? "Retry getting response"
                    : "Regenerate response"
                }
                onClick={() => handleRetryMessage(message.id)}
                disabled={
                  retryingMessageId === message.id ||
                  !isModelValid ||
                  models.length === 0
                }
                className={
                  message.error
                    ? "text-destructive hover:text-destructive-foreground hover:bg-destructive"
                    : ""
                }
              >
                {retryingMessageId === message.id ? (
                  <div className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <RotateCcwIcon className="size-4" />
                )}
              </Action>
            )}

            {/* Info button showing model / tokens / context / speed (assistant only) */}
            {message.role === "assistant" && (
              <Action
                tooltip={`${message.model || "model unknown"}
								Tokens: ${message.tokenCount ? `${Math.round(message.tokenCount * 0.001 * 10) / 10}` : "0"}k
								Context: ${message.contextSize ? `${Math.round(message.contextSize * 0.001 * 10) / 10}` : "0"}k
								Speed: ${message.speed !== undefined ? `${message.speed}` : "0"} t/s`}
                aria-label="Message metadata"
              >
                <InfoIcon className="size-4" />
              </Action>
            )}
          </Actions>

          {/* Branch navigation for assistant messages with multiple branches */}
          {message.role === "assistant" && branchInfo.hasMultiple && (
            <BranchNavigation
              currentIndex={branchInfo.activeIndex}
              totalCount={branchInfo.count}
              onPrevious={() => {
                const newIndex = Math.max(0, branchInfo.activeIndex - 1);
                onSwitchBranch(parentId, newIndex);
              }}
              onNext={() => {
                const newIndex = Math.min(
                  branchInfo.count - 1,
                  branchInfo.activeIndex + 1,
                );
                onSwitchBranch(parentId, newIndex);
              }}
            />
          )}
        </div>
      );
    },
    [
      branchInfoCache,
      editingMessageId,
      updatingMessageId,
      retryingMessageId,
      speakingMessageId,
      ttsLoadingMessageId,
      ttsErrorMessageId,
      isModelValid,
      models.length,
      onSwitchBranch,
      handleRetryMessage,
      handleReadAloud,
      copyMessage,
      setEditingMessageId,
      editableMessageRefs,
    ],
  );

  const renderMessageContent = (message: FrontendMessage) => {
    if (message.error) {
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-destructive">
            <AlertCircleIcon className="size-4 flex-shrink-0" />
            <span className="font-medium">
              {message.role === "assistant"
                ? "Failed to get response"
                : "Failed to send message"}
            </span>
          </div>
          <div className="text-base text-destructive/80">
            {message.error || "An unknown error occurred"}
          </div>
        </div>
      );
    }

    return (
      <EditableMessage
        ref={(ref) => {
          if (ref) {
            editableMessageRefs.current[message.id] = ref;
          }
        }}
        content={message.content}
        status={message.status}
        isEditing={editingMessageId === message.id}
        onSave={(newContent) => handleUpdateMessage(message.id, newContent)}
        onCancel={() => setEditingMessageId(null)}
        disabled={updatingMessageId === message.id}
      />
    );
  };

  const getMessageKey = (message: FrontendMessage) => {
    let messageKey = messageRenderKeysRef.current.get(message);
    if (!messageKey) {
      messageKey = messageRenderKeysByIdRef.current.get(message.id);
      if (!messageKey) {
        messageKey = `msg-${nextMessageRenderKeyRef.current++}`;
      }
      messageRenderKeysRef.current.set(message, messageKey);
    }
    messageRenderKeysByIdRef.current.set(message.id, messageKey);
    return messageKey;
  };

  const renderMessage = (message: FrontendMessage) => {
    const hasAttachments =
      message.attachments && message.attachments.length > 0;

    return (
      <div className="chat-message-container">
        {/* Render message with optional attachments in a single component to manage margins better */}
        <MessageComponent
          from={message.role}
          status={message.status}
          error={message.error}
          className={message.role === "user" ? "pb-1" : ""}
        >
          <div
            className={cn(
              "flex flex-col gap-3 w-full",
              message.role === "user" ? "items-end" : "items-start",
            )}
          >
            {/* Render attachments first if they exists */}
            {hasAttachments && (
              <AttachmentMessage
                attachments={message.attachments}
                role={message.role}
              />
            )}

            {/* Render main message content */}
            <MessageContent content={message.content}>
              {message.role === "user" ? (
                renderMessageContent(message)
              ) : (
                <div className="space-y-4">
                  {/* Segments only append at the end while streaming, so
                      index keys keep earlier bars mounted (open state). */}
                  {buildMessageTimeline(message).map((segment, index) =>
                    segment.kind === "steps" ? (
                      <ThoughtsToolsGroup
                        key={`segment-${index}`}
                        steps={segment.steps}
                        isStreaming={segment.isStreaming}
                        settingsData={settingsData}
                        conversationFileIds={conversationFileIds}
                      />
                    ) : segment.isFinal ? (
                      <Fragment key={`segment-${index}`}>
                        {renderMessageContent(message)}
                      </Fragment>
                    ) : (
                      <Response key={`segment-${index}`}>{segment.text}</Response>
                    ),
                  )}
                  {renderMessageActions(message)}
                </div>
              )}
            </MessageContent>
          </div>
        </MessageComponent>

        {message.role === "user" && message.status !== "pending" && (
          <div className="flex justify-end">
            {renderMessageActions(message)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0 relative"
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drop overlay */}
      <div
        className={cn(
          "absolute inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm transition-all duration-200 ease-out pointer-events-none",
          isDragOver ? "opacity-100 visible" : "opacity-0 invisible",
        )}
      >
        <div
          className={cn(
            "flex flex-col items-center gap-3 text-muted-foreground transition-transform duration-200 ease-out",
            isDragOver ? "scale-100" : "scale-95",
          )}
        >
          <div className="rounded-full bg-secondary p-4">
            <UploadIcon className="size-6" />
          </div>
          <span className="text-sm font-medium">Drop files to attach</span>
        </div>
      </div>
      <Conversation ref={conversationRef} className="flex-1 relative">
        {messages.length === 0 && !isConversationLoading ? (
          <div className="h-full flex items-center justify-center">
            <Welcome
              stats={stats}
              isLoading={isAuthChecking}
              onboardingStep={onboardingStep}
              onSkipOnboarding={skipMcpOnboarding}
              message={
                isAuthChecking
                  ? undefined
                  : isAuthenticated
                    ? "Here is a glimpse of your previous interactions"
                    : "Sign in from the sidebar to load your conversations and start chatting"
              }
            />
          </div>
        ) : (
          <ConversationContent className="chat-interface w-full max-w-3xl mx-auto !px-3 sm:!px-5 lg:!px-3 lg:!pt-14">
            {messages.map((message, index) => {
              const stableKey = getMessageKey(message);
              return (
                <div
                  key={stableKey}
                  data-index={index}
                  style={{ paddingBottom: "16px" }}
                >
                  {renderMessage(message)}
                </div>
              );
            })}
            {hasInteracted && (
              <div
                data-chat-tail=""
                style={{
                  // Replaced with a px value by Conversation from the real
                  // scroll viewport once it is measured.
                  minHeight: `calc(100dvh - ${CHAT_TAIL_SPACE}px)`,
                }}
              />
            )}
          </ConversationContent>
        )}
        {replySelection &&
          !replyHidden &&
          createPortal(
            <button
              type="button"
              data-reply-btn
              onMouseDown={(e) => {
                e.preventDefault();
                handleReply();
              }}
              className="fixed z-50 flex items-center gap-1.5 rounded-md border bg-input/60 px-2.5 py-1.5 text-sm font-medium shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input hover:bg-input backdrop-blur-sm animate-fade-in transition-colors !duration-100"
              style={{
                left: `${replySelection.x}px`,
                top: `${replySelection.y}px`,
                transform:
                  replySelection.placement === "above"
                    ? "translate(-50%, calc(-100% - 8px))"
                    : "translate(-50%, 8px)",
              }}
            >
              <ReplyIcon className="size-3.5" />
              Reply
            </button>,
            document.body,
          )}
        <ConversationScrollButton />
      </Conversation>

      <PromptArea
        ref={promptAreaRef}
        onSend={handleSend}
        placeholder={"Ask anything here ..."}
        isDisabled={isComposerDisabled}
        models={models}
        modelsLoading={modelsLoading}
        model={model}
        onModelChange={handleModelChange}
        settingsLoading={settingsLoading}
        isModelValid={isModelValid}
        hasPendingMessages={hasPendingMessages}
        hasRecentError={hasRecentError}
        onStop={onCancelStream}
        isAuthenticated={isAuthenticated}
      />
    </div>
  );
};
