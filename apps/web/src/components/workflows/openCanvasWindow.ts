import { stackedThreadToast, toastManager } from "../ui/toast";

export async function openCanvasWindow(
  input: { environmentId: string; file?: string },
  failureTitle: string,
) {
  const opened = await window.desktopBridge?.openWorkflowWindow?.(input).catch(() => false);
  if (!opened) toastManager.add(stackedThreadToast({ type: "error", title: failureTitle }));
}
