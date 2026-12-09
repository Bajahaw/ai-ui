"use client";

import { Loader2Icon, SendIcon, SquareIcon, XIcon } from "lucide-react";
import type {
  ComponentProps,
  HTMLAttributes,
  KeyboardEventHandler,
} from "react";
import {
  Children,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { ModelSelect } from "@/components/ai-elements/model-select.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { cn } from "@/lib/utils.ts";
import {
  filesFromClipboard,
  readClipboardImageFiles,
} from "@/lib/clipboard.ts";
import { getTextDirection } from "@/lib/rtl-utils.ts";
import { resolveEnterAction } from "@/lib/enterBehavior.ts";
import { useSettings } from "@/hooks/useSettings";

/** Submit button chat status (streaming UI only). */
export type ChatStatus = "submitted" | "streaming" | "ready" | "error";

export type PromptInputProps = HTMLAttributes<HTMLFormElement>;

export const PromptInput = ({ className, ...props }: PromptInputProps) => (
  <form
    className={cn(
      "w-full divide-y overflow-hidden rounded-3xl border bg-secondary/50 shadow-sm",
      className,
    )}
    {...props}
  />
);

export type PromptInputTextareaHandle = {
  focus(options?: FocusOptions): void;
  clear(): void;
  insertText(text: string): void;
  readonly value: string;
};

export type PromptInputTextareaProps = ComponentProps<typeof Textarea> & {
  minHeight?: number;
  maxHeight?: number;
  onFilesPasted?: (files: File[]) => void;
};

/**
 * Content height of a textarea, measured on a hidden out-of-flow clone.
 *
 * Measuring by setting the live element to `height: auto` changes the
 * composer's height for one layout pass. That grows the conversation viewport,
 * so the browser clamps the scroller's scrollTop; restoring and then animating
 * the height makes the whole list jump by the clamped amount. The clone is
 * position:fixed, so it has no effect on the chat layout.
 */
function measureContentHeight(el: HTMLTextAreaElement) {
  const clone = el.cloneNode() as HTMLTextAreaElement;
  clone.value = el.value;
  clone.setAttribute("aria-hidden", "true");
  clone.tabIndex = -1;
  clone.removeAttribute("id");
  clone.removeAttribute("name");
  clone.removeAttribute("data-chat-composer");
  const style = clone.style;
  style.position = "fixed";
  style.top = "0";
  style.left = "-10000px";
  style.visibility = "hidden";
  style.pointerEvents = "none";
  style.width = `${el.getBoundingClientRect().width}px`;
  style.height = "auto";
  style.minHeight = "0";
  style.maxHeight = "none";
  style.overflow = "hidden";
  style.transition = "none";
  document.body.appendChild(clone);
  const height = clone.scrollHeight;
  clone.remove();
  return height;
}

export const PromptInputTextarea = forwardRef<
  PromptInputTextareaHandle,
  PromptInputTextareaProps
>(
  (
    {
      onChange,
      onFilesPasted,
      className,
      placeholder = "What would you like to know?",
      value,
      minHeight = 24,
      maxHeight = 200,
      ...props
    },
    ref,
  ) => {
    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState((value as string) || "");
    const inputValue = (isControlled ? value : internalValue) as string;
    const { settings } = useSettings();
    const internalRef = useRef<HTMLTextAreaElement>(null);

    const adjustHeight = useCallback(() => {
      const el = internalRef.current;
      if (!el) return;

      const currentHeight = el.getBoundingClientRect().height;
      const scrollH = measureContentHeight(el);
      const next = Math.min(Math.max(scrollH, minHeight), maxHeight);

      // Snap to the current pixel height (cancelling any running transition),
      // then re-enable the CSS transition and let it animate to the target.
      el.style.transition = "none";
      el.style.height = `${currentHeight}px`;

      void el.offsetHeight;

      el.style.transition = "";
      el.style.height = `${next}px`;
      el.style.overflowY = scrollH > maxHeight ? "auto" : "hidden";
    }, [minHeight, maxHeight]);

    useEffect(() => {
      adjustHeight();
    }, [inputValue, adjustHeight]);

    // Native side of the image-keyboard bridge: the APK reads the committed
    // image and dispatches it here, because the IME cannot paste it into a
    // WebView textarea directly.
    useEffect(() => {
      if (!onFilesPasted) return;
      const onNativePaste = (event: Event) => {
        const detail = (
          event as CustomEvent<{ dataUrl?: string; name?: string; type?: string }>
        ).detail;
        if (!detail?.dataUrl) return;
        void fetch(detail.dataUrl)
          .then((response) => response.blob())
          .then((blob) => {
            const type = detail.type || blob.type || "image/png";
            const ext = type.split("/")[1]?.split("+")[0] || "png";
            onFilesPasted([
              new File([blob], detail.name || `pasted-image.${ext}`, { type }),
            ]);
          })
          .catch(() => {});
      };
      window.addEventListener("aiui:paste-image", onNativePaste);
      return () => window.removeEventListener("aiui:paste-image", onNativePaste);
    }, [onFilesPasted]);

    useImperativeHandle(
      ref,
      () => ({
        focus: (options?: FocusOptions) => internalRef.current?.focus(options),
        clear: () => setInternalValue(""),
        insertText: (text: string) => {
          setInternalValue((prev) => prev + text);
          setTimeout(() => {
            const el = internalRef.current;
            if (el) {
              const event = new Event("input", { bubbles: true });
              el.dispatchEvent(event);
              el.selectionStart = el.value.length;
              el.selectionEnd = el.value.length;
              el.scrollTop = el.scrollHeight;
            }
          }, 0);
        },
        get value() {
          return internalRef.current?.value ?? "";
        },
      }),
      [],
    );

    const setRefs = useCallback((el: HTMLTextAreaElement | null) => {
      (
        internalRef as React.MutableRefObject<HTMLTextAreaElement | null>
      ).current = el;
    }, []);

    const handleKeyDown: KeyboardEventHandler<HTMLTextAreaElement> =
      useCallback(
        (e) => {
          if (e.key === "Enter") {
            if (e.shiftKey) {
              return;
            }

            if (resolveEnterAction(settings?.enterBehavior) === "newline") {
              return;
            }

            e.preventDefault();
            const form = e.currentTarget.form;
            if (form) {
              form.requestSubmit();
            }
          }
        },
        [settings],
      );

    const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      if (!onFilesPasted) return;

      const files = filesFromClipboard(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        onFilesPasted(files);
        return;
      }

      void readClipboardImageFiles().then((asyncFiles) => {
        if (asyncFiles.length > 0) onFilesPasted(asyncFiles);
      });
    };

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (!isControlled) {
        setInternalValue(e.target.value);
      }
      onChange?.(e);
    };

    return (
      <Textarea
        rows={1}
        ref={setRefs}
        className={cn(
          "w-full resize-none rounded-none border-none py-3 px-5 shadow-none outline-none ring-0",
          "bg-transparent dark:bg-transparent overflow-hidden transition-[height] duration-150 ease-in-out",
          "focus-visible:ring-0",
          getTextDirection(inputValue),
          className,
        )}
        name="message"
        data-chat-composer=""
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        placeholder={placeholder}
        value={inputValue}
        {...props}
      />
    );
  },
);
PromptInputTextarea.displayName = "PromptInputTextarea";

