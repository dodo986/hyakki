import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { vi } from "vite-plus/test";

vi.mock("electron", () => ({}));

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import { openWorkflowWindow } from "./workflowWindow.ts";

it.effect("opens a scoped canvas and revokes its IPC access on close", () =>
  Effect.gen(function* () {
    const listeners = new Map<string, (...args: never[]) => void>();
    const unregister = vi.fn();
    const loadURL = vi.fn(async (_url: string) => {});
    const window = {
      once: (name: string, callback: (...args: never[]) => void) => listeners.set(name, callback),
      isDestroyed: () => false,
      show: vi.fn(),
      close: vi.fn(),
      loadURL,
      webContents: {
        setWindowOpenHandler: vi.fn(),
        on: (name: string, callback: (...args: never[]) => void) => listeners.set(name, callback),
      },
    } as unknown as Electron.BrowserWindow;
    const result = yield* openWorkflowWindow
      .handler({ environmentId: "environment 1", file: "review.ts" })
      .pipe(
        Effect.provide(
          Layer.mergeAll(
            Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
              isDevelopment: true,
              preloadPath: "/app/preload.js",
            } as DesktopEnvironment.DesktopEnvironment["Service"]),
            Layer.mock(ElectronWindow.ElectronWindow, { create: () => Effect.succeed(window) }),
            Layer.mock(DesktopIpc.DesktopIpc, {
              registerAppWindow: () => Effect.succeed(unregister),
            }),
          ),
        ),
      );
    assert.isTrue(result);
    const url = new URL(loadURL.mock.calls[0]![0]);
    assert.equal(url.protocol, "hyakki-dev:");
    assert.equal(url.searchParams.get("env"), "environment 1");
    assert.equal(url.searchParams.get("canvasWindow"), "true");
    assert.equal(url.searchParams.get("file"), "review.ts");
    const navigate = listeners.get("will-navigate") as unknown as (
      event: { preventDefault: () => void },
      target: string,
    ) => void;
    const preventDefault = vi.fn();
    navigate({ preventDefault }, "hyakki-dev://app/workflows");
    assert.equal(preventDefault.mock.calls.length, 0);
    navigate({ preventDefault }, "other-scheme://app/workflows");
    navigate({ preventDefault }, "hyakki-dev://other/workflows");
    assert.equal(preventDefault.mock.calls.length, 2);
    listeners.get("closed")?.();
    assert.equal(unregister.mock.calls.length, 1);
  }),
);
