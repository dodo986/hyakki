import { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  refresh: vi.fn(),
  dispatch: vi.fn(),
  leave: vi.fn((action: () => void) => action()),
}));
vi.mock("gt-react-native", () => ({
  useGT: () => (text: string) => text,
  useMessages: () => (value: { id?: string; source?: string }) => value.source ?? value.id ?? "",
}));
vi.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ dispatch: mocks.dispatch }),
  StackActions: { replace: (name: string, params: unknown) => ({ name, params }) },
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Pressable: ({ children, onPress }: { children?: ReactNode; onPress: () => void }) => (
    <button onClick={onPress}>{children}</button>
  ),
}));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock("../../state/server", () => ({ serverEnvironment: { workflowRunsAbout: mocks.query } }));
vi.mock("../../state/query", () => ({
  useEnvironmentQuery: () => ({
    data: {
      runs: [
        {
          runId: "run-1",
          title: "Review",
          workflow: "research",
          parentRunId: null,
          endedAt: null,
          status: "running",
        },
      ],
      questions: [],
    },
    isPending: false,
    error: null,
    refresh: mocks.refresh,
  }),
}));
import { YokaiWorkflows } from "./YokaiWorkflows";
let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
});
it("loads the selected conversation's runs and opens one after leaving settings", async () => {
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <YokaiWorkflows
        environmentId={EnvironmentId.make("env")}
        threadId={ThreadId.make("kappa")}
        leave={mocks.leave}
      />,
    ),
  );
  expect(mocks.query).not.toHaveBeenCalled();
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Workflows")!
      .click(),
  );
  expect(mocks.query).toHaveBeenCalledWith({
    environmentId: "env",
    input: { subject: "", threadId: "kappa" },
  });
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Refresh")!
      .click(),
  );
  expect(mocks.refresh).toHaveBeenCalled();
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Review"))!
      .click(),
  );
  expect(mocks.leave).toHaveBeenCalled();
  expect(mocks.dispatch).toHaveBeenCalledWith({
    name: "WorkflowRun",
    params: { environmentId: "env", runId: "run-1" },
  });
});
