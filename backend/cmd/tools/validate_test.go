package tools

import (
	"strings"
	"testing"
)

func TestValidateToolArgs_MissingRequiredWithSuggestion(t *testing.T) {
	tool := &Tool{
		Name: "notion-query-data-sources",
		InputSchema: `{
			"type":"object",
			"properties":{"data_source_urls":{"type":"array","items":{"type":"string"}}},
			"required":["data_source_urls"]
		}`,
	}

	err := validateToolArgs(tool, map[string]any{
		"data_source_url": []any{"https://notion.so/x"},
	})
	if err == nil {
		t.Fatal("expected a validation error")
	}
	msg := err.Error()
	for _, want := range []string{
		`missing required argument "data_source_urls"`,
		`found similar argument "data_source_url"`,
	} {
		if !strings.Contains(msg, want) {
			t.Fatalf("missing %q in:\n%s", want, msg)
		}
	}
}

func TestValidateToolArgs_UnknownWithSuggestion(t *testing.T) {
	tool := &Tool{
		Name: "notion-query-data-sources",
		InputSchema: `{
			"type":"object",
			"properties":{"data_source_urls":{"type":"array"}},
			"additionalProperties":false
		}`,
	}

	err := validateToolArgs(tool, map[string]any{
		"data_source_url": []any{"https://notion.so/x"},
	})
	if err == nil {
		t.Fatal("expected a validation error")
	}
	msg := err.Error()
	for _, want := range []string{
		`unknown argument "data_source_url"`,
		`did you mean "data_source_urls"?`,
	} {
		if !strings.Contains(msg, want) {
			t.Fatalf("missing %q in:\n%s", want, msg)
		}
	}
}

func TestValidateToolArgs_NestedTypeAndArrayPath(t *testing.T) {
	tool := &Tool{
		Name: "demo",
		InputSchema: `{
			"type":"object",
			"properties":{
				"filter":{"type":"object","properties":{"limit":{"type":"integer"}}},
				"tags":{"type":"array","items":{"type":"string"}}
			}
		}`,
	}

	err := validateToolArgs(tool, map[string]any{
		"filter": map[string]any{"limit": "10"},
		"tags":   []any{"ok", 3},
	})
	if err == nil {
		t.Fatal("expected a validation error")
	}
	msg := err.Error()
	for _, want := range []string{
		`argument "filter.limit" must be integer, got string "10"`,
		`argument "tags[1]" must be string, got integer 3`,
	} {
		if !strings.Contains(msg, want) {
			t.Fatalf("missing %q in:\n%s", want, msg)
		}
	}
}

func TestValidateToolArgs_SkipsUnions(t *testing.T) {
	tool := &Tool{
		Name: "demo",
		InputSchema: `{
			"type":"object",
			"properties":{
				"value":{"anyOf":[{"type":"string"},{"type":"integer"}]}
			},
			"required":["value"]
		}`,
	}

	if err := validateToolArgs(tool, map[string]any{"value": true}); err != nil {
		t.Fatalf("union branch must not be rejected: %v", err)
	}
}

func TestValidateToolArgs_Valid(t *testing.T) {
	tool := &Tool{
		Name:        "demo",
		InputSchema: `{"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}`,
	}
	if err := validateToolArgs(tool, map[string]any{"query": "notes"}); err != nil {
		t.Fatalf("valid args rejected: %v", err)
	}
}
