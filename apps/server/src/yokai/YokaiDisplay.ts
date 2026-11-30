// @effect-diagnostics nodeBuiltinImport:off globalTimers:off -- This service owns the display processes and their startup deadlines.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";

export class YokaiDisplayError extends Schema.TaggedError<YokaiDisplayError>()(
  "YokaiDisplayError",
  {
    cause: Schema.Defect(),
  },
) {
  override get message() {
    return "Could not start the Yokai's computer display.";
  }
}

type Display = { readonly display: string; readonly authorityPath: string };
type DisplayProcess = {
  readonly display: Display;
  readonly child: NodeChildProcess.ChildProcess;
  readonly directory: string;
};
type Command = { readonly executable: string; readonly args: ReadonlyArray<string> };

export class YokaiDisplay extends Context.Service<
  YokaiDisplay,
  {
    readonly open: (yokaiId: string) => Effect.Effect<Display, YokaiDisplayError>;
    readonly close: (yokaiId: string) => Effect.Effect<void, YokaiDisplayError>;
  }
>()("hyakki/yokai/YokaiDisplay") {}

// Xauthority records are length-prefixed and big endian. FamilyWild lets Xvfb select its own display number.
function authorization(cookie: Buffer): Buffer {
  const name = Buffer.from("MIT-MAGIC-COOKIE-1");
  const size = (n: number) => {
    const value = Buffer.alloc(2);
    value.writeUInt16BE(n);
    return value;
  };
  return Buffer.concat([
    size(65535),
    size(0),
    size(0),
    size(name.length),
    name,
    size(cookie.length),
    cookie,
  ]);
}

const waitForExit = (child: NodeChildProcess.ChildProcess) =>
  new Promise<void>((resolve) => {
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null)
      return resolve();
    const timer = setTimeout(() => child.kill("SIGKILL"), 2_000);
    timer.unref();
    child.once("close", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });

export const make = Effect.fn("YokaiDisplay.make")(function* (options: {
  readonly root: string;
  readonly command?: (authorityPath: string) => Command;
}) {
  const lock = yield* Semaphore.make(1);
  const processes = new Map<string, DisplayProcess>();
  const stop = async (entry: DisplayProcess) => {
    await waitForExit(entry.child);
    await NodeFSP.rm(entry.directory, { recursive: true, force: true });
  };
  yield* Effect.addFinalizer(() =>
    Effect.promise(async () => {
      const entries = [...processes.values()];
      processes.clear();
      await Promise.all(entries.map((entry) => stop(entry).catch(() => {})));
    }),
  );
  const open = Effect.fn("YokaiDisplay.open")(function* (yokaiId: string) {
    return yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const existing = processes.get(yokaiId);
        if (existing && existing.child.exitCode === null && existing.child.signalCode === null)
          return existing.display;
        if (existing) {
          processes.delete(yokaiId);
          yield* Effect.promise(() => stop(existing));
        }
        return yield* Effect.tryPromise({
          try: async (signal) => {
            await NodeFSP.mkdir(options.root, { recursive: true, mode: 0o700 });
            const directory = await NodeFSP.mkdtemp(NodePath.join(options.root, "display-"));
            const authorityPath = NodePath.join(directory, "authority");
            let child: NodeChildProcess.ChildProcess | undefined;
            try {
              await NodeFSP.writeFile(authorityPath, authorization(NodeCrypto.randomBytes(16)), {
                mode: 0o600,
                flag: "wx",
              });
              const command = options.command?.(authorityPath) ?? {
                executable: "Xvfb",
                args: [
                  "-displayfd",
                  "1",
                  "-screen",
                  "0",
                  "1280x800x24",
                  "-nolisten",
                  "tcp",
                  "-noreset",
                  "-auth",
                  authorityPath,
                ],
              };
              child = NodeChildProcess.spawn(command.executable, [...command.args], {
                stdio: ["pipe", "pipe", "pipe"],
                windowsHide: true,
              });
              child.stderr?.resume();
              const started = child;
              const number = await new Promise<string>((resolve, reject) => {
                let output = "";
                const timer = setTimeout(
                  () => finish(new Error("Display startup timed out.")),
                  10_000,
                );
                const cleanup = () => {
                  clearTimeout(timer);
                  started.stdout?.off("data", onData);
                  started.off("error", onError);
                  started.off("exit", onExit);
                  signal.removeEventListener("abort", onAbort);
                };
                const finish = (error?: Error, value?: string) => {
                  cleanup();
                  if (error) reject(error);
                  else resolve(value!);
                };
                const onError = (error: Error) => finish(error);
                const onExit = () => finish(new Error("Display exited during startup."));
                const onAbort = () => finish(new Error("Display startup was interrupted."));
                const onData = (chunk: Buffer) => {
                  output += chunk.toString("utf8");
                  if (output.length > 32) return finish(new Error("Invalid display number."));
                  if (!output.includes("\n")) return;
                  const value = output.slice(0, output.indexOf("\n")).trim();
                  if (!/^\d{1,9}$/.test(value)) return finish(new Error("Invalid display number."));
                  finish(undefined, value);
                };
                started.stdout?.on("data", onData);
                started.once("error", onError);
                started.once("exit", onExit);
                signal.addEventListener("abort", onAbort, { once: true });
                if (signal.aborted) onAbort();
              });
              if (signal.aborted) throw new Error("Display startup was interrupted.");
              const entry = {
                display: { display: `:${number}`, authorityPath },
                child: started,
                directory,
              };
              processes.set(yokaiId, entry);
              started.once("close", () => {
                if (processes.get(yokaiId) === entry) processes.delete(yokaiId);
                void NodeFSP.rm(directory, { recursive: true, force: true }).catch(() => {});
              });
              return entry.display;
            } catch (error) {
              if (child) await waitForExit(child);
              await NodeFSP.rm(directory, { recursive: true, force: true });
              throw error;
            }
          },
          catch: (cause) => new YokaiDisplayError({ cause }),
        });
      }),
    );
  });
  const close = Effect.fn("YokaiDisplay.close")(function* (yokaiId: string) {
    yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const entry = processes.get(yokaiId);
        if (!entry) return;
        processes.delete(yokaiId);
        yield* Effect.tryPromise({
          try: () => stop(entry),
          catch: (cause) => new YokaiDisplayError({ cause }),
        });
      }),
    );
  });
  return YokaiDisplay.of({ open, close });
});

export const layer = Layer.effect(
  YokaiDisplay,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    return yield* make({ root: NodePath.join(config.stateDir, "yokai-computers") });
  }),
);
