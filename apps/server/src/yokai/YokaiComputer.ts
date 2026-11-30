// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- This service owns driver processes, sockets, and startup deadlines.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as HostProcess from "@hyakki/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as YokaiDisplay from "./YokaiDisplay.ts";
import * as ServerConfig from "../config.ts";
import { callDriver, type ComputerAction } from "./YokaiComputerProtocol.ts";

const decodeJson = Schema.decodeUnknownEffect(Schema.Json);

export class YokaiComputerError extends Schema.TaggedError<YokaiComputerError>()(
  "YokaiComputerError",
  {
    cause: Schema.Defect(),
    reason: Schema.optionalKey(
      Schema.Literals(["unsupported", "missing-display", "missing-driver", "missing-browser"]),
    ),
  },
) {
  override get message() {
    return "Could not start the Yokai's computer.";
  }
}

const missingExecutable = (cause: unknown) =>
  typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";

type Computer = { readonly socketPath: string; readonly executable: string };
type Driver = {
  readonly computer: Computer;
  readonly child: NodeChildProcess.ChildProcess;
  readonly directory: string;
  readonly display: { readonly display: string; readonly authorityPath: string };
  browser?: NodeChildProcess.ChildProcess;
};
type Command = { readonly executable: string; readonly args: ReadonlyArray<string> };

export class YokaiComputer extends Context.Service<
  YokaiComputer,
  {
    readonly open: (yokaiId: string) => Effect.Effect<Computer, YokaiComputerError>;
    readonly close: (yokaiId: string) => Effect.Effect<void, YokaiComputerError>;
    readonly openBrowser: (yokaiId: string) => Effect.Effect<void, YokaiComputerError>;
    readonly perform: (
      yokaiId: string,
      action: ComputerAction,
    ) => Effect.Effect<Schema.Json, YokaiComputerError>;
  }
>()("hyakki/yokai/YokaiComputer") {}

const stopChild = (child: NodeChildProcess.ChildProcess) =>
  new Promise<void>((resolve) => {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null)
      return resolve();
    const timer = setTimeout(() => child.kill("SIGKILL"), 2_000);
    timer.unref();
    child.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    child.stdin?.end();
    child.kill("SIGTERM");
  });

function waitForSocket(
  child: NodeChildProcess.ChildProcess,
  path: string,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let retry: ReturnType<typeof setTimeout> | undefined;
    let socket: NodeNet.Socket | undefined;
    let finished = false;
    const deadline = setTimeout(
      () => finish(new Error("Computer driver startup timed out.")),
      10_000,
    );
    const cleanup = () => {
      clearTimeout(deadline);
      if (retry) clearTimeout(retry);
      socket?.destroy();
      child.off("error", onError);
      child.off("exit", onExit);
      signal.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onError = (error: Error) => finish(error);
    const onExit = () => finish(new Error("Computer driver exited during startup."));
    const onAbort = () => finish(new Error("Computer startup was interrupted."));
    const connect = () => {
      if (finished) return;
      socket = NodeNet.createConnection(path);
      socket.once("connect", () => finish());
      socket.once("error", () => {
        if (finished) return;
        socket?.destroy();
        retry = setTimeout(connect, 50);
      });
    };
    child.once("error", onError);
    child.once("exit", onExit);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    else connect();
  });
}

