import { afterEach, expect, it, vi } from "vite-plus/test";

const { add } = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("../ui/toast", () => ({
  toastManager: { add },
  stackedThreadToast: (toast: unknown) => toast,
}));
import { openCanvasWindow } from "./openCanvasWindow";

afterEach(() => {
  vi.unstubAllGlobals();
  add.mockClear();
});

it("reports a failed window launch and preserves the selected workflow", async () => {
  const openWorkflowWindow = vi.fn().mockRejectedValue(new Error("failed"));
  vi.stubGlobal("window", { desktopBridge: { openWorkflowWindow } });
  await openCanvasWindow({ environmentId: "env", file: "example.ts" }, "Could not open");
  expect(openWorkflowWindow).toHaveBeenCalledWith({ environmentId: "env", file: "example.ts" });
  expect(add).toHaveBeenCalledWith({ type: "error", title: "Could not open" });
});
