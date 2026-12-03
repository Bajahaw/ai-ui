package tools

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/Bajahaw/ai-ui/cmd/providers"
	logger "github.com/charmbracelet/log"
)

func setupDiscoverTest(t *testing.T) *sql.DB {
	t.Helper()
	db, toolRepo := setupTestDB(t)
	log = logger.New(os.Stderr)
	tools = toolRepo
	mcps = NewMCPRepository(db, toolRepo)
	mcpSessionManager = newMCPSessionManager()
	t.Cleanup(mcpSessionManager.closeAll)
	return db
}

func insertToolsFor(t *testing.T, db *sql.DB, serverID string, n int) {
	t.Helper()
	for i := 0; i < n; i++ {
		if _, err := db.Exec(
			`INSERT INTO Tools (id, mcp_server_id, name, description, input_schema, require_approval, is_enabled)
			 VALUES (?, ?, ?, ?, ?, 0, 1)`,
			fmt.Sprintf("%s-t%d", serverID, i),
			serverID,
			fmt.Sprintf("%s_tool_%d", serverID, i),
			fmt.Sprintf("Does thing %d", i),
			`{"type":"object","properties":{"x":{"type":"integer"}}}`,
		); err != nil {
			t.Fatal(err)
		}
	}
}

func TestGetPromptTools_DefersToolHeavyServers(t *testing.T) {
	db := setupDiscoverTest(t)

	// server1 (from setupTestDB) stays small; add a tool-heavy server.
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "server1", 3)
	insertToolsFor(t, db, "big", promptDeferThreshold+1)

	got := GetPromptTools("testuser")
	for _, tool := range got {
		if strings.HasPrefix(tool.Name, "big_tool_") {
			t.Fatalf("tool-heavy server must be deferred from the prompt: %s", tool.Name)
		}
	}
	hasSmall := false
	for _, tool := range got {
		if strings.HasPrefix(tool.Name, "server1_tool_") {
			hasSmall = true
			break
		}
	}
	if !hasSmall {
		t.Fatal("small server must stay in the prompt")
	}

	// Under the threshold nothing is deferred.
	if deferred := deferredServerIDs("testuser"); len(deferred) != 1 || !deferred["big"] {
		t.Fatalf("deferred = %v", deferred)
	}
}

func TestDeferredServerSummaries_ListsNames(t *testing.T) {
	db := setupDiscoverTest(t)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "big", promptDeferThreshold+1)

	summaries := DeferredServerSummaries("testuser")
	if len(summaries) != 1 {
		t.Fatalf("summaries = %+v", summaries)
	}
	s := summaries[0]
	if s.Server != "Big MCP" || s.Total != promptDeferThreshold+1 {
		t.Fatalf("summary = %+v", s)
	}
	if len(s.ToolNames) != promptDeferThreshold+1 {
		t.Fatalf("names = %d", len(s.ToolNames))
	}
	if s.ToolNames[0] != "big_tool_0" {
		t.Fatalf("names not sorted: %v", s.ToolNames[:3])
	}
}

func TestListToolsTool_MarksDeferredAndFilters(t *testing.T) {
	db := setupDiscoverTest(t)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "server1", 2)
	insertToolsFor(t, db, "big", promptDeferThreshold+1)

	out := listToolsTool(`{}`, "testuser")
	if !strings.Contains(out.Content, "big_tool_0 [deferred]") {
		t.Fatalf("deferred marker missing: %s", out.Content[:200])
	}
	if !strings.Contains(out.Content, "(server: Big MCP)") {
		t.Fatalf("server name missing: %s", out.Content[:200])
	}
	if !strings.Contains(out.Content, "server1_tool_0") {
		t.Fatalf("small server tools missing: %s", out.Content[:200])
	}
	if !strings.Contains(out.Content, "include_description") {
		t.Fatalf("next-step hint missing: %s", out.Content[:200])
	}
	if strings.Contains(out.Content, "Does thing 0") {
		t.Fatalf("descriptions must be opt-in: %s", out.Content[:300])
	}

	// Query filter matches name and description, case-insensitively.
	out = listToolsTool(`{"query":"DOES THING 1","include_description":true}`, "testuser")
	if strings.Contains(out.Content, "big_tool_0") || !strings.Contains(out.Content, "Does thing 1") {
		t.Fatalf("query filter broken: %s", out.Content[:300])
	}

	// Server filter narrows to one server, case-insensitively.
	out = listToolsTool(`{"server":"BIG M"}`, "testuser")
	if strings.Contains(out.Content, "server1_tool_0") || !strings.Contains(out.Content, "big_tool_0") {
		t.Fatalf("server filter broken: %s", out.Content[:300])
	}

	// Limit is optional, but narrows when provided.
	out = listToolsTool(`{"limit":1}`, "testuser")
	if !strings.Contains(out.Content, "showing 1") || !strings.Contains(out.Content, "...and ") {
		t.Fatalf("limit broken: %s", out.Content[:300])
	}
}

