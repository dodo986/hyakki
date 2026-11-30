import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE INDEX workflow_steps_thread ON workflow_steps (thread_id, environment_id, run_id) WHERE thread_id IS NOT NULL`;
});
