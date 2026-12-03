package tools

import (
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"sort"
	"strings"
)

const maxValidationErrors = 5

// validateToolArgs checks arguments against the tool's stored input schema.
// It is deliberately conservative: it explains only keywords it can report
// precisely and skips unions, negations and references so it never rejects
// valid input. The MCP server remains the final authority.
func validateToolArgs(tool *Tool, args map[string]any) error {
	if strings.TrimSpace(tool.InputSchema) == "" {
		return nil
	}
	var raw any
	if err := json.Unmarshal([]byte(tool.InputSchema), &raw); err != nil {
		return nil
	}
	schema, ok := raw.(map[string]any)
	if !ok {
		return nil
	}

	var errs []string
	validateSchemaValue(schema, args, "", &errs)
	if len(errs) == 0 {
		return nil
	}
	if len(errs) > maxValidationErrors {
		rest := len(errs) - maxValidationErrors
		errs = append(errs[:maxValidationErrors], fmt.Sprintf("...and %d more", rest))
	}

	var b strings.Builder
	fmt.Fprintf(&b, "Invalid arguments for tool %q:", tool.Name)
	for _, e := range errs {
		b.WriteString("\n- ")
		b.WriteString(e)
	}
	return fmt.Errorf("%s", b.String())
}

func validateSchemaValue(schema map[string]any, value any, path string, errs *[]string) {
	if len(*errs) >= maxValidationErrors*4 {
		return
	}
	if _, ok := schema["$ref"]; ok {
		return
	}
	for _, keyword := range []string{"anyOf", "oneOf", "allOf", "not"} {
		if _, ok := schema[keyword]; ok {
			return
		}
	}

	if types := schemaTypeList(schema); len(types) > 0 && !matchesSchemaType(types, value) {
		*errs = append(*errs, fmt.Sprintf("%s must be %s, got %s%s",
			pathLabel(path), strings.Join(types, " or "), jsonValueType(value), valuePreview(value)))
		return
	}

	if enum, ok := schema["enum"].([]any); ok && len(enum) > 0 {
		found := false
		for _, candidate := range enum {
			if reflect.DeepEqual(candidate, value) {
				found = true
				break
			}
		}
		if !found {
			*errs = append(*errs, fmt.Sprintf("%s must be one of %v, got %s%s",
				pathLabel(path), enum, jsonValueType(value), valuePreview(value)))
		}
	}
	if constant, ok := schema["const"]; ok && !reflect.DeepEqual(constant, value) {
		*errs = append(*errs, fmt.Sprintf("%s must be %v, got %s%s",
			pathLabel(path), constant, jsonValueType(value), valuePreview(value)))
	}

	switch v := value.(type) {
	case map[string]any:
		props, _ := schema["properties"].(map[string]any)
		if required, ok := schema["required"].([]any); ok {
			for _, candidate := range required {
				name, ok := candidate.(string)
				if !ok || name == "" {
					continue
				}
				if _, present := v[name]; present {
					continue
				}
				msg := fmt.Sprintf("missing required argument %q", joinArgPath(path, name))
				if similar := closestKey(v, name); similar != "" {
					msg += fmt.Sprintf(" (found similar argument %q)", joinArgPath(path, similar))
				}
				*errs = append(*errs, msg)
			}
		}
		if props != nil {
			keys := make([]string, 0, len(v))
			for key := range v {
				keys = append(keys, key)
			}
			sort.Strings(keys)

			for _, key := range keys {
				sub, ok := props[key].(map[string]any)
				if !ok {
					continue
				}
				validateSchemaValue(sub, v[key], joinArgPath(path, key), errs)
			}

			_, hasPatterns := schema["patternProperties"]
			_, hasUnevaluated := schema["unevaluatedProperties"]
			if additional, ok := schema["additionalProperties"].(bool); ok && !additional && !hasPatterns && !hasUnevaluated {
				propNames := make([]string, 0, len(props))
				for key := range props {
					propNames = append(propNames, key)
				}
				for _, key := range keys {
					if _, known := props[key]; known {
						continue
					}
					msg := fmt.Sprintf("unknown argument %q", joinArgPath(path, key))
					if similar := closestName(propNames, key); similar != "" {
						msg += fmt.Sprintf(" (did you mean %q?)", joinArgPath(path, similar))
					}
					*errs = append(*errs, msg)
				}
			}
		}
	case []any:
		if item, ok := schema["items"].(map[string]any); ok {
			for i, element := range v {
				validateSchemaValue(item, element, fmt.Sprintf("%s[%d]", path, i), errs)
			}
		}
	}
}

