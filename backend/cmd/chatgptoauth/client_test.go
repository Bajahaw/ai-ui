package chatgptoauth

import "testing"

func TestAuthHeadersIncludeCodexIdentity(t *testing.T) {
	c := NewClient()
	c.CodexVer = "0.174.0"
	h := c.authHeaders(&Tokens{AccessToken: "tok", AccountID: "acct"})

	for name, want := range map[string]string{
		"Authorization":      "Bearer tok",
		"chatgpt-account-id": "acct",
		"originator":         codexOriginator,
		"User-Agent":         codexOriginator + "/0.174.0",
		"version":            "0.174.0",
	} {
		if got := h.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
}
