import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE yokai_memories (
      yokai_id TEXT NOT NULL,
      id TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (yokai_id, id)
    )
  `;
  yield* sql`CREATE INDEX yokai_memories_order ON yokai_memories (yokai_id, created_at, id)`;
});
