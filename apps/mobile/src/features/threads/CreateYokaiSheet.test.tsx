import { EnvironmentId, ProjectId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  allowed: true,
  update: vi.fn(),
  dispatch: vi.fn(),
  alert: vi.fn(),
}));
const environmentId = EnvironmentId.make("environment");
const projectId = ProjectId.make("project");
vi.mock("@effect/atom-react", () => ({
  useAtomValue: (atom: string) =>
    atom === "configs"
      ? new Map([
          [
            environmentId,
            {
              environment: { label: "Local", capabilities: { yokaiProfiles: true } },
              settings: { yokais: [] },
            },
          ],
        ])
      : mocks.allowed,
}));
vi.mock("@react-navigation/native", () => ({
  StackActions: { replace: (name: string, params: unknown) => ({ name, params }) },
  useNavigation: () => ({ dispatch: mocks.dispatch, goBack: vi.fn() }),
  usePreventRemove: () => {},
}));
vi.mock("gt-react-native", () => ({ useGT: () => (text: string) => text }));
vi.mock("react-native", () => ({
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Pressable: ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <button onClick={onPress}>{children}</button>
  ),
}));
vi.mock("../../components/ui/AppText", () => ({
  AppText: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  AppTextInput: ({
    accessibilityLabel,
    value,
    onChangeText,
  }: {
    accessibilityLabel: string;
    value: string;
    onChangeText: (value: string) => void;
  }) => (
    <input
      aria-label={accessibilityLabel}
      value={value}
      onChange={(event) => onChangeText(event.target.value)}
    />
  ),
}));
vi.mock("../../components/ui/Button", () => ({
  Button: ({
    label,
    disabled,
    onPress,
  }: {
    label: string;
    disabled: boolean;
    onPress: () => void;
  }) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("../../components/ui/Dialog", () => ({ alert: mocks.alert }));
vi.mock("../../components/ui/SheetHeader", () => ({ SheetHeader: () => null }));
vi.mock("../../lib/uuid", () => ({ uuidv4: () => "new-yokai" }));
vi.mock("../../state/entities", () => ({
  useProjects: () => [{ id: projectId, environmentId, title: "Project", archivedAt: null }],
}));
vi.mock("../../state/server", () => ({
  environmentServerConfigsAtom: "configs",
  serverEnvironment: { updateSettings: { permissionAtom: () => "permission" } },
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => mocks.update }));
import { CreateYokaiSheet } from "./CreateYokaiSheet";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  mocks.allowed = true;
  vi.clearAllMocks();
});
async function setup() {
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root!.render(<CreateYokaiSheet />));
  const input = container.querySelector('input[aria-label="Name"]') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Kappa");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return container;
}
it("uses the only project and opens the new Yokai's settings", async () => {
  mocks.update.mockResolvedValue({ _tag: "Success", value: { yokais: [{ id: "new-yokai" }] } });
  const container = await setup();
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Create Yokai")!
      .click(),
  );
  expect(mocks.update).toHaveBeenCalledWith({
    environmentId,
    input: {
      patch: {
        upsertYokai: {
          id: "new-yokai",
          name: "Kappa",
          role: "",
          description: "",
          instructions: "",
          projectId,
          threadId: null,
          modelSelection: null,
        },
      },
    },
  });
  expect(mocks.dispatch).toHaveBeenCalledWith({
    name: "YokaiSettings",
    params: { environmentId, yokaiId: "new-yokai" },
  });
});
it("does not allow a connection without settings permission to create", async () => {
  mocks.allowed = false;
  const container = await setup();
  expect(
    [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Create Yokai",
    )!.disabled,
  ).toBe(true);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("submits only once when create is pressed repeatedly", async () => {
  let finish!: (value: unknown) => void;
  mocks.update.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const container = await setup();
  const create = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Create Yokai",
  )!;
  await act(async () => {
    create.click();
    create.click();
  });
  expect(mocks.update).toHaveBeenCalledTimes(1);
  await act(async () => finish({ _tag: "Success", value: { yokais: [{ id: "new-yokai" }] } }));
  expect(mocks.dispatch).toHaveBeenCalledTimes(1);
});
