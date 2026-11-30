import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { assert, it } from "@effect/vitest";
import { vi } from "vite-plus/test";

vi.mock("electron", () => ({}));

import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as DesktopIpc from "./DesktopIpc.ts";

it.effect("answers only the main window's top frame", () =>
  Effect.gen(function* () {
    const mainFrame = {};
    const invoke = new Map<string, DesktopIpc.DesktopIpcHandleListener>();
    const sync = new Map<string, DesktopIpc.DesktopIpcSyncListener>();
    const ipc = yield* DesktopIpc.DesktopIpc.pipe(
      Effect.provide(
        DesktopIpc.layer({
          removeHandler: (channel) => void invoke.delete(channel),
          handle: (channel, listener) => void invoke.set(channel, listener),
          removeAllListeners: (channel) => void sync.delete(channel),
          on: (channel, listener) => void sync.set(channel, listener),
        }).pipe(
          Layer.provide(
            Layer.mock(ElectronWindow.ElectronWindow, {
              main: Effect.succeedSome({
                webContents: { id: 1, mainFrame },
              } as unknown as Electron.BrowserWindow),
            }),
          ),
        ),
      ),
    );
    yield* ipc.handle(
      DesktopIpc.makeIpcMethod({
        channel: "token",
        payload: Schema.Void,
        result: Schema.String,
        handler: () => Effect.succeed("secret"),
      }),
    );
    yield* ipc.handleSync({ channel: "token-sync", handler: () => Effect.succeed("secret") });

    const senders = {
      app: { sender: { id: 1 }, senderFrame: mainFrame },
      appSubframe: { sender: { id: 1 }, senderFrame: {} },
      previewGuest: { sender: { id: 2 }, senderFrame: {} },
    };
    const results: Record<string, unknown> = {};
    for (const [name, sender] of Object.entries(senders)) {
      const event = { ...sender, returnValue: "unset" as unknown };
      sync.get("token-sync")!(event);
      results[name] = [
        yield* Effect.promise(() =>
          Promise.resolve(invoke.get("token")!(sender, undefined)).catch(() => "rejected"),
        ),
        event.returnValue,
      ];
    }
    assert.deepEqual(results, {
      app: ["secret", "secret"],
      appSubframe: ["rejected", undefined],
      previewGuest: ["rejected", undefined],
    });
  }),
);

it.effect("trusts a registered app window only until it is unregistered or destroyed", () =>
  Effect.gen(function* () {
    const listeners = new Map<string, DesktopIpc.DesktopIpcHandleListener>();
    const ipc = DesktopIpc.make(
      {
        removeHandler: (channel) => void listeners.delete(channel),
        handle: (channel, listener) => void listeners.set(channel, listener),
        removeAllListeners: () => {},
        on: () => {},
      },
      () => Effect.succeed(false),
    );
    const frame = {};
    let destroyed = false;
    const window = {
      isDestroyed: () => destroyed,
      webContents: { id: 2, mainFrame: frame },
    } as unknown as Electron.BrowserWindow;
    yield* ipc.handle({ channel: "test", handler: () => Effect.succeed("ok") });
    const invoke = (senderFrame: unknown) =>
      Effect.promise(() =>
        Promise.resolve(
          listeners.get("test")!({ sender: { id: 2 }, senderFrame }, undefined),
        ).catch(() => "rejected"),
      );
    assert.equal(yield* invoke(frame), "rejected");
    const unregister = yield* ipc.registerAppWindow(window);
    assert.equal(yield* invoke(frame), "ok");
    assert.equal(yield* invoke({}), "rejected");
    destroyed = true;
    assert.equal(yield* invoke(frame), "rejected");
    destroyed = false;
    unregister();
    assert.equal(yield* invoke(frame), "rejected");
  }),
);