func TestListToolsTool_NamesDetails(t *testing.T) {
	db := setupDiscoverTest(t)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "big", promptDeferThreshold+1)
	// A disabled tool the model should hear about rather than call blind.
	if _, err := db.Exec(
		`INSERT INTO Tools (id, mcp_server_id, name, description, input_schema, require_approval, is_enabled)
		 VALUES ('big-off', 'big', 'big_disabled', 'off', '{}', 0, 0)`,
	); err != nil {
		t.Fatal(err)
	}

	out := listToolsTool(`{"names":["big_tool_0","nope","big_disabled"]}`, "testuser")
	for _, want := range []string{
		"- big_tool_0 (server: Big MCP)",
		"- nope: unknown tool (use list_tools)",
		"- big_disabled: disabled",
	} {
		if !strings.Contains(out.Content, want) {
			t.Fatalf("missing %q in:\n%s", want, out.Content)
		}
	}
	if strings.Contains(out.Content, "description:") || strings.Contains(out.Content, "schema:") {
		t.Fatalf("details must be opt-in:\n%s", out.Content)
	}

	out = listToolsTool(`{"names":["big_tool_0"],"include_description":true,"include_schema":true}`, "testuser")
	for _, want := range []string{
		"- big_tool_0 (server: Big MCP)",
		"description: Does thing 0",
		`schema: {"type":"object","properties":{"x":{"type":"integer"}}}`,
	} {
		if !strings.Contains(out.Content, want) {
			t.Fatalf("missing %q in:\n%s", want, out.Content)
		}
	}

	// Empty names falls back to a normal listing instead of erroring.
	out = listToolsTool(`{"names":[]}`, "testuser")
	if !strings.Contains(out.Content, "matching tool(s)") || strings.Contains(out.Content, "[invalid_args]") {
		t.Fatalf("empty names should list tools: %s", out.Content)
	}

	// Schemas can be requested without names; the batch is capped.
	out = listToolsTool(`{"include_schema":true}`, "testuser")
	if strings.Contains(out.Content, "[invalid_args]") || !strings.Contains(out.Content, "schema:") {
		t.Fatalf("schema listing without names: %s", out.Content)
	}

	// Query + limit + schemas is the common discovery shape.
	out = listToolsTool(`{"query":"does thing 1","include_schema":true,"limit":1}`, "testuser")
	for _, want := range []string{"big_tool_1", "schema:"} {
		if !strings.Contains(out.Content, want) {
			t.Fatalf("missing %q in filtered schema listing:\n%s", want, out.Content)
		}
	}
}

func TestListToolsTool_ReturnsFullSchema(t *testing.T) {
	db := setupDiscoverTest(t)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	longSchema := `{"type":"object","properties":{"blob":{"type":"string","description":"` +
		strings.Repeat("x", 9000) + `END"}}}`
	if _, err := db.Exec(
		`INSERT INTO Tools (id, mcp_server_id, name, description, input_schema, require_approval, is_enabled)
		 VALUES ('big-long', 'big', 'big_long', 'long schema', ?, 0, 1)`,
		longSchema,
	); err != nil {
		t.Fatal(err)
	}

	out := listToolsTool(`{"names":["big_long"],"include_schema":true}`, "testuser")
	if !strings.Contains(out.Content, "END") || !strings.Contains(out.Content, longSchema) {
		t.Fatalf("schema was truncated: %d chars", len(out.Content))
	}
}

