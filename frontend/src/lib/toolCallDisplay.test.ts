import { describe, expect, it } from "vitest";
import { resolveToolCallDisplay } from "@/lib/toolCallDisplay";

describe("resolveToolCallDisplay", () => {
  it("leaves ordinary tool calls alone", () => {
    expect(
      resolveToolCallDisplay({ name: "search_document", args: '{"query":"x"}' }),
    ).toEqual({
      name: "search_document",
      args: '{"query":"x"}',
      iconName: "search_document",
      iconArgs: '{"query":"x"}',
    });
  });

  it("keeps call_tool visible but uses the forwarded tool's icon", () => {
    const args = '{"name":"notion_create_page","args":{"title":"Notes"}}';
    expect(
      resolveToolCallDisplay({
        name: "call_tool",
        args,
      }),
    ).toEqual({
      name: "call_tool",
      args,
      iconName: "notion_create_page",
      iconArgs: '{"title":"Notes"}',
    });
  });

  it("accepts stringified nested args for the icon", () => {
    expect(
      resolveToolCallDisplay({
        name: "call_tool",
        args: '{"name":"notion_create_page","args":"{\\"title\\":\\"Notes\\"}"}',
      }),
    ).toEqual({
      name: "call_tool",
      args: '{"name":"notion_create_page","args":"{\\"title\\":\\"Notes\\"}"}',
      iconName: "notion_create_page",
      iconArgs: '{"title":"Notes"}',
    });
  });

  it("defaults missing icon args to an empty object", () => {
    expect(
      resolveToolCallDisplay({ name: "call_tool", args: '{"name":"list_tools"}' }),
    ).toEqual({
      name: "call_tool",
      args: '{"name":"list_tools"}',
      iconName: "list_tools",
      iconArgs: "{}",
    });
  });

  it("falls back to the wrapper icon when the arguments are malformed", () => {
    expect(
      resolveToolCallDisplay({ name: "call_tool", args: "not json" }),
    ).toEqual({
      name: "call_tool",
      args: "not json",
      iconName: "call_tool",
      iconArgs: "not json",
    });
    expect(
      resolveToolCallDisplay({ name: "call_tool", args: '{"name":42}' }),
    ).toEqual({
      name: "call_tool",
      args: '{"name":42}',
      iconName: "call_tool",
      iconArgs: '{"name":42}',
    });
  });
});