func schemaTypeList(schema map[string]any) []string {
	switch t := schema["type"].(type) {
	case string:
		if t != "" {
			return []string{t}
		}
	case []any:
		out := make([]string, 0, len(t))
		for _, item := range t {
			if name, ok := item.(string); ok && name != "" {
				out = append(out, name)
			}
		}
		return out
	}
	return nil
}

func matchesSchemaType(types []string, value any) bool {
	for _, t := range types {
		if matchesJSONType(t, value) {
			return true
		}
	}
	return false
}

func matchesJSONType(want string, value any) bool {
	switch want {
	case "object":
		_, ok := value.(map[string]any)
		return ok
	case "array":
		_, ok := value.([]any)
		return ok
	case "string":
		_, ok := value.(string)
		return ok
	case "boolean":
		_, ok := value.(bool)
		return ok
	case "number":
		switch value.(type) {
		case float64, float32, int, int32, int64, json.Number:
			return true
		}
		return false
	case "integer":
		switch n := value.(type) {
		case float64:
			return math.Trunc(n) == n
		case float32:
			return math.Trunc(float64(n)) == float64(n)
		case int, int32, int64:
			return true
		case json.Number:
			_, err := n.Int64()
			return err == nil
		}
		return false
	case "null":
		return value == nil
	default:
		// Unknown or draft-specific type: do not reject.
		return true
	}
}

func jsonValueType(value any) string {
	switch v := value.(type) {
	case nil:
		return "null"
	case bool:
		return "boolean"
	case string:
		return "string"
	case float64:
		if math.Trunc(v) == v {
			return "integer"
		}
		return "number"
	case float32:
		if math.Trunc(float64(v)) == float64(v) {
			return "integer"
		}
		return "number"
	case int, int32, int64:
		return "integer"
	case json.Number:
		if _, err := v.Int64(); err == nil {
			return "integer"
		}
		return "number"
	case map[string]any:
		return "object"
	case []any:
		return "array"
	default:
		return fmt.Sprintf("%T", value)
	}
}

func valuePreview(value any) string {
	switch v := value.(type) {
	case string:
		return fmt.Sprintf(" %q", truncateRunes(v, 80))
	case float64, float32, int, int32, int64, bool:
		return fmt.Sprintf(" %v", v)
	case json.Number:
		return " " + v.String()
	default:
		return ""
	}
}

func pathLabel(path string) string {
	if path == "" {
		return "arguments"
	}
	return fmt.Sprintf("argument %q", path)
}

func joinArgPath(path, key string) string {
	if path == "" {
		return key
	}
	return path + "." + key
}

func closestKey(values map[string]any, target string) string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	return closestName(keys, target)
}

func closestName(candidates []string, target string) string {
	best := ""
	bestDistance := 3
	for _, candidate := range candidates {
		if strings.EqualFold(candidate, target) {
			continue
		}
		distance := levenshtein(strings.ToLower(candidate), strings.ToLower(target))
		if distance < bestDistance {
			bestDistance = distance
			best = candidate
		}
	}
	return best
}

func levenshtein(a, b string) int {
	ar, br := []rune(a), []rune(b)
	if len(ar) == 0 {
		return len(br)
	}
	if len(br) == 0 {
		return len(ar)
	}
	prev := make([]int, len(br)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(ar); i++ {
		curr := make([]int, len(br)+1)
		curr[0] = i
		for j := 1; j <= len(br); j++ {
			cost := 1
			if ar[i-1] == br[j-1] {
				cost = 0
			}
			curr[j] = min3(curr[j-1]+1, prev[j]+1, prev[j-1]+cost)
		}
		prev = curr
	}
	return prev[len(br)]
}

func min3(a, b, c int) int {
	if b < a {
		a = b
	}
	if c < a {
		a = c
	}
	return a
}
