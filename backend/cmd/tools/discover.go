package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/Bajahaw/ai-ui/cmd/providers"
)

// Servers with more enabled tools than this are "deferred": their schemas
// are left out of the request's tool list (hundreds of schemas would
// dominate the prompt) and the model reaches them through list_tools, or
// sandbox.callTool inside the browser sandbox. Direct calls keep working
// regardless - execution looks tools up in the database, not in the prompt -
// and the system prompt lists their tool names.
const (
	promptDeferThreshold = 5
	promptNameLimit      = 60
)

// DeferredServerSummary describes one deferred server for the system prompt.
type DeferredServerSummary struct {
	Server    string
	ToolNames []string // capped at promptNameLimit
	Total     int
}

// deferredServerIDs maps the user's deferred MCP server IDs to true.
func deferredServerIDs(user string) map[string]bool {
	counts := map[string]int{}
	for _, t := range tools.GetAll(user) {
		if t.IsEnabled {
			counts[t.MCPServerID]++
		}
	}
	out := map[string]bool{}
	for id, n := range counts {
		// The built-in server owns list_tools. Deferring it
		// would leave the model with no tools at all and no way to discover
		// the deferred ones.
		if n > promptDeferThreshold && !isBuiltInServer(id) {
			out[id] = true
		}
	}
	return out
}

// GetPromptTools returns the enabled tools that should appear in the
// model's tool list. Tool-heavy MCP servers are summarized in the system
// prompt instead (see DeferredServerSummaries).
func GetPromptTools(user string) []*Tool {
	enabled := GetAvailableTools(user)
	deferred := deferredServerIDs(user)
	out := make([]*Tool, 0, len(enabled))
	for _, t := range enabled {
		if deferred[t.MCPServerID] {
			continue
		}
		out = append(out, t)
	}
	return out
}

// DeferredServerSummaries lists the deferred servers and their tool names
// for the system prompt, sorted by server name.
func DeferredServerSummaries(user string) []DeferredServerSummary {
	deferred := deferredServerIDs(user)
	if len(deferred) == 0 {
		return nil
	}

	servers := mcps.GetAll(user)
	byID := make(map[string]string, len(servers))
	for _, s := range servers {
		byID[s.ID] = s.Name
	}

	names := make(map[string][]string, len(deferred))
	totals := make(map[string]int, len(deferred))
	for _, t := range tools.GetAll(user) {
		if !t.IsEnabled || !deferred[t.MCPServerID] {
			continue
		}
		totals[t.MCPServerID]++
		if len(names[t.MCPServerID]) < promptNameLimit {
			names[t.MCPServerID] = append(names[t.MCPServerID], t.Name)
		}
	}

	out := make([]DeferredServerSummary, 0, len(deferred))
	for id := range deferred {
		name := byID[id]
		if name == "" {
			name = id
		}
		out = append(out, DeferredServerSummary{
			Server:    name,
			ToolNames: names[id],
			Total:     totals[id],
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Server < out[j].Server })
	return out
}

func listToolsTool(args, user string) providers.ToolOutput {
	var params struct {
		Query              string   `json:"query"`
		Server             string   `json:"server"`
		Names              []string `json:"names"`
		IncludeDescription bool     `json:"include_description"`
		IncludeSchema      bool     `json:"include_schema"`
		Limit              int      `json:"limit"`
	}
	if err := json.Unmarshal([]byte(args), &params); err != nil {
		return toolError(codeInvalidArgs, "could not decode arguments: %v", err)
	}

	servers := mcps.GetAll(user)
	serverName := make(map[string]string, len(servers))
	for _, s := range servers {
		serverName[s.ID] = s.Name
	}

	if names := cleanToolNames(params.Names); len(names) > 0 {
		return lookupTools(names, params.IncludeDescription, params.IncludeSchema, params.Limit, user, serverName)
	}

	queryTerms := strings.Fields(strings.ToLower(strings.TrimSpace(params.Query)))
	serverQuery := strings.ToLower(strings.TrimSpace(params.Server))

	deferred := deferredServerIDs(user)

	type row struct {
		name, desc, schema, server string
		deferred                   bool
	}
	var rows []row
	for _, t := range tools.GetAll(user) {
		if !t.IsEnabled {
			continue
		}
		server := serverName[t.MCPServerID]
		if server == "" {
			server = "built-in"
		}
		if serverQuery != "" && !strings.Contains(strings.ToLower(server), serverQuery) {
			continue
		}
		desc := t.Description
		matches := true
		for _, term := range queryTerms {
			if !strings.Contains(strings.ToLower(t.Name), term) &&
				!strings.Contains(strings.ToLower(desc), term) {
				matches = false
				break
			}
		}
		if !matches {
			continue
		}
		rows = append(rows, row{t.Name, desc, t.InputSchema, server, deferred[t.MCPServerID]})
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].name < rows[j].name })

	shown := len(rows)
	if params.Limit > 0 && params.Limit < shown {
		shown = params.Limit
	}

	var b strings.Builder
	fmt.Fprintf(&b, "%d matching tool(s)", len(rows))
	if shown < len(rows) {
		fmt.Fprintf(&b, ", showing %d", shown)
	}
	if len(queryTerms) > 0 {
		fmt.Fprintf(&b, " (query: %q)", params.Query)
	}
	if serverQuery != "" {
		fmt.Fprintf(&b, " (server: %q)", params.Server)
	}
	b.WriteString(".\n")
	for _, r := range rows[:shown] {
		b.WriteString("- ")
		b.WriteString(r.name)
		if r.deferred {
			b.WriteString(" [deferred]")
		}
		if params.IncludeDescription && r.desc != "" {
			b.WriteString(": ")
			b.WriteString(strings.TrimSpace(r.desc))
		}
		fmt.Fprintf(&b, " (server: %s)\n", r.server)
		if params.IncludeSchema {
			schema := r.schema
			if schema == "" {
				schema = "(no schema)"
			}
			b.WriteString("  schema: ")
			b.WriteString(schema)
			b.WriteByte('\n')
		}
	}
	if rest := len(rows) - shown; rest > 0 {
		fmt.Fprintf(&b, "...and %d more (raise the limit)\n", rest)
	}
	if !params.IncludeDescription && !params.IncludeSchema {
		b.WriteString("\nUse names or filters with include_description/include_schema for details.")
	}
	return providers.ToolOutput{Content: b.String()}
}

