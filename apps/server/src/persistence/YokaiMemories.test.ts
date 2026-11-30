import { assert, it } from "@effect/vitest";
import * as NodeSqliteClient from "@hyakki/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import createTable from "./Migrations/120_YokaiMemories.ts";
import * as YokaiMemories from "./YokaiMemories.ts";

it.effect(
  "isolates Yokai memories, preserves creation time on edit, and removes only the requested owner",
  () =>
    Effect.gen(function* () {
      yield* createTable;
      const repository = yield* YokaiMemories.YokaiMemoryRepository;
      const memory = {
        id: "shared-id",
        content: "First",
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      };
      yield* repository.put("kappa", memory);
      yield* repository.put("tengu", { ...memory, content: "Other Yokai" });
      yield* repository.put("kappa", {
        ...memory,
        content: "Revised",
        createdAt: "2026-02-01",
        updatedAt: "2026-02-01",
      });
      assert.deepEqual(yield* repository.list("kappa"), [
        { ...memory, content: "Revised", updatedAt: "2026-02-01" },
      ]);
      yield* repository.remove("kappa", memory.id);
      assert.deepEqual(yield* repository.list("kappa"), []);
      assert.equal((yield* repository.list("tengu"))[0]?.content, "Other Yokai");
      yield* repository.removeAll("tengu");
      assert.deepEqual(yield* repository.list("tengu"), []);
    }).pipe(
      Effect.provide(
        YokaiMemories.layer.pipe(
          Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
        ),
      ),
    ),
);
