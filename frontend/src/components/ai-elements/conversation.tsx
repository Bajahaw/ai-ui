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

    const checkIfAtBottom = useCallback(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      const threshold = 100;
      const bottom =
        container.scrollHeight - container.scrollTop - container.clientHeight <=
        threshold;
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
    const atBottomRef = useRef(isAtBottom);
    useEffect(() => {
      atBottomRef.current = isAtBottom;
    }, [isAtBottom]);

    useEffect(() => {
      const container = scrollContainerRef.current;
      if (!container) return;

      let tail: HTMLElement | null = null;
      let lastTail = -1;

      const sync = () => {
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
          if (height !== lastTail) {
            lastTail = height;
            tail.style.minHeight = `${height}px`;
          }
        }

        if (atBottomRef.current) container.scrollTop = container.scrollHeight;
      };

      sync();

      if (typeof ResizeObserver === "undefined") return;

      const observer = new ResizeObserver(sync);
      observer.observe(container);
      const content = container.firstElementChild;
      if (content instanceof HTMLElement) observer.observe(content);
      return () => {
        observer.disconnect();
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
