import { DEFAULT_SERVER_SETTINGS, EnvironmentId, ProjectId, ThreadId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  config: { current: null as unknown },
  update: vi.fn(),
  mode: vi.fn(),
  model: vi.fn(),
  back: vi.fn(),
  alert: vi.fn(),
  projects: [] as unknown[],
  shell: {
    runtimeMode: "full-access",
    modelSelection: { instanceId: "provider", model: "old" },
    worktreePath: null,
  },
}));
vi.mock("@effect/atom-react", () => ({
  useAtomValue: (atom: string) => (atom === "configs" ? mocks.config.current : true),
  useAtomMount: () => {},
}));
vi.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ goBack: mocks.back, dispatch: vi.fn() }),
  usePreventRemove: () => {},
}));
vi.mock("gt-react-native", () => ({
  useGT: () => (text: string) => text,
  useMessages: () => (text: string) => text,
  msg: (text: string) => text,
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Pressable: ({
    children,
    onPress,
    disabled,
  }: {
    children?: ReactNode;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  AppTextInput: () => <input />,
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
vi.mock("../../components/ui/Dialog", () => ({ alert: mocks.alert }));
vi.mock("../../components/ui/SheetHeader", () => ({ SheetHeader: () => null }));
vi.mock("../../components/ui/ThemedSwitch", () => ({
  ThemedSwitch: ({
    value,
    onValueChange,
    accessibilityLabel,
  }: {
    value: boolean;
    onValueChange: (value: boolean) => void;
    accessibilityLabel?: string;
  }) => (
    <button aria-pressed={value} onClick={() => onValueChange(!value)}>
      {accessibilityLabel ?? "Toggle automatic backups"}
    </button>
  ),
}));
vi.mock("../../state/server", () => ({
  environmentServerConfigsAtom: "configs",
  serverEnvironment: {
    updateSettings: { permissionAtom: () => "permission" },
    providerRuntimeModeLimits: () => "limits",
  },
}));
vi.mock("../../state/entities", () => ({
  useProjects: () => mocks.projects,
  useQuietThreadShell: () => mocks.shell,
}));
vi.mock("../../state/provider-workspace-snapshot-refresh", () => ({
  providerWorkspaceSnapshotRefresh: () => "scan",
}));
vi.mock("../../state/query", () => ({ useEnvironmentQuery: () => ({ data: null }) }));
vi.mock("../../state/session", () => ({ useEnvironmentScope: () => true }));
vi.mock("../../state/threads", () => ({
  threadEnvironment: { setRuntimeMode: "mode", setModelSelection: "model" },
}));
vi.mock("../../state/use-composer-drafts", () => ({
  updateComposerDraftSettings: vi.fn(),
  releaseComposerDraftModelSelection: vi.fn(),
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand: (command: unknown) =>
    command === "mode" ? mocks.mode : command === "model" ? mocks.model : mocks.update,
}));
vi.mock("../../lib/uuid", () => ({ uuidv4: () => "uuid" }));
vi.mock("../../lib/modelOptions", () => ({
  buildModelOptions: () => [],
  groupByProvider: () => [],
  withStoredThreadModelOptions: (selection: unknown) => selection,
  resolveDefaultableModelSelection: () => null,
  resolveNewTaskModelSelection: () => null,
}));
vi.mock("../../state/use-model-option-memory", () => ({
  withRememberedModelOptions: (selection: unknown) => selection,
}));
vi.mock("./YokaiTables", () => ({ YokaiTables: () => null }));
vi.mock("./YokaiFiles", () => ({ YokaiFiles: () => null }));
vi.mock("./YokaiRoutines", () => ({ YokaiRoutines: () => null }));
vi.mock("./ThreadSettingsSheet", () => ({
  ThreadSettingsPickerScreen: ({
    onSelectModel,
    onClose,
    selectedModel,
    title,
    showModelOptions,
    onUpdateOptionSelections,
  }: {
    onSelectModel: (option: unknown) => void;
    onClose: () => void;
    selectedModel: unknown;
    title: string;
    showModelOptions?: boolean;
    onUpdateOptionSelections: (options: Array<{ id: string; value: string }>) => void;
  }) => (
    <>
      <button
        onClick={() => {
          if (title === "Add backup model" && selectedModel !== null)
            throw new Error("Backup picker must not mark the active model as already chosen");
          onSelectModel({ selection: { instanceId: "provider", model: "new" } });
          onClose();
        }}
      >
        Pick new model
      </button>
      {showModelOptions ? (
        <button
          onClick={() => {
            onUpdateOptionSelections([{ id: "effort", value: "high" }]);
            onClose();
          }}
        >
          Set effort
        </button>
      ) : null}
    </>
  ),
}));
vi.mock("./thread-settings-options", () => ({
  runtimeModeChoicesForSupportedModes: () => [
    { mode: "approval-required", label: "Supervised", description: "Ask first" },
    { mode: "full-access", label: "Full access", description: "Allow" },
  ],
  withManagedRuntimeModeLimits: (choices: unknown) => choices,
  withProviderRuntimeModeLimits: (choices: unknown) => choices,
}));
import { YokaiSettingsSheet } from "./YokaiSettingsSheet";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
  mocks.projects = [];
  mocks.shell = {
    runtimeMode: "full-access",
    modelSelection: { instanceId: "provider", model: "old" },
    worktreePath: null,
  };
});
it("reopens with the saved profile until a newer settings snapshot arrives", async () => {
  const environmentId = EnvironmentId.make("snapshot-env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    memoryEnabled: false,
    projectId: ProjectId.make("project"),
    threadId: null,
    modelSelection: null,
  };
  const config = {
    settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
    environment: { capabilities: { yokaiPartialEdits: true, yokaiMemoryToggle: true } },
    providers: [],
  };
  mocks.config.current = new Map([[environmentId, config]]);
  mocks.update.mockResolvedValue({
    _tag: "Success",
    value: { yokais: [{ ...profile, memoryEnabled: true }] },
  });
  const container = document.createElement("div");
  const render = async () => {
    root = createRoot(container);
    await act(async () =>
      root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
    );
  };
  const memory = () =>
    [...container.querySelectorAll("button")].find((button) => button.textContent === "Memory")!;
  await render();
  expect(memory().getAttribute("aria-pressed")).toBe("false");
  await act(async () => memory().click());
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  await act(async () => root!.unmount());
  await render();
  expect(memory().getAttribute("aria-pressed")).toBe("true");
  await act(async () => root!.unmount());
  mocks.config.current = new Map([
    [
      environmentId,
      {
        ...config,
        settings: { ...config.settings, yokais: [{ ...profile, memoryEnabled: false }] },
      },
    ],
  ]);
  await render();
  expect(memory().getAttribute("aria-pressed")).toBe("false");
});

it("can unlink a missing conversation while keeping the Yokai", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("missing"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiConversationUnbind: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({
    _tag: "Success",
    value: { yokais: [{ ...profile, threadId: null }] },
  });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Set up a new conversation")!
      .click(),
  );
  expect(mocks.update).not.toHaveBeenCalled();
  await act(async () => mocks.alert.mock.calls[0]![2][1].onPress());
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { unbindYokaiConversation: { id: "kappa", threadId: "missing" } } },
  });
  expect(mocks.back).not.toHaveBeenCalled();
});
it("saves a chosen subset of tracked folders", async () => {
  const environmentId = EnvironmentId.make("env");
  const projectId = ProjectId.make("project");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId,
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.projects = [
    {
      id: projectId,
      environmentId,
      workspaceRoot: "/project",
      trackedFolders: [
        { name: "API", path: "/api" },
        { name: "Docs", path: "/docs" },
      ],
    },
  ];
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiWorkspaceFolders: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  const click = async (text: string) =>
    act(async () =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent?.includes(text))!
        .click(),
    );
  await click("Choose folders");
  await click("Docs");
  await click("Save Yokai");
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", workspaceFolderPaths: ["/api"] } } },
  });
});
it("restores the default of all tracked folders", async () => {
  const environmentId = EnvironmentId.make("env");
  const projectId = ProjectId.make("project");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId,
    threadId: ThreadId.make("thread"),
    modelSelection: null,
    workspaceFolderPaths: [],
  };
  mocks.projects = [
    {
      id: projectId,
      environmentId,
      workspaceRoot: "/project",
      trackedFolders: [{ name: "API", path: "/api" }],
    },
  ];
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiWorkspaceFolders: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("All tracked folders"))!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", workspaceFolderPaths: null } } },
  });
});
it("lets a Yokai remove a folder that is no longer tracked", async () => {
  const environmentId = EnvironmentId.make("env");
  const projectId = ProjectId.make("project");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId,
    threadId: ThreadId.make("thread"),
    modelSelection: null,
    workspaceFolderPaths: ["/removed"],
  };
  mocks.projects = [
    { id: projectId, environmentId, workspaceRoot: "/project", trackedFolders: [] },
  ];
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiWorkspaceFolders: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  expect(container.textContent).toContain("/removed");
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Remove from selection")!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", workspaceFolderPaths: [] } } },
  });
});
it("resolves a shared conversation without removing the Yokai", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  const other = { ...profile, id: "tengu" };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile, other] },
        environment: { capabilities: { yokaiConversationUnbind: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({
    _tag: "Success",
    value: { yokais: [{ ...profile, threadId: null }, other] },
  });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Unlink conversation")!
      .click(),
  );
  expect(mocks.update).not.toHaveBeenCalled();
  await act(async () => mocks.alert.mock.calls[0]![2][1].onPress());
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { unbindYokaiConversation: { id: "kappa", threadId: "thread" } } },
  });
  expect(mocks.back).not.toHaveBeenCalled();
});
it("confirms removal while retaining the conversation", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Remove Yokai")!
      .click(),
  );
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.alert.mock.calls[0]![1]).toContain("conversation and schedules will remain active");
  expect(mocks.alert.mock.calls[0]![1]).toContain("saved memories will be deleted");
  await act(async () => mocks.alert.mock.calls[0]![2][1].onPress());
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { removeYokai: "kappa" } },
  });
  expect(mocks.back).toHaveBeenCalled();
});
it("saves account read restrictions for this Yokai", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiPrivateReadPolicy: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  const click = async (label: string) =>
    act(async () =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === label)!
        .click(),
    );
  await click("Private account reads");
  await click("Gmail");
  await click("Save Yokai");
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", disabledPrivateReadServices: ["gmail"] } } },
  });
});

