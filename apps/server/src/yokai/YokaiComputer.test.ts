// @effect-diagnostics nodeBuiltinImport:off -- The fixture models a private driver socket.
import * as NodeFSP from "node:fs/promises";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { expect } from "vite-plus/test";

import * as YokaiComputer from "./YokaiComputer.ts";
import * as YokaiDisplay from "./YokaiDisplay.ts";

it.effect("reports missing display, driver and browser executables distinctly", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const root = yield* Effect.acquireRelease(
        Effect.promise(() =>
          NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-computer-missing-")),
        ),
        (path) => Effect.promise(() => NodeFSP.rm(path, { recursive: true, force: true })),
      );
      const missing = NodePath.join(root, "does-not-exist");
      const absentDisplay = yield* YokaiDisplay.make({
        root,
        command: () => ({ executable: missing, args: [] }),
      });
      const noDisplay = yield* YokaiComputer.make({
        displays: absentDisplay,
        driverCommand: () => ({ executable: missing, args: [] }),
      });
      expect((yield* noDisplay.open("display").pipe(Effect.flip)).reason).toBe("missing-display");

      const displays = yield* YokaiDisplay.make({
        root,
        command: () => ({
          executable: process.execPath,
          args: ["-e", 'process.stdout.write(String(process.pid) + "\\n"); process.stdin.resume()'],
        }),
      });
      const noDriver = yield* YokaiComputer.make({
        displays,
        socketRoot: root,
        driverCommand: () => ({ executable: missing, args: [] }),
      });
      expect((yield* noDriver.open("driver").pipe(Effect.flip)).reason).toBe("missing-driver");
      const noBrowser = yield* YokaiComputer.make({
        displays,
        socketRoot: root,
        driverCommand: (socket) => ({
          executable: process.execPath,
          args: [
            "-e",
            'require("node:net").createServer(s => s.end("{}")).listen(process.argv[1]); process.stdin.resume()',
            socket,
          ],
        }),
        browserCommand: () => ({ executable: missing, args: [] }),
      });
      expect((yield* noBrowser.openBrowser("browser").pipe(Effect.flip)).reason).toBe(
        "missing-browser",
      );
      yield* noBrowser.close("browser");
    }),
  ),
);

it.effect("starts a private driver on each Yokai display and closes its resources", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const root = yield* Effect.acquireRelease(
        Effect.promise(() =>
          NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-computer-test-")),
        ),
        (path) => Effect.promise(() => NodeFSP.rm(path, { recursive: true, force: true })),
      );
      const displays = yield* YokaiDisplay.make({
        root,
        command: () => ({
          executable: process.execPath,
          args: ["-e", 'process.stdout.write(String(process.pid) + "\\n"); process.stdin.resume()'],
        }),
      });
      let browserStarts = 0;
      const browserProfiles: string[] = [];
      const computers = yield* YokaiComputer.make({
        displays,
        socketRoot: root,
        profileRoot: NodePath.join(root, "profiles"),
        driverCommand: (socket) => ({
          executable: process.execPath,
          args: [
            "-e",
            'require("node:net").createServer(s => { s.on("error", () => {}); s.end(JSON.stringify({display:process.env.DISPLAY,authority:process.env.XAUTHORITY,wayland:process.env.WAYLAND_DISPLAY})); }).listen(process.argv[1]); process.stdin.resume()',
            socket,
          ],
        }),
        browserCommand: (profile) => {
          browserStarts++;
          browserProfiles.push(profile);
          return { executable: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"] };
        },
      });
      const first = yield* computers.open("kappa");
      const again = yield* computers.open("kappa");
      const other = yield* computers.open("tengu");
      expect(again).toEqual(first);
      expect(first.socketPath).not.toBe(other.socketPath);
      yield* computers.openBrowser("kappa");
      yield* computers.openBrowser("kappa");
      yield* computers.openBrowser("tengu");
      expect(browserStarts).toBe(2);
      const read = (socketPath: string) =>
        new Promise<string>((resolve, reject) => {
          let output = "";
          const socket = NodeNet.createConnection(socketPath);
          socket.on("data", (chunk) => {
            output += chunk.toString();
          });
          socket.once("end", () => resolve(output));
          socket.once("error", reject);
        });
      const firstEnv = JSON.parse(yield* Effect.promise(() => read(first.socketPath)));
      const otherEnv = JSON.parse(yield* Effect.promise(() => read(other.socketPath)));
      expect(firstEnv.display).not.toBe(otherEnv.display);
      expect(firstEnv.authority).not.toBe(otherEnv.authority);
      expect(firstEnv.wayland).toBeUndefined();
      yield* computers.close("kappa");
      expect(
        yield* Effect.promise(() =>
          NodeFSP.access(first.socketPath).then(
            () => true,
            () => false,
          ),
        ),
      ).toBe(false);
      expect(
        yield* Effect.promise(() =>
          NodeFSP.access(other.socketPath).then(
            () => true,
            () => false,
          ),
        ),
      ).toBe(true);
      yield* computers.close("tengu");
      const closed = yield* computers.perform("tengu", { kind: "screen" }).pipe(Effect.flip);
      expect(closed._tag).toBe("YokaiComputerError");
      expect(browserProfiles[0]).not.toBe(browserProfiles[1]);
      const marker = NodePath.join(browserProfiles[0]!, "marker");
      yield* Effect.promise(() => NodeFSP.writeFile(marker, "kept"));
      yield* computers.openBrowser("kappa");
      expect(browserProfiles[2]).toBe(browserProfiles[0]);
      expect(yield* Effect.promise(() => NodeFSP.readFile(marker, "utf8"))).toBe("kept");
      yield* computers.close("kappa");
      yield* Effect.promise(() => NodeFSP.rm(NodePath.join(root, "profiles"), { recursive: true }));
      const broken = yield* YokaiComputer.make({
        displays,
        socketRoot: root,
        driverCommand: () => ({ executable: NodePath.join(root, "missing-driver"), args: [] }),
      });
      const failure = yield* broken.open("missing").pipe(Effect.flip);
      expect(failure._tag).toBe("YokaiComputerError");
      expect(yield* Effect.promise(() => NodeFSP.readdir(root))).toEqual([]);
    }),
  ),
);
