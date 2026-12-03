package tools

import (
	"fmt"

	"github.com/Bajahaw/ai-ui/cmd/providers"
)

// Tool result error codes. They are prefixed to the text the model sees so a
// caller can tell an argument mistake from a server failure, while keeping the
// OpenAI tool-result protocol, which has no structured error field.
const (
	codeInvalidArgs     = "invalid_args"
	codeUnknownTool     = "unknown_tool"
	codeDisabled        = "disabled"
	codeTransport       = "transport_error"
	codeToolError       = "tool_error"
	codeCancelled       = "cancelled"
	codeApprovalDenied  = "approval_denied"
	codeApprovalTimeout = "approval_timeout"
	codeServer          = "server_error"
)

func toolError(code, format string, args ...any) providers.ToolOutput {
	return providers.ToolOutput{Content: "[" + code + "] " + fmt.Sprintf(format, args...)}
}