it("saves an ordered backup model and automatic switching", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiBackupModels: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  const click = async (label: string) =>
    act(async () =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === label)!
        .click(),
    );
  await click("Switch automatically on usage limits");
  await click("Add backup model");
  await click("Pick new model");
  await click("Save Yokai");
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: {
      patch: {
        editYokai: {
          id: "kappa",
          backupModels: { automatic: true, order: [{ instanceId: "provider", model: "new" }] },
        },
      },
    },
  });
});
it("saves the Yokai permission mode and updates its existing conversation", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  mocks.mode.mockResolvedValue({ _tag: "Success" });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <YokaiSettingsSheet
        route={{
          params: { environmentId, yokaiId: "kappa" },
        }}
      />,
    ),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Supervised"))!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", runtimeMode: "approval-required" } } },
  });
  expect(mocks.mode).toHaveBeenCalledWith({
    environmentId,
    input: expect.objectContaining({ threadId: "thread", runtimeMode: "approval-required" }),
  });
  expect(mocks.back).toHaveBeenCalled();
});
it("keeps settings open if the conversation rejects the mode change", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  mocks.mode.mockResolvedValue({ _tag: "Failure" });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Supervised"))!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.back).not.toHaveBeenCalled();
  expect(mocks.alert).toHaveBeenCalledWith("Could not save changes. Try again.");
});
it("saves model options to the Yokai and its conversation", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  mocks.model.mockResolvedValue({ _tag: "Success" });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  const click = async (label: string) =>
    act(async () =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === label)!
        .click(),
    );
  await click("old");
  await click("Set effort");
  await click("Save Yokai");
  const modelSelection = {
    instanceId: "provider",
    model: "old",
    options: [{ id: "effort", value: "high" }],
  };
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", modelSelection } } },
  });
  expect(mocks.model).toHaveBeenCalledWith({
    environmentId,
    input: { threadId: "thread", modelSelection },
  });
});
it("saves the chosen model to the Yokai and its conversation", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true, yokaiThreadSettingsGuard: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  mocks.model.mockResolvedValue({ _tag: "Success" });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "old")!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Pick new model")!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: {
      patch: {
        editYokai: { id: "kappa", modelSelection: { instanceId: "provider", model: "new" } },
      },
    },
  });
  expect(mocks.model).toHaveBeenCalledWith({
    environmentId,
    input: {
      threadId: "thread",
      modelSelection: { instanceId: "provider", model: "new" },
      expectedYokaiId: "kappa",
    },
  });
});
it("does not overwrite a model changed on another device while editing permissions", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [profile] } });
  mocks.mode.mockResolvedValue({ _tag: "Success" });
  const container = document.createElement("div");
  root = createRoot(container);
  const render = () => (
    <YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />
  );
  await act(async () => root!.render(render()));
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Supervised"))!
      .click(),
  );
  mocks.shell = { ...mocks.shell, modelSelection: { instanceId: "provider", model: "remote" } };
  await act(async () => root!.render(render()));
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: { patch: { editYokai: { id: "kappa", runtimeMode: "approval-required" } } },
  });
  expect(mocks.model).not.toHaveBeenCalled();
});
it("does not apply thread settings after the Yokai is rebound during save", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  mocks.update.mockResolvedValue({
    _tag: "Success",
    value: { yokais: [{ ...profile, threadId: ThreadId.make("other") }] },
  });
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(<YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Supervised"))!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Save Yokai")!
      .click(),
  );
  expect(mocks.mode).not.toHaveBeenCalled();
  expect(mocks.model).not.toHaveBeenCalled();
  expect(mocks.alert).toHaveBeenCalledWith(
    "This Yokai changed on another device. Reopen it to see its conversation.",
  );
  expect(
    [...container.querySelectorAll("button")].find((button) => button.textContent === "Save Yokai")
      ?.disabled,
  ).toBe(true);
});
it("blocks saving a stale settings form after the conversation changes", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  const config = {
    settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
    environment: { capabilities: { yokaiPartialEdits: true } },
    providers: [],
  };
  mocks.config.current = new Map([[environmentId, config]]);
  const container = document.createElement("div");
  root = createRoot(container);
  const render = () => (
    <YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />
  );
  await act(async () => root!.render(render()));
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Supervised"))!
      .click(),
  );
  mocks.config.current = new Map([
    [
      environmentId,
      {
        ...config,
        settings: {
          ...config.settings,
          yokais: [{ ...profile, threadId: ThreadId.make("other") }],
        },
      },
    ],
  ]);
  await act(async () => root!.render(render()));
  const save = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Save Yokai",
  )!;
  expect(save.disabled).toBe(true);
  expect(container.textContent).toContain(
    "This Yokai changed on another device. Reopen it to see its conversation.",
  );
  expect(mocks.update).not.toHaveBeenCalled();
});
it("requires resolving a provider change before saving a pending model", async () => {
  const environmentId = EnvironmentId.make("env");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId: ThreadId.make("thread"),
    modelSelection: null,
  };
  mocks.config.current = new Map([
    [
      environmentId,
      {
        settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] },
        environment: { capabilities: { yokaiPartialEdits: true } },
        providers: [],
      },
    ],
  ]);
  const container = document.createElement("div");
  root = createRoot(container);
  const render = () => (
    <YokaiSettingsSheet route={{ params: { environmentId, yokaiId: "kappa" } }} />
  );
  await act(async () => root!.render(render()));
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "old")!
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Pick new model")!
      .click(),
  );
  mocks.shell = { ...mocks.shell, modelSelection: { instanceId: "other", model: "remote" } };
  await act(async () => root!.render(render()));
  expect(container.textContent).toContain("The conversation's provider changed.");
  expect(
    [...container.querySelectorAll("button")].find((button) => button.textContent === "Save Yokai")
      ?.disabled,
  ).toBe(true);
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Use current model")!
      .click(),
  );
  expect(container.textContent).toContain("remote");
  expect(mocks.model).not.toHaveBeenCalled();
});
