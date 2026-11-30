import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { PersistenceSqlError } from "./Errors.ts";

export interface YokaiMemory {
  readonly id: string;
  readonly content: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export class YokaiMemoryRepository extends Context.Service<
  YokaiMemoryRepository,
  {
    readonly list: (
      yokaiId: string,
    ) => Effect.Effect<ReadonlyArray<YokaiMemory>, PersistenceSqlError>;
    readonly put: (
      yokaiId: string,
      memory: YokaiMemory,
    ) => Effect.Effect<void, PersistenceSqlError>;
    readonly remove: (
      yokaiId: string,
      memoryId: string,
    ) => Effect.Effect<void, PersistenceSqlError>;
    readonly removeAll: (yokaiId: string) => Effect.Effect<void, PersistenceSqlError>;
  }
>()("hyakki/persistence/YokaiMemories/YokaiMemoryRepository") {}

export const layer = Layer.effect(
  YokaiMemoryRepository,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const sqlError = (operation: string) => (cause: unknown) =>
      new PersistenceSqlError({ operation, cause });
    return YokaiMemoryRepository.of({
      list: Effect.fn("YokaiMemoryRepository.list")(function (yokaiId) {
        return sql<YokaiMemory>`
          SELECT id, content, created_at AS "createdAt", updated_at AS "updatedAt"
          FROM yokai_memories WHERE yokai_id = ${yokaiId} ORDER BY created_at, id
        `.pipe(Effect.mapError(sqlError("listYokaiMemories")));
      }),
      put: Effect.fn("YokaiMemoryRepository.put")(function (yokaiId, memory) {
        return sql`
          INSERT INTO yokai_memories (yokai_id, id, content, created_at, updated_at)
          VALUES (${yokaiId}, ${memory.id}, ${memory.content}, ${memory.createdAt}, ${memory.updatedAt})
          ON CONFLICT (yokai_id, id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at
        `.pipe(Effect.mapError(sqlError("putYokaiMemory")), Effect.asVoid);
      }),
      remove: Effect.fn("YokaiMemoryRepository.remove")(function (yokaiId, memoryId) {
        return sql`DELETE FROM yokai_memories WHERE yokai_id = ${yokaiId} AND id = ${memoryId}`.pipe(
          Effect.mapError(sqlError("removeYokaiMemory")),
          Effect.asVoid,
        );
      }),
      removeAll: Effect.fn("YokaiMemoryRepository.removeAll")(function (yokaiId) {
        return sql`DELETE FROM yokai_memories WHERE yokai_id = ${yokaiId}`.pipe(
          Effect.mapError(sqlError("removeAllYokaiMemories")),
          Effect.asVoid,
        );
      }),
    });
  }),
);
