import { toastManager } from "@/components/ui/toast";

/** «Couldn't save …» toast after a failed write: the same hint everywhere, Retry when the action can be repeated. */
export const errorToast = (title: string, retry?: () => void) =>
  toastManager.add({
    type: "error",
    title,
    description: "Check your connection and try again.",
    ...(retry ? { actionProps: { children: "Retry", onClick: retry } } : {}),
  });
