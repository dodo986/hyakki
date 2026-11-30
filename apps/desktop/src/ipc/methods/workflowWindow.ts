import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as ElectronProtocol from "../../electron/ElectronProtocol.ts";
import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import * as IpcChannels from "../channels.ts";

export const openWorkflowWindow = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.OPEN_WORKFLOW_WINDOW_CHANNEL,
  payload: Schema.Struct({ environmentId: Schema.String, file: Schema.optionalKey(Schema.String) }),
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.openWorkflowWindow")(function* ({ environmentId, file }) {
    if (!environmentId || environmentId.length > 200 || (file && file.length > 200)) return false;
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    const windows = yield* ElectronWindow.ElectronWindow;
    const ipc = yield* DesktopIpc.DesktopIpc;
    const url = new URL("/workflows", ElectronProtocol.getDesktopUrl(environment.isDevelopment));
    url.searchParams.set("env", environmentId);
    url.searchParams.set("builder", "true");
    url.searchParams.set("canvasWindow", "true");
    if (file) url.searchParams.set("file", file);
    const window = yield* windows.create(
      {
        width: 1280,
        height: 820,
        minWidth: 700,
        minHeight: 500,
        show: false,
        autoHideMenuBar: true,
        title: "Workflow",
        webPreferences: {
          preload: environment.preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
      { auxiliary: true },
    );
    const unregister = yield* ipc.registerAppWindow(window);
    window.once("closed", unregister);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, target) => {
      try {
        const destination = new URL(target);
        if (destination.protocol === url.protocol && destination.host === url.host) return;
      } catch {
        // Invalid destinations cannot be opened by an app-owned renderer.
      }
      event.preventDefault();
    });
    window.once("ready-to-show", () => {
      if (!window.isDestroyed()) window.show();
    });
    return yield* Effect.promise(() =>
      window.loadURL(url.href).then(
        () => true,
        () => {
          if (!window.isDestroyed()) window.close();
          return false;
        },
      ),
    );
  }),
});
