import { describe, expect, it } from "vitest";
import { unwrapToolCall } from "@/lib/toolCallDisplay";

describe("unwrapToolCall", () => {
  it("leaves ordinary tool calls alone", () => {
    expect(
      unwrapToolCall({ name: "search_document", args: '{"query":"x"}' }),
    ).toEqual({
      name: "search_document",
      args: '{"query":"x"}',
      wrapped: false,
    });
  });

  it("unwraps a call_tool with nested object args", () => {
    expect(
      unwrapToolCall({
        name: "call_tool",
        args: '{"name":"notion_create_page","args":{"title":"Notes"}}',
      }),
    ).toEqual({
      name: "notion_create_page",
      args: '{"title":"Notes"}',
      wrapped: true,
    });
  });

  it("unwraps stringified nested args", () => {
    expect(
      unwrapToolCall({
        name: "call_tool",
        args: '{"name":"notion_create_page","args":"{\\"title\\":\\"Notes\\"}"}',
      }),
    ).toEqual({
      name: "notion_create_page",
      args: '{"title":"Notes"}',
      wrapped: true,
    });
  });

  it("defaults missing args to an empty object", () => {
    expect(
      unwrapToolCall({ name: "call_tool", args: '{"name":"list_tools"}' }),
    ).toEqual({ name: "list_tools", args: "{}", wrapped: true });
  });

  it("falls back when the wrapper arguments are malformed", () => {
    expect(
      unwrapToolCall({ name: "call_tool", args: "not json" }),
    ).toEqual({ name: "call_tool", args: "not json", wrapped: false });
    expect(
      unwrapToolCall({ name: "call_tool", args: '{"name":42}' }),
    ).toEqual({ name: "call_tool", args: '{"name":42}', wrapped: false });
  });
});
