import { useEffect, useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  Loader2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DocumentPreview } from "@/lib/document-preview";

/** Guard against opening a multi-megabyte log or CSV inside the panel. */
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_CHARS = 400_000;

type LoadState =
  | { status: "loading" }
  | { status: "ready"; text: string; truncated: boolean }
  | { status: "too-large" }
  | { status: "error" };

function initialState(document: DocumentPreview): LoadState {
  if (document.text == null) return { status: "loading" };
  return {
    status: "ready",
    text: document.text.slice(0, MAX_CHARS),
    truncated: document.text.length > MAX_CHARS,
  };
}

export function TextViewer({ document }: { document: DocumentPreview }) {  const [state, setState] = useState<LoadState>(() => initialState(document));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (document.text != null) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const response = await fetch(document.href, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const declared = Number(response.headers.get("content-length") ?? 0);
        if (declared > MAX_BYTES) {
          setState({ status: "too-large" });
          return;
        }
        const text = await response.text();
        setState({
          status: "ready",
          text: text.slice(0, MAX_CHARS),
          truncated: text.length > MAX_CHARS,
        });
      } catch {
        if (controller.signal.aborted) return;
        setState({ status: "error" });
      }
    })();

    return () => controller.abort();
  }, [document.href, document.text]);

  const copy = async () => {
    if (state.status !== "ready") return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be denied; the text stays selectable.
    }
  };

  if (state.status === "loading") {
    return (
      <div
        className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
        role="status"
      >
        <Loader2Icon className="size-4 animate-spin" />
        Loading text…
      </div>
    );
  }

  if (state.status === "too-large" || state.status === "error") {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-3 overflow-auto p-8 text-center"
        role="status"
      >
        <AlertCircleIcon className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="max-w-sm text-sm text-muted-foreground">
          {state.status === "too-large"
            ? "This file is too large to display. Download it to read the whole thing."
            : "Couldn’t load this file as text."}
        </p>
        <Button variant="outline" size="sm" asChild>
          <a href={document.href} download={document.downloadFilename ?? true}>
            <DownloadIcon />
            Download file
          </a>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b px-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate tabular-nums">
          {state.text.length.toLocaleString()} characters
          {state.truncated ? " · showing the beginning" : ""}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1"
          onClick={copy}
          title="Copy text"
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre
        className="min-h-0 flex-1 overflow-auto overscroll-contain whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed"
        data-quote-source=""
      >
        {state.text}
      </pre>
    </>
  );
}

export default TextViewer;

