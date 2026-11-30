import { EnvironmentId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ alert: vi.fn(), remove: vi.fn(), refresh: vi.fn() }));
vi.mock("gt-react-native", () => ({ useGT: () => (text: string) => text }));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => true }));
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
vi.mock("../../components/ui/Dialog", () => ({ alert: mocks.alert }));
vi.mock("../../state/server", () => ({
  serverEnvironment: {
    yokaiTables: () => "tables",
    yokaiTablePreview: () => "preview",
    removeYokaiTable: { permissionAtom: () => "permission" },
  },
}));
vi.mock("../../state/query", () => ({
  useEnvironmentQuery: (key: string) => ({
    data:
      key === "tables"
        ? [
            {
              name: "findings",
              owner: "kappa",
              sql: "CREATE TABLE findings (title TEXT)",
              rowCount: 1,
            },
          ]
        : { columns: ["title"], rows: [["Reviewed"]], truncated: false },
    isPending: false,
    isSuccess: true,
    error: null,
    refresh: mocks.refresh,
  }),
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => mocks.remove }));
import { YokaiTables } from "./YokaiTables";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
});

describe("mobile Yokai tables", () => {
  it("does not expose deletion when the environment does not support it", async () => {
    const container = document.createElement("div");
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <YokaiTables
          target={{ environmentId: EnvironmentId.make("env"), yokaiId: "kappa" }}
          canDelete={false}
        />,
      ),
    );
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((item) => item.textContent === "Tables")!
        .click(),
    );
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((item) => item.textContent === "findings")!
        .click(),
    );
    expect(container.textContent).toContain("title: Reviewed");
    expect(container.textContent).not.toContain("Delete table");
  });
  it("shows a row preview and deletes only after confirmation", async () => {
    const container = document.createElement("div");
    root = createRoot(container);
    mocks.remove.mockResolvedValue({ _tag: "Success" });
    await act(async () =>
      root!.render(
        <YokaiTables
          target={{ environmentId: EnvironmentId.make("env"), yokaiId: "kappa" }}
          canDelete
        />,
      ),
    );
    const click = async (label: string) => {
      const button = [...container.querySelectorAll("button")].find(
        (item) => item.textContent === label,
      );
      expect(button).toBeDefined();
      await act(async () => button!.click());
    };
    await click("Tables");
    await click("findings");
    expect(container.textContent).toContain("title: Reviewed");
    await click("Delete table");
    expect(mocks.remove).not.toHaveBeenCalled();
    const choices = mocks.alert.mock.calls[0]?.[2] as Array<{ text: string; onPress?: () => void }>;
    await act(async () => choices.find((choice) => choice.text === "Delete")?.onPress?.());
    expect(mocks.remove).toHaveBeenCalledWith({
      environmentId: "env",
      input: {
        yokaiId: "kappa",
        table: {
          name: "findings",
          owner: "kappa",
          sql: "CREATE TABLE findings (title TEXT)",
          rowCount: 1,
        },
      },
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
