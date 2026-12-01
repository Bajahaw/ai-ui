import type { ToolCall } from "@/lib/api/types";

export type DisplayToolCall = {
  name: string;
  args: string | undefined;
  // True when this call was a call_tool wrapper around another tool.
  wrapped: boolean;
};

const asIs = (toolCall: Pick<ToolCall, "name" | "args">): DisplayToolCall => ({
  name: toolCall.name,
  args: toolCall.args,
  wrapped: false,
});

/**
 * Resolves the tool a call should be displayed as. call_tool forwards to a
 * deferred tool, so the UI shows the target's name, icon and arguments
 * instead of the wrapper's. Both nested objects and stringified nested JSON
 * are accepted.
 */
export const unwrapToolCall = (
  toolCall: Pick<ToolCall, "name" | "args">,
): DisplayToolCall => {
  if (toolCall.name !== "call_tool" || !toolCall.args) {
    return asIs(toolCall);
  }

  try {
    const parsed = JSON.parse(toolCall.args) as {
      name?: unknown;
      args?: unknown;
    };
    if (typeof parsed.name !== "string" || !parsed.name.trim()) {
      return asIs(toolCall);
    }

    let args: string;
    if (typeof parsed.args === "string") {
      args = parsed.args;
    } else if (parsed.args === undefined || parsed.args === null) {
      args = "{}";
    } else {
      args = JSON.stringify(parsed.args);
    }

    return { name: parsed.name.trim(), args, wrapped: true };
  } catch {
    return asIs(toolCall);
  }
};
