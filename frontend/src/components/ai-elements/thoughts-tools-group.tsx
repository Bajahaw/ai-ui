import { createElement, useEffect, useMemo, useState } from "react";
import { BrainIcon, ClockIcon } from "lucide-react";
import {
  getFaviconUrl,
  getToolCallIconSourceUrl,
  getToolIcon,
} from "@/lib/toolIcons";
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from "@/components/ai-elements/reasoning";
import {
  Tool,
  ToolApproval,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  MCPServerResponse,
  Tool as ToolDefinition,
  ToolCall,
} from "@/lib/api/types";
import type { TimelineStep } from "@/lib/messageTimeline";
import {
  ToolCallDisplayState,
  getToolCallDisplayState,
} from "@/lib/toolCallState";
import { cn } from "@/lib/utils";
import { runBrowserSandbox } from "@/lib/sandbox/runner";
import { resolveToolCallDisplay } from "@/lib/toolCallDisplay";
import { Badge } from "../ui/badge";

type SettingsDataLike = {
  tools: ToolDefinition[];
  mcpServers: MCPServerResponse[];
};

type ThoughtsToolsGroupProps = {
  // Ordered reasoning/tool steps of one bar (between two assistant texts).
  steps: TimelineStep[];
  // True only for the bar the model is currently working in.
  isStreaming: boolean;
  settingsData: SettingsDataLike;
  className?: string;
  conversationFileIds?: string[];
};

const MAX_VISIBLE_TOOL_ICONS = 3;
const ICON_CHIP_CLASS =
  "flex size-4.5 items-center justify-center overflow-hidden rounded-full border bg-muted";

const safeParseJSON = (jsonString: string | undefined) => {
  if (!jsonString) return {};

  try {
    return JSON.parse(jsonString);
  } catch (e) {
    console.error("Failed to parse JSON:", e);
    return { error: "Invalid JSON", raw: jsonString };
  }
};

const ToolCallItem = ({
  toolCall,
  settingsData,
  conversationFileIds,
}: {
  toolCall: ToolCall;
  settingsData: SettingsDataLike;
  conversationFileIds?: string[];
}) => {
  const display = resolveToolCallDisplay(toolCall);
  const iconTool = settingsData.tools.find(
    (candidate) => candidate.name === display.iconName,
  );
  const initialState = getToolCallDisplayState(toolCall, settingsData.tools);

  const [localState, setLocalState] =
    useState<ToolCallDisplayState>(initialState);
  const [prevInitialState, setPrevInitialState] = useState(initialState);

  if (initialState !== prevInitialState) {
    setPrevInitialState(initialState);
    setLocalState(initialState);
  }

  return (
    <Tool key={toolCall.id} defaultOpen={false}>
      <ToolHeader
        type={display.name}
        iconName={display.iconName}
        state={localState}
        mcpUrl={getToolCallIconSourceUrl(
          display.iconName,
          display.iconArgs,
          iconTool?.mcp_server_id
            ? settingsData.mcpServers.find(
                (mcpServer) => mcpServer.id === iconTool.mcp_server_id,
              )?.endpoint
            : undefined,
        )}
      />
      <ToolContent>
        <ToolInput input={safeParseJSON(display.args)} />
        {localState === "awaiting-approval" && (
          <ToolApproval
            toolCallId={toolCall.id}
            onAction={(approved) => {
              if (approved) {
                setLocalState("input-available");
                // browser_sandbox executes client-side: approval is the
                // trigger to run, now that the backend is waiting for us.
                // Conversation files are auto-mounted; the model only sees a filesystem.
                if (toolCall.name === "browser_sandbox") {
                  void runBrowserSandbox(
                    toolCall,
                    undefined,
                    conversationFileIds,
                    settingsData.tools,
                  );
                }
              }
            }}
          />
        )}
        {toolCall.tool_output && (
          <ToolOutput output={toolCall.tool_output} errorText={undefined} />
        )}
      </ToolContent>
    </Tool>
  );
};

const getIconSourceUrlForToolCall = (
  toolCall: ToolCall,
  settingsData: SettingsDataLike,
) => {
  const display = resolveToolCallDisplay(toolCall);
  const iconTool = settingsData.tools.find(
    (candidate) => candidate.name === display.iconName,
  );
  const mcpEndpoint = iconTool?.mcp_server_id
    ? settingsData.mcpServers.find(
        (mcpServer) => mcpServer.id === iconTool.mcp_server_id,
      )?.endpoint
    : undefined;

  return getToolCallIconSourceUrl(
    display.iconName,
    display.iconArgs,
    mcpEndpoint,
  );
};

const ToolSummaryIcon = ({
  toolCall,
  settingsData,
}: {
  toolCall: ToolCall;
  settingsData: SettingsDataLike;
}) => {
  // Remember which URL failed so a new URL gets a fresh attempt
  const [failedUrl, setFailedUrl] = useState<string | undefined>();
  const display = useMemo(() => resolveToolCallDisplay(toolCall), [toolCall]);
  const iconSourceUrl = useMemo(
    () => getIconSourceUrlForToolCall(toolCall, settingsData),
    [toolCall, settingsData],
  );
  const faviconUrl = useMemo(
    () => (failedUrl !== iconSourceUrl ? getFaviconUrl(iconSourceUrl) : null),
    [iconSourceUrl, failedUrl],
  );

  if (!faviconUrl) {
    return (
      <span className={ICON_CHIP_CLASS} aria-hidden="true">
        {createElement(getToolIcon(display.iconName), {
          className: "size-3 text-muted-foreground",
        })}
      </span>
    );
  }

  return (
    <span className={ICON_CHIP_CLASS} aria-hidden="true">
      <img
        src={faviconUrl}
        className="size-full object-cover"
        onError={() => setFailedUrl(iconSourceUrl)}
        alt={`${display.iconName} icon`}
      />
    </span>
  );
};

