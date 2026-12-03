import { createContext, useContext } from "react";

export type PanelDismissState = {
  /** Returns false when an interceptor consumed the dismiss. */
  requestDismiss: () => boolean;
  /** Return true to consume the dismiss (e.g. go back instead of closing). */
  registerDismissInterceptor: (interceptor: (() => boolean) | null) => void;
};

export const PanelDismissContext = createContext<PanelDismissState | null>(
  null,
);

export function usePanelDismiss(): PanelDismissState {
  const context = useContext(PanelDismissContext);
  if (!context) throw new Error("usePanelDismiss must be used inside SidePanel");
  return context;
}
