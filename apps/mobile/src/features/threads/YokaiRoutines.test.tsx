import { EnvironmentId, ProjectId, ThreadId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  open: vi.fn(),
  query: vi.fn(),
  tasks: [] as Array<unknown>,
}));
vi.mock("gt-react-native", () => ({ useGT: () => (text: string) => text }));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => true }));
vi.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Pressable: ({ children, onPress }: { children?: ReactNode; onPress: () => void }) => (
    <button onClick={onPress}>{children}</button>
  ),
}));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock("../../components/ui/Button", () => ({
  Button: ({
    label,
    onPress,
    disabled,
  }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {label}
    </button>
  ),
}));
vi.mock("../../state/server", () => ({
  serverEnvironment: {
    scheduledTasksLive: mocks.query,
    upsertScheduledTask: { permissionAtom: () => "permission" },
  },
}));
vi.mock("../../state/query", () => ({
  useEnvironmentQuery: () => ({
    data: { tasks: mocks.tasks },
    isPending: false,
    isSuccess: true,
    error: null,
  }),
}));
vi.mock("../../state/environments", () => ({
  useEnvironments: () => ({ environments: [{ environmentId: "env", label: "Server" }] }),
}));
vi.mock("../settings/settings-navigation", () => ({ openSettings: mocks.open }));
vi.mock("../settings/scheduled-task-editor-state", () => ({
  startScheduledTaskEditor: mocks.start,
}));
import { YokaiRoutines } from "./YokaiRoutines";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
  mocks.tasks = [];
});
it("shows only routines for the selected project and conversation", async () => {
  mocks.tasks = [
    { id: "mine", title: "My routine", projectId: "project", threadId: "thread", enabled: true },
    {
      id: "other-thread",
      title: "Other conversation",
      projectId: "project",
      threadId: "other",
      enabled: true,
    },
    {
      id: "other-project",
      title: "Other project",
      projectId: "other",
      threadId: "thread",
      enabled: true,
    },
  ];
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <YokaiRoutines
        environmentId={EnvironmentId.make("env")}
        projectId={ProjectId.make("project")}
        threadId={ThreadId.make("thread")}
        modelSelection={null}
        runtimeMode="approval-required"
        leave={(action) => action()}
      />,
    ),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Routines")!
      .click(),
  );
  expect(mocks.query).toHaveBeenCalledWith({ environmentId: "env", input: {} });
  expect(container.textContent).toContain("My routine");
  expect(container.textContent).not.toContain("Other conversation");
  expect(container.textContent).not.toContain("Other project");
});
it("creates a routine draft scoped to the selected Yokai conversation", async () => {
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <YokaiRoutines
        environmentId={EnvironmentId.make("env")}
        projectId={ProjectId.make("project")}
        threadId={ThreadId.make("thread")}
        modelSelection={null}
        runtimeMode="approval-required"
        leave={(action) => action()}
      />,
    ),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Routines")!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((item) => item.textContent === "Create routine")!
      .click(),
  );
  expect(mocks.start).toHaveBeenCalledWith(
    expect.objectContaining({
      environmentId: "env",
      environmentLabel: "Server",
      draft: expect.objectContaining({
        projectId: "project",
        threadId: "thread",
        threadMode: "continue",
        workspace: "root",
        runtimeMode: "approval-required",
      }),
    }),
  );
  expect(mocks.open).toHaveBeenCalledWith(expect.anything(), "SettingsScheduledTaskNew");
});