func seedBuiltInServer(t *testing.T, db *sql.DB) {
	t.Helper()
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('default-testuser', 'Default Server', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	if err := tools.SaveAll(builtInToolsFor("default-testuser")); err != nil {
		t.Fatal(err)
	}
}

func TestGetPromptTools_CallToolIsNeverConditional(t *testing.T) {
	db := setupDiscoverTest(t)
	seedBuiltInServer(t, db)

	names := func() map[string]bool {
		out := map[string]bool{}
		for _, tool := range GetPromptTools("testuser") {
			out[tool.Name] = true
		}
		return out
	}

	// No deferred server yet: the schema must still be stable.
	got := names()
	if !got["call_tool"] {
		t.Fatal("call_tool must be present regardless of deferral")
	}
	if !got["list_tools"] {
		t.Fatalf("built-ins must never be deferred: %v", got)
	}
	if got["get_tool_schema"] {
		t.Fatalf("get_tool_schema should be folded into list_tools: %v", got)
	}

	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "big", promptDeferThreshold+1)

	got = names()
	if !got["call_tool"] {
		t.Fatal("adding a deferred server must not change the built-in schema")
	}
	if !got["list_tools"] {
		t.Fatal("deferring another server must not remove built-ins")
	}
}

func TestCallToolTool_RejectsBadTargets(t *testing.T) {
	db := setupDiscoverTest(t)
	seedBuiltInServer(t, db)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "big", promptDeferThreshold+1)
	if _, err := db.Exec(
		`INSERT INTO Tools (id, mcp_server_id, name, description, input_schema, require_approval, is_enabled)
		 VALUES ('big-off', 'big', 'big_disabled', 'off', '{}', 0, 0)`,
	); err != nil {
		t.Fatal(err)
	}

	cases := []struct{ name, want string }{
		{"call_tool", "cannot call itself"},
		{"nope", "Unknown tool"},
		{"big_disabled", "is disabled"},
	}
	for _, c := range cases {
		out := callToolTool(context.Background(), providers.ToolCall{
			ID:   "call-1",
			Name: "call_tool",
			Args: fmt.Sprintf(`{"name":%q,"args":{}}`, c.name),
		}, "testuser", "conv")
		if !strings.Contains(out.Content, c.want) {
			t.Fatalf("%s: got %q, want %q", c.name, out.Content, c.want)
		}
	}
}

func TestCallToolTool_ForwardsNameAndArgs(t *testing.T) {
	db := setupDiscoverTest(t)
	seedBuiltInServer(t, db)
	if _, err := db.Exec(
		`INSERT INTO MCPServers (id, name, endpoint, api_key, user) VALUES ('big', 'Big MCP', 'http://localhost', '', 'testuser')`,
	); err != nil {
		t.Fatal(err)
	}
	insertToolsFor(t, db, "big", promptDeferThreshold+1)

	old := executeNestedTool
	t.Cleanup(func() { executeNestedTool = old })

	// A deferred tool and a declared built-in both forward normally.
	for _, name := range []string{"big_tool_0", "list_tools"} {
		var got providers.ToolCall
		var skipped bool
		executeNestedTool = func(_ context.Context, tc providers.ToolCall, _, _ string, skip bool) providers.ToolOutput {
			got, skipped = tc, skip
			return providers.ToolOutput{Content: "forwarded"}
		}

		args := `{"x":7}`
		if name == "list_tools" {
			args = `{}`
		}
		out := callToolTool(context.Background(), providers.ToolCall{
			ID:   "outer",
			Name: "call_tool",
			Args: fmt.Sprintf(`{"name":%q,"args":%s}`, name, args),
		}, "testuser", "conv")
		if out.Content != "forwarded" {
			t.Fatalf("%s: got %q", name, out.Content)
		}
		if got.ID != "outer" || got.Name != name || got.Args != args {
			t.Fatalf("%s: forwarded call = %+v", name, got)
		}
		if !skipped {
			t.Fatalf("%s: call_tool approval must cover the forwarded call", name)
		}
	}
}