export type PromptInputToolbarProps = HTMLAttributes<HTMLDivElement>;

export const PromptInputToolbar = ({
  className,
  ...props
}: PromptInputToolbarProps) => (
  <div
    className={cn(
      "flex items-center justify-between border-none py-1.5 px-1.5",
      className,
    )}
    {...props}
  />
);

export type PromptInputToolsProps = HTMLAttributes<HTMLDivElement>;

export const PromptInputTools = ({
  className,
  ...props
}: PromptInputToolsProps) => (
  <div className={cn("flex items-center gap-1", className)} {...props} />
);

export type PromptInputButtonProps = ComponentProps<typeof Button>;

export const PromptInputButton = ({
  variant = "ghost",
  className,
  size,
  ...props
}: PromptInputButtonProps) => {
  const newSize =
    (size ?? Children.count(props.children) > 1) ? "default" : "icon";

  return (
    <Button
      className={cn(
        "shrink-0 gap-1.5 rounded-full",
        variant === "ghost" && "text-muted-foreground",
        newSize === "default" && "px-3",
        className,
      )}
      size={newSize}
      type="button"
      variant={variant}
      {...props}
    />
  );
};

export type PromptInputSubmitProps = ComponentProps<typeof Button> & {
  status?: ChatStatus;
  onStop?: () => void;
};

export const PromptInputSubmit = ({
  className,
  variant = "default",
  size = "icon",
  status,
  children,
  onStop,
  ...props
}: PromptInputSubmitProps) => {
  let Icon = <SendIcon className="size-4" />;

  if (status === "submitted") {
    Icon = <Loader2Icon className="size-4 animate-spin" />;
  } else if (status === "streaming") {
    Icon = <SquareIcon className="size-4 fill-current" />;
  } else if (status === "error") {
    Icon = <XIcon className="size-4" />;
  }

  if (status === "streaming" && onStop) {
    return (
      <Button
        className={cn("gap-1.5 rounded-full", className)}
        size={size}
        type="button"
        variant={variant}
        onClick={onStop}
        title="Stop generating (Esc)"
        aria-label="Stop generating"
        {...props}
      >
        {children ?? Icon}
      </Button>
    );
  }

  return (
    <Button
      className={cn("gap-1.5 rounded-full", className)}
      size={size}
      type="submit"
      variant={variant}
      {...props}
    >
      {children ?? Icon}
    </Button>
  );
};
export const PromptInputModelSelect = ModelSelect;
