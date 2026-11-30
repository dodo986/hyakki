// @effect-diagnostics nodeBuiltinImport:off -- This test checks the display's private authorization file.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { expect } from "vite-plus/test";

import * as YokaiDisplay from "./YokaiDisplay.ts";

it.effect(
  "reuses a Yokai display, isolates other Yokais, and cleans up only its own processes",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const root = yield* Effect.acquireRelease(
          Effect.promise(() =>
            NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-display-test-")),
          ),
          (path) => Effect.promise(() => NodeFSP.rm(path, { recursive: true, force: true })),
        );
        const displays = yield* YokaiDisplay.make({
          root,
          command: () => ({
            executable: process.execPath,
            args: [
              "-e",
              'process.stdout.write(String(process.pid) + "\\n"); process.stdin.resume()',
            ],
          }),
        });
        const first = yield* displays.open("kappa");
        const again = yield* displays.open("kappa");
        const other = yield* displays.open("tengu");
        expect(again).toEqual(first);
        expect(other.display).not.toBe(first.display);
        expect(other.authorityPath).not.toBe(first.authorityPath);
        const stat = yield* Effect.promise(() => NodeFSP.stat(first.authorityPath));
        expect(stat.mode & 0o777).toBe(0o600);
        const bytes = yield* Effect.promise(() => NodeFSP.readFile(first.authorityPath));
        expect(bytes.includes(Buffer.from("MIT-MAGIC-COOKIE-1"))).toBe(true);
        yield* displays.close("kappa");
        expect(
          yield* Effect.promise(() =>
            NodeFSP.access(first.authorityPath).then(
              () => true,
              () => false,
            ),
          ),
        ).toBe(false);
        expect(
          yield* Effect.promise(() =>
            NodeFSP.access(other.authorityPath).then(
              () => true,
              () => false,
            ),
          ),
        ).toBe(true);
        yield* displays.close("tengu");
        const broken = yield* YokaiDisplay.make({
          root,
          command: () => ({ executable: NodePath.join(root, "missing-xvfb"), args: [] }),
        });
        const failure = yield* broken.open("missing").pipe(Effect.flip);
        expect(failure._tag).toBe("YokaiDisplayError");
        expect(yield* Effect.promise(() => NodeFSP.readdir(root))).toEqual([]);
      }),
    ),
);
