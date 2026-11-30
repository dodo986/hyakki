// @effect-diagnostics nodeBuiltinImport:off -- the process test owns its temporary directory.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { it } from "@effect/vitest";
import { expect } from "vite-plus/test";
import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Tables from "./YokaiTablesService.ts";

it.effect("authorizes a Yokai's conversation and persists tables independently", () =>
  Effect.acquireUseRelease(
    Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "hyakki-yokai-service-"))),
    (directory) => {
      const projectId = ProjectId.make("project");
      const threadId = ThreadId.make("kappa-thread");
      const layer = Tables.layer.pipe(
        Layer.provide(
          Layer.mergeAll(
            NodeServices.layer,
            Layer.mock(ServerConfig.ServerConfig)({ stateDir: directory } as never),
            ServerSettings.layerTest({
              yokais: [
                {
                  id: "kappa",
                  name: "Kappa",
                  role: "",
                  description: "",
                  instructions: "",
                  projectId,
                  threadId,
                  modelSelection: null,
                },
                {
                  id: "tengu",
                  name: "Tengu",
                  role: "",
                  description: "",
                  instructions: "",
                  projectId,
                  threadId: ThreadId.make("tengu-thread"),
                  modelSelection: null,
                },
              ],
            }),
          ),
        ),
      );
      return Effect.gen(function* () {
        const tables = yield* Tables.YokaiTablesService;
        const input = {
          yokaiId: "kappa",
          mode: "write" as const,
          sql: "CREATE TABLE tasks (id INTEGER)",
          parameters: [],
        };
        const denied = yield* Effect.flip(tables.run(input, ThreadId.make("other-thread")));
        expect(denied.reason).toBe("not-found");
        yield* tables.run(input, threadId);
        yield* tables.run({ ...input, sql: "INSERT INTO tasks VALUES (42)" }, threadId);
        expect(yield* tables.list("kappa", threadId)).toMatchObject([
          { name: "tasks", owner: "kappa", rowCount: 1 },
        ]);
        expect(yield* tables.preview("kappa", "tasks")).toEqual({
          columns: ["id"],
          rows: [[42]],
          truncated: false,
        });
        expect(
          (yield* Effect.flip(tables.preview("kappa", 'tasks"; DROP TABLE tasks; --'))).reason,
        ).toBe("not-found");
        const original = (yield* tables.list("kappa"))[0]!;
        yield* tables.run({ ...input, sql: "ALTER TABLE tasks ADD COLUMN title TEXT" }, threadId);
        expect((yield* Effect.flip(tables.remove("kappa", original))).detail).toContain("changed");
        const updated = (yield* tables.list("kappa"))[0]!;
        yield* tables.remove("kappa", updated);
        expect(yield* tables.list("kappa")).toEqual([]);
        yield* tables.run(
          { ...input, yokaiId: "tengu", sql: "CREATE TABLE shared (id INTEGER)" },
          ThreadId.make("tengu-thread"),
        );
        const shared = (yield* tables.list("kappa"))[0]!;
        expect(shared.owner).toBe("tengu");
        yield* tables.remove("kappa", shared);
        expect(yield* tables.list("kappa")).toEqual([]);
        expect((yield* Effect.flip(tables.list("missing"))).reason).toBe("not-found");
      }).pipe(Effect.provide(layer));
    },
    (directory) => Effect.promise(() => NodeFSP.rm(directory, { recursive: true, force: true })),
  ),
);