func cleanToolNames(names []string) []string {
	cleaned := make([]string, 0, len(names))
	for _, name := range names {
		if name = strings.TrimSpace(name); name != "" {
			cleaned = append(cleaned, name)
		}
	}
	return cleaned
}

func lookupTools(names []string, includeDescription, includeSchema bool, limit int, user string, serverName map[string]string) providers.ToolOutput {
	cleaned := cleanToolNames(names)
	if len(cleaned) == 0 {
		return toolError(codeInvalidArgs, "'names' must contain at least one tool name.")
	}
	if limit > 0 && len(cleaned) > limit {
		cleaned = cleaned[:limit]
	}

	var b strings.Builder
	for _, name := range cleaned {
		tool, err := tools.GetByName(name, user)
		if err != nil {
			fmt.Fprintf(&b, "- %s: unknown tool (use list_tools)\n", name)
			continue
		}
		if !tool.IsEnabled {
			fmt.Fprintf(&b, "- %s: disabled\n", tool.Name)
			continue
		}
		server := serverName[tool.MCPServerID]
		if server == "" {
			server = "built-in"
		}
		fmt.Fprintf(&b, "- %s (server: %s)\n", tool.Name, server)
		if includeDescription && tool.Description != "" {
			b.WriteString("  description: ")
			b.WriteString(strings.TrimSpace(tool.Description))
			b.WriteByte('\n')
		}
		if includeSchema {
			schema := tool.InputSchema
			if schema == "" {
				schema = "(no schema)"
			}
			b.WriteString("  schema: ")
			b.WriteString(schema)
			b.WriteByte('\n')
		}
	}
	return providers.ToolOutput{Content: strings.TrimSpace(b.String())}
}

// executeNestedTool is a test seam; production forwards to executeTool.
var executeNestedTool func(context.Context, providers.ToolCall, string, string, bool) providers.ToolOutput

func init() {
	executeNestedTool = executeTool
}

// callToolTool forwards a deferred tool call. It is the schema-valid escape
// hatch for providers that refuse to emit calls to tools missing from the
// request. Tools that already have a schema must be called directly, so this
// never becomes the default path for every tool.
func callToolTool(ctx context.Context, outer providers.ToolCall, user, convID string) providers.ToolOutput {
	var params struct {
		Name string          `json:"name"`
		Args json.RawMessage `json:"args"`
	}
	if err := json.Unmarshal([]byte(outer.Args), &params); err != nil {
		return toolError(codeInvalidArgs, "could not decode arguments: %v", err)
	}

	name := strings.TrimSpace(params.Name)
	if name == "" {
		return toolError(codeInvalidArgs, "'name' is required.")
	}
	if name == "call_tool" {
		return toolError(codeInvalidArgs, "call_tool cannot call itself.")
	}

	args := strings.TrimSpace(string(params.Args))
	if args == "" || args == "null" {
		args = "{}"
	}
	// Some models stringify the nested arguments object.
	if strings.HasPrefix(args, `"`) {
		var unquoted string
		if err := json.Unmarshal([]byte(args), &unquoted); err == nil {
			args = strings.TrimSpace(unquoted)
			if args == "" {
				args = "{}"
			}
		}
	}
	var argsObj map[string]any
	if err := json.Unmarshal([]byte(args), &argsObj); err != nil {
		return toolError(codeInvalidArgs, "'args' must be a JSON object.")
	}

	target, err := tools.GetByName(name, user)
	if err != nil {
		return toolError(codeUnknownTool, "Unknown tool %q. Use list_tools to find the exact name.", name)
	}
	if !target.IsEnabled {
		return toolError(codeDisabled, "tool %q is disabled.", target.Name)
	}

	// call_tool itself is approval-gated (see GetBuiltInTools); that single
	// approval covers the forwarded call.
	return executeNestedTool(ctx, providers.ToolCall{
		ID:   outer.ID,
		Name: target.Name,
		Args: args,
	}, user, convID, true)
}
