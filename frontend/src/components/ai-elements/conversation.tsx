"use client";

import { Button } from "@/components/ui/button";
import { ArrowDownIcon } from "lucide-react";
import type { ComponentProps } from "react";
import {
  useCallback,
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  forwardRef,
} from "react";
import { cn } from "@/lib/utils";

interface ConversationContextValue {
  isAtBottom: boolean;
  scrollToBottom: () => void;
}

const ConversationContext = createContext<ConversationContextValue | null>(
  null,
);

const useConversationContext = () => {
  const context = useContext(ConversationContext);
  if (!context) {
    throw new Error("Conversation components must be used within Conversation");
  }
  return context;
};

export type ConversationProps = ComponentProps<"div"> & {
  onScrollToBottom?: () => void;
};

/**
 * Space kept below the last message, so a sent message lands near the top of
 * the viewport. Shrinks to 0 when the scroll viewport is smaller than this
 * (keyboard open), which keeps the newest message visible at the bottom.
 */
export const CHAT_TAIL_SPACE = 450;

export const Conversation = forwardRef<HTMLDivElement, ConversationProps>(
  ({ className, onScrollToBottom, children, ...props }, ref) => {
    const [isAtBottom, setIsAtBottom] = useState(true);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const atBottomRef = useRef(isAtBottom);

    const checkIfAtBottom = useCallback(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      const threshold = 100;
      const bottom =
        container.scrollHeight - container.scrollTop - container.clientHeight <=
        threshold;
      // Keep the ref in step with the scroll event itself. Waiting for the
      // commit effect leaves a window where a resize/mutation can still pin the
      // view back to the bottom after the user starts scrolling up.
      atBottomRef.current = bottom;
      setIsAtBottom(bottom);
    }, []);

    const scrollToBottom = useCallback(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
      onScrollToBottom?.();
    }, [onScrollToBottom]);

    useEffect(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      checkIfAtBottom();
      container.addEventListener("scroll", checkIfAtBottom);
      return () => container.removeEventListener("scroll", checkIfAtBottom);
    }, [checkIfAtBottom]);

    // Keep the newest messages pinned while the viewport height animates
    // (keyboard opening/closing). Otherwise the list keeps its old scroll
    // offset and the bottom messages slide under the keyboard while the
    // composer moves up.
    useEffect(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      let tail: HTMLElement | null = null;
      let lastTail: HTMLElement | null = null;
      let lastTailHeight = -1;
      let content: HTMLElement | null = null;

      const syncTail = () => {
        const viewport = container.clientHeight;

        // Size the tail spacer from the real scroll viewport, not the whole
        // chat column: the spacer lives inside the scroller, so measuring it
        // against the column would push the last message above the top.
        //
        // Written straight onto the spacer instead of via a custom property: a
        // custom property here is inherited by every message row, and changing
        // it restyles the entire list on each animation frame.
        if (!tail || !tail.isConnected) {
          tail = container.querySelector<HTMLElement>("[data-chat-tail]");
        }
        if (tail) {
          const height = Math.max(0, viewport - CHAT_TAIL_SPACE);
          // A remounted spacer starts from the CSS fallback (100dvh - 450px),
          // which is too tall above the keyboard. Write it even when the
          // computed height matches the previous spacer's.
          if (tail !== lastTail || height !== lastTailHeight) {
            lastTail = tail;
            lastTailHeight = height;
            tail.style.minHeight = `${height}px`;
          }
        }
      };

      const pinToBottom = () => {
        if (atBottomRef.current) container.scrollTop = container.scrollHeight;
      };

      let viewportObserver: ResizeObserver | undefined;
      let contentObserver: ResizeObserver | undefined;
      if (typeof ResizeObserver !== "undefined") {
        // Only a viewport resize (keyboard opening/closing) should re-pin the
        // list. Content growth is new/streaming messages: pinning there steals
        // the smooth scroll after sending and drags the view down while the
        // user is reading the top of a streaming response.
        viewportObserver = new ResizeObserver(() => {
          syncTail();
          pinToBottom();
        });
        viewportObserver.observe(container);
        contentObserver = new ResizeObserver(syncTail);
      }

      const observeContent = () => {
        if (!contentObserver) return;
        const next = container.firstElementChild;
        const nextContent = next instanceof HTMLElement ? next : null;
        if (nextContent === content) return;
        if (content) contentObserver.unobserve(content);
        content = nextContent;
        if (content) contentObserver.observe(content);
      };

      observeContent();
      syncTail();
      pinToBottom();

      // The first child switches between the welcome view and the message list,
      // and can be swapped when a conversation loads. Without re-observing the
      // current child, message growth and a freshly mounted tail spacer go
      // unnoticed and keep the stale dvh-based fallback height.
      const childObserver = new MutationObserver(() => {
        const previousContent = content;
        observeContent();
        // Sibling changes (the scroll button mounting/unmounting) must not pin
        // the view back to the bottom; only resize the spacer. A content swap
        // can still jump to the bottom when we were already there.
        if (content !== previousContent) {
          syncTail();
          pinToBottom();
        } else {
          syncTail();
        }
      });
      childObserver.observe(container, { childList: true });

      return () => {
        viewportObserver?.disconnect();
        contentObserver?.disconnect();
        childObserver.disconnect();
        tail?.style.removeProperty("min-height");
      };
    }, []);

    return (
      <ConversationContext.Provider value={{ isAtBottom, scrollToBottom }}>
        <div className={cn("relative flex-1 min-h-0", className)} {...props}>
          <div
            ref={(node) => {
              scrollContainerRef.current = node;
              if (typeof ref === "function") {
                ref(node);
              } else if (ref) {
                ref.current = node;
              }
            }}
            className="h-full overflow-y-auto bg-background"
            style={{ scrollbarGutter: "stable", overflowAnchor: "none" }}
            role="log"
          >
            {children}
          </div>
        </div>
      </ConversationContext.Provider>
    );
  },
);

Conversation.displayName = "Conversation";

export type ConversationContentProps = ComponentProps<"div">;

export const ConversationContent = ({
  className,
  ...props
}: ConversationContentProps) => (
  <div className={cn("p-4 w-full max-w-full", className)} {...props} />
);

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

export const ConversationScrollButton = ({
  className,
  ...props
}: ConversationScrollButtonProps) => {
  const { isAtBottom, scrollToBottom } = useConversationContext();

  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  return (
    !isAtBottom && (
      <Button
        className={cn(
          "absolute bottom-4 left-[50%] translate-x-[-50%] rounded-full",
          className,
        )}
        onClick={handleScrollToBottom}
        size="icon"
        type="button"
        variant="outline"
        {...props}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
    )
  );
};

export { useConversationContext };
