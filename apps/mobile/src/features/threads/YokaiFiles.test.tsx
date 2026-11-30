import { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), request: vi.fn() }));
vi.mock("gt-react-native", () => ({ useGT: () => (text: string) => text }));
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
  Button: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button onClick={onPress}>{label}</button>
  ),
}));
vi.mock("../../components/ui/FilePreviewModal", () => ({
  FilePreviewModal: (props: unknown) => {
    mocks.preview(props);
    return null;
  },
}));
vi.mock("../../state/server", () => ({
  serverEnvironment: {
    yokaiFiles: (input: unknown) => {
      mocks.request(input);
      return "files";
    },
  },
}));
vi.mock("../../state/query", () => ({
  useEnvironmentQuery: () => ({
    data: {
      messages: [
        {
          itemId: "message",
          attachments: [
            { type: "image", id: "image", name: "chart.png", mimeType: "IMAGE/PNG", sizeBytes: 10 },
          ],
        },
      ],
      nextCursor: null,
    },
    error: null,
    isPending: false,
    isSuccess: true,
    refresh: vi.fn(),
  }),
}));
import { YokaiFiles } from "./YokaiFiles";

let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.clearAllMocks();
});
it("loads files for the selected conversation and opens an image preview", async () => {
  const container = document.createElement("div");
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <YokaiFiles
        target={{
          environmentId: EnvironmentId.make("env"),
          yokaiId: "kappa",
          threadId: ThreadId.make("thread"),
        }}
      />,
    ),
  );
  expect(mocks.request).not.toHaveBeenCalled();
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Files")!
      .click(),
  );
  expect(mocks.request).toHaveBeenCalledWith({
    environmentId: "env",
    input: { yokaiId: "kappa", threadId: "thread" },
  });
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "chart.png")!
      .click(),
  );
  expect(mocks.preview.mock.lastCall?.[0]).toMatchObject({
    source: {
      kind: "image",
      environmentId: "env",
      resource: { _tag: "attachment", attachmentId: "image" },
    },
  });
});
