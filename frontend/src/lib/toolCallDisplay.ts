import type { ToolCall } from "@/lib/api/types";

export type DisplayToolCall = {
  // Name and arguments exactly as shown in the UI. call_tool is shown as
  // itself; only the icon is borrowed from the forwarded tool.
  name: string;
  args: string | undefined;
  // Tool whose icon/favicon represents the call.
  iconName: string;
  iconArgs: string | undefined;
};

/**
 * Resolves how a tool call should be displayed. call_tool forwards to a
 * deferred tool, so its icon is taken from the target, but the wrapper's own
 * name and arguments are kept. Both nested objects and stringified nested
 * JSON are accepted.
 */
export const resolveToolCallDisplay = (
  toolCall: Pick<ToolCall, "name" | "args">,
): DisplayToolCall => {
  const asIs: DisplayToolCall = {
    name: toolCall.name,
    args: toolCall.args,
    iconName: toolCall.name,
    iconArgs: toolCall.args,
  };

  if (toolCall.name !== "call_tool" || !toolCall.args) {
    return asIs;
  }

  try {
    const parsed = JSON.parse(toolCall.args) as {
      name?: unknown;
      args?: unknown;
    };
    if (typeof parsed.name !== "string" || !parsed.name.trim()) {
      return asIs;
    }

    let iconArgs: string;
    if (typeof parsed.args === "string") {
      iconArgs = parsed.args;
    } else if (parsed.args === undefined || parsed.args === null) {
      iconArgs = "{}";
    } else {
      iconArgs = JSON.stringify(parsed.args);
    }

    return { ...asIs, iconName: parsed.name.trim(), iconArgs };
  } catch {
    return asIs;
  }
};
