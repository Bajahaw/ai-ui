package providers

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/openai/openai-go/v3"
)

const maxErrorTextRunes = 600

// ErrorText returns the provider's own error message for the user who
// configured that provider. It uses the parsed API error fields instead of the
// raw response body, so JSON error messages reach the user while HTML proxy
// pages are dropped.
func ErrorText(err error) string {
	if err == nil {
		return ""
	}

	var apiErr *openai.Error
	if errors.As(err, &apiErr) {
		msg := strings.TrimSpace(apiErr.Message)
		if msg == "" {
			msg = strings.TrimSpace(apiErr.Code)
		}
		if msg == "" {
			msg = strings.TrimSpace(apiErr.Type)
		}
		if msg == "" {
			msg = "provider request failed"
		}
		if apiErr.StatusCode > 0 {
			status := fmt.Sprintf("HTTP %d", apiErr.StatusCode)
			if text := http.StatusText(apiErr.StatusCode); text != "" {
				status += " " + text
			}
			msg = fmt.Sprintf("%s (%s)", msg, status)
		}
		return capProviderError(msg)
	}

	return capProviderError(err.Error())
}

func capProviderError(s string) string {
	lower := strings.ToLower(s)

	// The SDK returns this when an HTML page was served instead of JSON. It is
	// not useful to the user, so name the actual problem instead.
	if strings.Contains(lower, "invalid character '<'") {
		return "provider returned an invalid (non-JSON) response"
	}

	for _, marker := range []string{"<!doctype html", "<html", "<head", "<body", "<title"} {
		if i := strings.Index(lower, marker); i >= 0 {
			if i == 0 {
				return "provider returned an HTML error page"
			}
			s = s[:i]
			break
		}
	}

	s = strings.Join(strings.Fields(s), " ")
	if s == "" {
		return "provider request failed"
	}
	if utf8.RuneCountInString(s) > maxErrorTextRunes {
		return string([]rune(s)[:maxErrorTextRunes]) + "…"
	}
	return s
}
