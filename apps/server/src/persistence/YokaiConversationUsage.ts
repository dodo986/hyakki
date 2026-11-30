import type { ThreadId } from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import { PersistenceSqlError } from "./Errors.ts";

export interface YokaiConversationUsageSummary {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly measuredTurns: number;
  readonly incompleteTurns: number;
  readonly turnsWithSubagents: number;
}

export class YokaiConversationUsage extends Context.Service<
  YokaiConversationUsage,
  {
    readonly summary: (
      threadId: ThreadId,
    ) => Effect.Effect<YokaiConversationUsageSummary, PersistenceSqlError>;
  }
>()("hyakki/persistence/YokaiConversationUsage") {}

export const layer = Layer.effect(
  YokaiConversationUsage,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return YokaiConversationUsage.of({
      summary: Effect.fn("YokaiConversationUsage.summary")(function* (threadId) {
        const rows = yield* sql<YokaiConversationUsageSummary>`
          WITH turns AS (
            SELECT CASE WHEN json_valid(payload_json)
              THEN json_extract(payload_json, '$.turnTokenUsage') END AS usage
            FROM orchestration_v2_projection_provider_turns
            WHERE thread_id = ${threadId} AND status IN ('completed', 'interrupted', 'failed', 'cancelled')
          ), model_turns AS (
            SELECT usage FROM turns WHERE COALESCE(json_extract(usage, '$.localCommand'), 0) != 1
          )
          SELECT
            SUM(CASE WHEN json_type(usage, '$.inputTokens') = 'integer'
              AND json_extract(usage, '$.inputTokens') >= 0
              THEN json_extract(usage, '$.inputTokens') END) AS "inputTokens",
            SUM(CASE WHEN json_type(usage, '$.outputTokens') = 'integer'
              AND json_extract(usage, '$.outputTokens') >= 0
              THEN json_extract(usage, '$.outputTokens') END) AS "outputTokens",
            COALESCE(SUM(CASE WHEN (json_type(usage, '$.inputTokens') = 'integer' AND json_extract(usage, '$.inputTokens') >= 0)
              OR (json_type(usage, '$.outputTokens') = 'integer' AND json_extract(usage, '$.outputTokens') >= 0) THEN 1 ELSE 0 END), 0) AS "measuredTurns",
            COALESCE(SUM(CASE WHEN usage IS NULL OR json_extract(usage, '$.usageStatus') IS NOT 'complete'
              OR json_type(usage, '$.inputTokens') IS NOT 'integer'
              OR json_type(usage, '$.outputTokens') IS NOT 'integer'
              OR json_extract(usage, '$.inputTokens') < 0 OR json_extract(usage, '$.outputTokens') < 0
              THEN 1 ELSE 0 END), 0) AS "incompleteTurns",
            COALESCE(SUM(CASE WHEN json_extract(usage, '$.hasSubagents') = 1 THEN 1 ELSE 0 END), 0) AS "turnsWithSubagents"
          FROM model_turns
        `.pipe(
          Effect.mapError((cause) => new PersistenceSqlError({ operation: "yokaiUsage", cause })),
        );
        return (
          rows[0] ?? {
            inputTokens: null,
            outputTokens: null,
            measuredTurns: 0,
            incompleteTurns: 0,
            turnsWithSubagents: 0,
          }
        );
      }),
    });
  }),
);