export const make = Effect.fn("YokaiComputer.make")(function* (options: {
  readonly displays: YokaiDisplay.YokaiDisplay["Service"];
  readonly socketRoot?: string;
  readonly profileRoot?: string;
  readonly driverCommand?: (socket: string) => Command;
  readonly browserCommand?: (profileDirectory: string) => Command;
}) {
  const platform = yield* HostProcess.Platform;
  const lock = yield* Semaphore.make(1);
  const drivers = new Map<string, Driver>();
  const stop = async (entry: Driver) => {
    if (entry.browser) await stopChild(entry.browser);
    await stopChild(entry.child);
    await NodeFSP.rm(entry.directory, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  };
  yield* Effect.addFinalizer(() =>
    Effect.promise(async () => {
      const entries = [...drivers.values()];
      drivers.clear();
      await Promise.all(entries.map((entry) => stop(entry).catch(() => {})));
    }),
  );
  const open = Effect.fn("YokaiComputer.open")(function* (yokaiId: string) {
    return yield* lock.withPermits(1)(
      Effect.gen(function* () {
        if (platform !== "linux" && !options.driverCommand) {
          return yield* new YokaiComputerError({
            reason: "unsupported",
            cause: new Error("Unsupported platform"),
          });
        }
        const existing = drivers.get(yokaiId);
        if (existing && existing.child.exitCode === null && existing.child.signalCode === null)
          return existing.computer;
        if (existing) {
          drivers.delete(yokaiId);
          yield* Effect.promise(() => stop(existing));
        }
        const display = yield* options.displays.open(yokaiId).pipe(
          Effect.mapError(
            (cause) =>
              new YokaiComputerError({
                cause,
                ...(missingExecutable(cause.cause) ? { reason: "missing-display" as const } : {}),
              }),
          ),
        );
        const opened = yield* Effect.result(
          Effect.tryPromise({
            try: async (signal) => {
              const directory = await NodeFSP.mkdtemp(
                NodePath.join(options.socketRoot ?? NodeOS.tmpdir(), "hyakki-cua-"),
              );
              const socketPath = NodePath.join(directory, "driver.sock");
              let child: NodeChildProcess.ChildProcess | undefined;
              try {
                const command = options.driverCommand?.(socketPath) ?? {
                  executable: "cua-driver",
                  args: ["serve", "--socket", socketPath, "--no-overlay"],
                };
                const env: NodeJS.ProcessEnv = {
                  ...process.env,
                  DISPLAY: display.display,
                  XAUTHORITY: display.authorityPath,
                  XDG_CONFIG_HOME: directory,
                  XDG_CACHE_HOME: directory,
                  XDG_DATA_HOME: directory,
                  XDG_STATE_HOME: directory,
                  XDG_SESSION_TYPE: "x11",
                  DBUS_SESSION_BUS_ADDRESS: `unix:path=${NodePath.join(directory, "no-session-bus")}`,
                  CUA_DRIVER_EMBEDDED: "1",
                  CUA_DRIVER_PARENT_LIVENESS_STDIN: "1",
                  CUA_DRIVER_RS_TELEMETRY_ENABLED: "0",
                  CUA_DRIVER_RS_UPDATE_CHECK: "0",
                  CUA_DRIVER_RS_ENABLE_WAYLAND: "0",
                };
                delete env.WAYLAND_DISPLAY;
                delete env.WAYLAND_SOCKET;
                delete env.AT_SPI_BUS_ADDRESS;
                child = NodeChildProcess.spawn(command.executable, [...command.args], {
                  env,
                  stdio: ["pipe", "pipe", "pipe"],
                  windowsHide: true,
                });
                child.stdout?.resume();
                child.stderr?.resume();
                await waitForSocket(child, socketPath, signal);
                if (signal.aborted) throw new Error("Computer startup was interrupted.");
                const started = child;
                const entry: Driver = {
                  computer: { socketPath, executable: command.executable },
                  child: started,
                  directory,
                  display,
                };
                drivers.set(yokaiId, entry);
                started.on("error", () => {});
                started.once("close", () => {
                  if (drivers.get(yokaiId) !== entry) return;
                  drivers.delete(yokaiId);
                  void (async () => {
                    if (entry.browser) await stopChild(entry.browser);
                    await NodeFSP.rm(directory, {
                      recursive: true,
                      force: true,
                      maxRetries: 10,
                      retryDelay: 100,
                    });
                  })().catch(() => {});
                });
                return entry.computer;
              } catch (error) {
                if (child) await stopChild(child);
                await NodeFSP.rm(directory, { recursive: true, force: true });
                throw error;
              }
            },
            catch: (cause) =>
              new YokaiComputerError({
                cause,
                ...(missingExecutable(cause) ? { reason: "missing-driver" as const } : {}),
              }),
          }),
        );
        if (opened._tag === "Failure") {
          yield* options.displays.close(yokaiId).pipe(Effect.ignore);
          return yield* opened.failure;
        }
        return opened.success;
      }),
    );
  });
  const close = Effect.fn("YokaiComputer.close")(function* (yokaiId: string) {
    yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const entry = drivers.get(yokaiId);
        if (entry) {
          drivers.delete(yokaiId);
          yield* Effect.tryPromise({
            try: () => stop(entry),
            catch: (cause) => new YokaiComputerError({ cause }),
          });
        }
        yield* options.displays
          .close(yokaiId)
          .pipe(Effect.mapError((cause) => new YokaiComputerError({ cause })));
      }),
    );
  });
  const perform = Effect.fn("YokaiComputer.perform")(function* (
    yokaiId: string,
    action: ComputerAction,
  ) {
    const computer = yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const entry = drivers.get(yokaiId);
        if (!entry || entry.child.exitCode !== null || entry.child.signalCode !== null)
          return yield* new YokaiComputerError({ cause: new Error("Computer is not open.") });
        return entry.computer;
      }),
    );
    const result = yield* Effect.tryPromise({
      try: (signal) => callDriver(computer.socketPath, action, signal),
      catch: (cause) => new YokaiComputerError({ cause }),
    });
    return yield* decodeJson(result).pipe(
      Effect.mapError((cause) => new YokaiComputerError({ cause })),
    );
  });
  const openBrowser = Effect.fn("YokaiComputer.openBrowser")(function* (yokaiId: string) {
    yield* open(yokaiId);
    yield* lock.withPermits(1)(
      Effect.tryPromise({
        try: async () => {
          const entry = drivers.get(yokaiId);
          if (!entry) throw new Error("Computer closed before browser startup.");
          if (entry.browser && entry.browser.exitCode === null && entry.browser.signalCode === null)
            return;
          const profile = options.profileRoot
            ? NodePath.join(
                options.profileRoot,
                NodeCrypto.createHash("sha256").update(yokaiId).digest("hex"),
              )
            : NodePath.join(entry.directory, "browser");
          await NodeFSP.mkdir(profile, { recursive: true, mode: 0o700 });
          const command = options.browserCommand?.(profile) ?? {
            executable: "chromium",
            args: [
              `--user-data-dir=${profile}`,
              "--no-first-run",
              "--no-default-browser-check",
              "--window-position=0,0",
              "--window-size=1280,800",
              "about:blank",
            ],
          };
          const env: NodeJS.ProcessEnv = {
            ...process.env,
            DISPLAY: entry.display.display,
            XAUTHORITY: entry.display.authorityPath,
            XDG_CONFIG_HOME: entry.directory,
            XDG_CACHE_HOME: entry.directory,
            XDG_DATA_HOME: entry.directory,
            XDG_STATE_HOME: entry.directory,
            XDG_SESSION_TYPE: "x11",
            DBUS_SESSION_BUS_ADDRESS: `unix:path=${NodePath.join(entry.directory, "no-session-bus")}`,
          };
          delete env.WAYLAND_DISPLAY;
          delete env.WAYLAND_SOCKET;
          delete env.AT_SPI_BUS_ADDRESS;
          const browser = NodeChildProcess.spawn(command.executable, [...command.args], {
            env,
            stdio: "ignore",
            windowsHide: true,
          });
          await new Promise<void>((resolve, reject) => {
            browser.once("error", reject);
            browser.once("spawn", resolve);
          });
          browser.on("error", () => {});
          entry.browser = browser;
          browser.once("close", () => {
            if (entry.browser === browser) delete entry.browser;
          });
        },
        catch: (cause) =>
          new YokaiComputerError({
            cause,
            ...(missingExecutable(cause) ? { reason: "missing-browser" as const } : {}),
          }),
      }),
    );
  });
  return YokaiComputer.of({ open, close, perform, openBrowser });
});

export const layer = Layer.effect(
  YokaiComputer,
  Effect.gen(function* () {
    const displays = yield* YokaiDisplay.YokaiDisplay;
    const config = yield* ServerConfig.ServerConfig;
    return yield* make({
      displays,
      profileRoot: NodePath.join(config.stateDir, "yokai-computers", "browser-profiles"),
    });
  }),
);
