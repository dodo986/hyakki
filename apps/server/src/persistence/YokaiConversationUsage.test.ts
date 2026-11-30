import { assert, it } from "@effect/vitest";
import { ThreadId } from "@hyakki/contracts";
import * as NodeSqliteClient from "@hyakki/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as Usage from "./YokaiConversationUsage.ts";

it.effect(
  "counts recorded model usage for one conversation and identifies incomplete coverage",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TABLE orchestration_v2_projection_provider_turns (thread_id TEXT, status TEXT, payload_json TEXT)`;
      const insert = (thread: string, status: string, usage: unknown) =>
        sql`INSERT INTO orchestration_v2_projection_provider_turns VALUES (${thread}, ${status}, ${JSON.stringify({ turnTokenUsage: usage })})`;
      yield* insert("kappa", "completed", {
        usageStatus: "complete",
        inputTokens: 100,
        outputTokens: 20,
        hasSubagents: true,
      });
      yield* insert("kappa", "failed", {
        usageStatus: "partial",
        inputTokens: 30,
        hasSubagents: false,
      });
      yield* insert("kappa", "completed", undefined);
      yield* insert("kappa", "completed", {
        usageStatus: "complete",
        inputTokens: 900,
        outputTokens: 900,
        localCommand: true,
      });
      yield* insert("kappa", "running", {
        usageStatus: "complete",
        inputTokens: 900,
        outputTokens: 900,
      });
      yield* insert("tengu", "completed", {
        usageStatus: "complete",
        inputTokens: 900,
        outputTokens: 900,
      });
      yield* insert("partial-only", "completed", {
        usageStatus: "partial",
        inputTokens: 15,
        hasSubagents: false,
      });
      const usage = yield* Usage.YokaiConversationUsage;
      assert.deepEqual(yield* usage.summary(ThreadId.make("kappa")), {
        inputTokens: 130,
        outputTokens: 20,
        measuredTurns: 2,
        incompleteTurns: 2,
        turnsWithSubagents: 1,
      });
      assert.deepEqual(yield* usage.summary(ThreadId.make("empty")), {
        inputTokens: null,
        outputTokens: null,
        measuredTurns: 0,
        incompleteTurns: 0,
        turnsWithSubagents: 0,
      });
      assert.deepEqual(yield* usage.summary(ThreadId.make("partial-only")), {
        inputTokens: 15,
        outputTokens: null,
        measuredTurns: 1,
        incompleteTurns: 1,
        turnsWithSubagents: 0,
      });
    }).pipe(
      Effect.provide(
        Usage.layer.pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" }))),
      ),
    ),
);
