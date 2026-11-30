import { assert, it } from "@effect/vitest";
import { ThreadId } from "@hyakki/contracts";
import * as NodeSqliteClient from "@hyakki/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";

import * as Files from "./YokaiConversationFiles.ts";

it.effect("pages only the requested conversation's message attachments", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`CREATE TABLE orchestration_v2_projection_turn_items (
      turn_item_id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, ordinal INTEGER NOT NULL,
      type TEXT NOT NULL, payload_json TEXT NOT NULL
    )`;
    const attachment = {
      type: "file",
      id: "file-1",
      name: "notes.txt",
      mimeType: "text/plain",
      sizeBytes: 12,
    };
    const payload = JSON.stringify({ attachments: [attachment] });
    for (const [id, thread, ordinal, type] of [
      ["a", "kappa", 1, "user_message"],
      ["b", "kappa", 2, "assistant_message"],
      ["c", "kappa", 2, "user_message"],
      ["other", "tengu", 3, "user_message"],
      ["tool", "kappa", 4, "dynamic_tool"],
    ] as const) {
      yield* sql`INSERT INTO orchestration_v2_projection_turn_items VALUES (${id}, ${thread}, ${ordinal}, ${type}, ${payload})`;
    }
    const files = yield* Files.YokaiConversationFiles;
    assert.deepEqual(yield* files.summary(ThreadId.make("kappa")), { count: 1, sizeBytes: 12 });
    assert.deepEqual(yield* files.summary(ThreadId.make("tengu")), { count: 1, sizeBytes: 12 });
    const first = yield* files.page({ threadId: ThreadId.make("kappa"), limit: 2 });
    assert.deepEqual(
      first.messages.map((message) => message.itemId),
      ["c", "b"],
    );
    assert.deepEqual(first.messages[0]?.attachments, [attachment]);
    assert.isNotNull(first.nextCursor);
    const second = yield* files.page({
      threadId: ThreadId.make("kappa"),
      limit: 2,
      before: first.nextCursor!,
    });
    assert.deepEqual(
      second.messages.map((message) => message.itemId),
      ["a"],
    );
    assert.isNull(second.nextCursor);
    const mixed = JSON.stringify({
      attachments: ["invalid", null, { type: "file", id: "broken" }, attachment],
    });
    yield* sql`INSERT INTO orchestration_v2_projection_turn_items VALUES ('mixed', 'kappa', 5, 'user_message', ${mixed})`;
    yield* sql`INSERT INTO orchestration_v2_projection_turn_items VALUES ('invalid', 'kappa', 6, 'user_message', 'not json')`;
    const invalidShape = JSON.stringify({
      attachments: { misplaced: { ...attachment, id: "misplaced" } },
    });
    yield* sql`INSERT INTO orchestration_v2_projection_turn_items VALUES ('invalid-shape', 'kappa', 7, 'user_message', ${invalidShape})`;
    const after = yield* files.page({ threadId: ThreadId.make("kappa"), limit: 1 });
    assert.deepEqual(yield* files.summary(ThreadId.make("kappa")), { count: 1, sizeBytes: 12 });
    assert.equal(after.messages[0]?.itemId, "mixed");
    assert.deepEqual(after.messages[0]?.attachments, [attachment]);
    const future = JSON.stringify({
      attachments: [{ ...attachment, id: "future-1", type: "future-kind", sizeBytes: 7 }],
    });
    yield* sql`INSERT INTO orchestration_v2_projection_turn_items VALUES ('future', 'kappa', 8, 'user_message', ${future})`;
    assert.deepEqual(yield* files.summary(ThreadId.make("kappa")), { count: 2, sizeBytes: 19 });
  }).pipe(
    Effect.provide(
      Files.layer.pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" }))),
    ),
  ),
);