export const ThoughtsToolsGroup = ({
  steps,
  isStreaming,
  settingsData,
  className,
  conversationFileIds,
}: ThoughtsToolsGroupProps) => {
  const toolCalls = useMemo(
    () =>
      steps.flatMap((step) => (step.kind === "tool" ? [step.toolCall] : [])),
    [steps],
  );
  const hasReasoning = steps.some((step) => step.kind === "reasoning");

  const toolStates = useMemo(
    () =>
      toolCalls.map((toolCall) =>
        getToolCallDisplayState(toolCall, settingsData.tools),
      ),
    [toolCalls, settingsData.tools],
  );

  const hasAwaitingApproval = toolStates.some(
    (toolState) => toolState === "awaiting-approval",
  );

  const [isOpen, setIsOpen] = useState(() => hasAwaitingApproval);
  const [prevAwaitingApproval, setPrevAwaitingApproval] =
    useState(hasAwaitingApproval);

  if (hasAwaitingApproval !== prevAwaitingApproval) {
    setPrevAwaitingApproval(hasAwaitingApproval);
    if (hasAwaitingApproval) {
      setIsOpen(true);
    }
  }

  // Force tool call text to be visible for a brief moment even if it completes instantly.
  // Holds the tool count whose 1.5s window has elapsed; a new call reopens the window.
  const toolCallCount = toolCalls.length;
  const [expiredToolCallCount, setExpiredToolCallCount] = useState<
    number | null
  >(null);

  useEffect(() => {
    if (toolCallCount === 0) return;
    const timer = setTimeout(() => {
      setExpiredToolCallCount(toolCallCount);
    }, 1500); // 1.5s delay
    return () => clearTimeout(timer);
  }, [toolCallCount]);

  const briefToolName =
    toolCallCount > 0 && expiredToolCallCount !== toolCallCount
      ? toolCalls[toolCallCount - 1].name
      : null;

  if (!hasReasoning && toolCalls.length === 0) {
    return null;
  }

  const visibleToolCalls = toolCalls.slice(-MAX_VISIBLE_TOOL_ICONS);

  const lastToolCall = toolCalls[toolCalls.length - 1];
  const isCallingTool = lastToolCall && !lastToolCall.tool_output;
  const displayToolName =
    briefToolName || (isCallingTool ? lastToolCall.name : null);

  const statusText = isStreaming
    ? displayToolName
      ? `Calling ${displayToolName}...`
      : hasReasoning
        ? "Thinking..."
        : "Thoughts and tools"
    : "Thoughts and tools";

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className={cn("not-prose mb-2 rounded-md", className)}
    >
      <CollapsibleTrigger className="flex w-full items-center text-sm text-muted-foreground">
        <div className="flex min-w-0 items-center gap-2">
          {hasReasoning && (
            <BrainIcon
              className={cn(
                "size-4",
                "text-muted-foreground",
                isStreaming && "animate-pulse",
              )}
              aria-hidden="true"
            />
          )}
          {visibleToolCalls.length > 0 && (
            <div className="flex items-center -space-x-1.5">
              {visibleToolCalls.map((toolCall) => (
                <ToolSummaryIcon
                  key={`tool-icon-${toolCall.id}`}
                  toolCall={toolCall}
                  settingsData={settingsData}
                />
              ))}
            </div>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <div className="relative flex h-5 items-center overflow-hidden">
              <span
                key={statusText}
                className="truncate animate-in fade-in slide-in-from-bottom-2 duration-300"
              >
                {statusText}
              </span>
            </div>
            {hasAwaitingApproval && (
              <Badge
                className="rounded-full text-xs text-muted-foreground"
                variant="outline"
              >
                <ClockIcon className="mr-1 size-3 text-orange-500" />
                Awaiting Approval
              </Badge>
            )}
          </div>
        </div>
      </CollapsibleTrigger>

      <CollapsibleContent
        className={cn(
          "mt-3 space-y-2 overflow-hidden",
          "data-[state=open]:animate-in data-[state=closed]:animate-out",
          "data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2",
          "data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2",
        )}
      >
        {steps.map((step, index) =>
          step.kind === "reasoning" ? (
            <Reasoning
              key={`reasoning-${index}`}
              isStreaming={step.isStreaming}
              duration={step.duration}
              defaultOpen={false}
            >
              <ReasoningTrigger />
              <ReasoningContent>{step.text}</ReasoningContent>
            </Reasoning>
          ) : (
            <ToolCallItem
              key={step.toolCall.id}
              toolCall={step.toolCall}
              settingsData={settingsData}
              conversationFileIds={conversationFileIds}
            />
          ),
        )}
      </CollapsibleContent>
    </Collapsible>
  );
};
