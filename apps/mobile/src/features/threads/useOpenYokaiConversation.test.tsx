import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { EnvironmentId, ProjectId, ThreadId, DEFAULT_SERVER_SETTINGS } from "@hyakki/contracts";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  unarchive: vi.fn(),
  archived: vi.fn(),
  refresh: vi.fn(),
  select: vi.fn(),
  alert: vi.fn(),
  config: { current: null as unknown },
  allowed: true,
}));
vi.mock("gt-react-native", () => ({ useGT: () => (text: string) => text }));
vi.mock("../../components/ui/Dialog", () => ({ alert: mocks.alert }));
vi.mock("../../lib/uuid", () => ({ uuidv4: () => "test-thread" }));
vi.mock("../../lib/modelOptions", () => ({
  buildModelOptions: () => [],
  resolveDefaultableModelSelection: () => ({ instanceId: "provider", model: "model" }),
  resolveNewTaskModelSelection: ({ draftSelection }: { draftSelection: unknown }) => draftSelection,
}));
vi.mock("../../state/atom-registry", () => ({
  appAtomRegistry: {
    get: (atom: unknown) =>
      atom === "permission" ? mocks.allowed : atom === "shell" ? null : mocks.config.current,
  },
}));
vi.mock("../../state/entities", () => ({
  useProjects: () => [{ environmentId: "env", id: "project", archivedAt: null }],
}));
vi.mock("../../state/server", () => ({
  environmentServerConfigsAtom: {},
  serverEnvironment: { updateSettings: { permissionAtom: () => "permission" } },
}));
vi.mock("../../state/session", () => ({ readEnvironmentScope: () => true }));
vi.mock("../../state/threads", () => ({
  threadEnvironment: { create: "create", unarchive: "unarchive" },
  environmentThreadShells: { threadShellAtom: () => "shell" },
}));
vi.mock("./loadArchivedYokaiThreads", () => ({ loadArchivedYokaiThreads: mocks.archived }));
vi.mock("../archive/useArchivedThreadSnapshots", () => ({
  refreshArchivedThreadsForEnvironment: mocks.refresh,
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand: (command: string) =>
    command === "create" ? mocks.create : command === "unarchive" ? mocks.unarchive : mocks.update,
}));
vi.mock("../layout/workspace/useSelectWorkspaceDetail", () => ({
  useSelectWorkspaceDetail: () => mocks.select,
}));
import { useOpenYokaiConversation } from "./useOpenYokaiConversation";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
  mocks.allowed = true;
});

describe("mobile Yokai conversation creation", () => {
  it("does not restore a conversation whose Yokai binding changed during lookup", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "archive-changed",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: ThreadId.make("old-thread"),
      modelSelection: null,
    };
    const config = (threadId: typeof profile.threadId | null) =>
      new Map([
        [
          environmentId,
          { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [{ ...profile, threadId }] } },
        ],
      ]);
    mocks.config.current = config(profile.threadId);
    let finish!: (value: Array<{ id: typeof profile.threadId }>) => void;
    mocks.archived.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    let pending!: Promise<void>;
    await act(async () => {
      pending = open(environmentId, profile.id);
    });
    mocks.config.current = config(null);
    await act(async () => {
      finish([{ id: profile.threadId }]);
      await pending;
    });
    expect(mocks.unarchive).not.toHaveBeenCalled();
    expect(mocks.select).not.toHaveBeenCalled();
  });
  it("unarchives a linked conversation before opening it", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "archived",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: ThreadId.make("archived-thread"),
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.archived.mockResolvedValue([{ id: profile.threadId }]);
    mocks.unarchive.mockResolvedValue({ _tag: "Success" });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.unarchive).toHaveBeenCalledWith({
      environmentId,
      input: { threadId: profile.threadId },
    });
    expect(mocks.refresh).toHaveBeenCalledWith(environmentId);
    expect(mocks.select).toHaveBeenCalledWith({
      name: "Thread",
      params: { environmentId: "env", threadId: "archived-thread" },
    });
  });
  it("does not open an archived conversation when restoration fails", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "archive-failure",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: ThreadId.make("archived-thread"),
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.archived.mockResolvedValue([{ id: profile.threadId }]);
    mocks.unarchive.mockResolvedValue({ _tag: "Failure" });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenCalledWith("The thread could not be unarchived.");
  });
  it("retries a failed create with the same thread and command IDs", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "create-retry",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.create
      .mockResolvedValueOnce({ _tag: "Failure" })
      .mockResolvedValueOnce({ _tag: "Success" });
    mocks.update.mockResolvedValue({
      _tag: "Success",
      value: { yokais: [{ ...profile, threadId: ThreadId.make("test-thread") }] },
    });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[0]?.[0].input.threadId).toBe(
      mocks.create.mock.calls[1]?.[0].input.threadId,
    );
    expect(mocks.create.mock.calls[0]?.[0].input.commandId).toBe(
      mocks.create.mock.calls[1]?.[0].input.commandId,
    );
    expect(mocks.select).toHaveBeenCalledTimes(1);
  });
  it("does not create an orphan when settings cannot be changed", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "denied",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.allowed = false;
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenCalledWith("This connection cannot start a Yokai conversation.");
  });
  it("retries linking without creating another conversation", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "retry",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.create.mockResolvedValue({ _tag: "Success" });
    mocks.update.mockResolvedValueOnce({ _tag: "Failure" }).mockResolvedValueOnce({
      _tag: "Success",
      value: { yokais: [{ ...profile, threadId: ThreadId.make("test-thread") }] },
    });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledTimes(2);
    expect(mocks.select).toHaveBeenCalledWith({
      name: "Thread",
      params: { environmentId: "env", threadId: "test-thread" },
    });
  });
  it("does not open its thread when another device linked a different one", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "conflict",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    mocks.create.mockResolvedValue({ _tag: "Success" });
    mocks.update.mockResolvedValue({
      _tag: "Success",
      value: { yokais: [{ ...profile, threadId: ThreadId.make("other-thread") }] },
    });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    await act(async () => open(environmentId, profile.id));
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenCalledWith(
      "This Yokai changed on another device. Reopen it to see its conversation.",
    );
  });
  it("ignores another start while creation is in flight", async () => {
    const environmentId = EnvironmentId.make("env");
    const profile = {
      id: "concurrent",
      name: "Kappa",
      role: "",
      description: "",
      instructions: "",
      projectId: ProjectId.make("project"),
      threadId: null,
      modelSelection: null,
    };
    mocks.config.current = new Map([
      [environmentId, { settings: { ...DEFAULT_SERVER_SETTINGS, yokais: [profile] } }],
    ]);
    let resolveCreate!: (value: { _tag: "Success" }) => void;
    mocks.create.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    mocks.update.mockResolvedValue({
      _tag: "Success",
      value: { yokais: [{ ...profile, threadId: ThreadId.make("test-thread") }] },
    });
    let open!: ReturnType<typeof useOpenYokaiConversation>["open"];
    function Harness() {
      open = useOpenYokaiConversation().open;
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root!.render(<Harness />));
    let first!: Promise<void>;
    await act(async () => {
      first = open(environmentId, profile.id);
      await open(environmentId, profile.id);
    });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveCreate({ _tag: "Success" });
      await first;
    });
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.select).toHaveBeenCalledTimes(1);
  });
});
