import {
  ChatAttachment,
  type ThreadId,
  type TurnItemId,
  type YokaiFileCursor,
  type YokaiFileMessage,
} from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import { PersistenceSqlError } from "./Errors.ts";

export class YokaiConversationFiles extends Context.Service<
  YokaiConversationFiles,
  {
    readonly summary: (
      threadId: ThreadId,
    ) => Effect.Effect<{ readonly count: number; readonly sizeBytes: number }, PersistenceSqlError>;
    readonly page: (input: {
      threadId: ThreadId;
      before?: YokaiFileCursor;
      limit: number;
    }) => Effect.Effect<
      {
        readonly messages: ReadonlyArray<YokaiFileMessage>;
        readonly nextCursor: YokaiFileCursor | null;
      },
      PersistenceSqlError
    >;
  }
>()("hyakki/persistence/YokaiConversationFiles") {}

const decodeAttachment = Schema.decodeUnknownOption(ChatAttachment);

export const layer = Layer.effect(
  YokaiConversationFiles,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return YokaiConversationFiles.of({
      summary: Effect.fn("YokaiConversationFiles.summary")(function* (threadId) {
        const rows = yield* sql<{ count: number; sizeBytes: number }>`
          SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS "sizeBytes"
          FROM (
            SELECT json_extract(attachment.value, '$.id') AS id,
                   MAX(json_extract(attachment.value, '$.sizeBytes')) AS size_bytes
            FROM orchestration_v2_projection_turn_items AS item,
                 json_each(CASE WHEN json_valid(item.payload_json) THEN item.payload_json ELSE '{}' END, '$.attachments') AS attachment
            WHERE item.thread_id = ${threadId}
              AND item.type IN ('user_message', 'assistant_message')
              AND json_type(CASE WHEN json_valid(item.payload_json) THEN item.payload_json ELSE '{}' END, '$.attachments') = 'array'
              AND attachment.type = 'object'
              AND json_type(attachment.value, '$.id') = 'text'
              AND json_type(attachment.value, '$.name') = 'text'
              AND json_type(attachment.value, '$.mimeType') = 'text'
              AND json_type(attachment.value, '$.type') = 'text'
              AND length(trim(json_extract(attachment.value, '$.type'))) BETWEEN 1 AND 50
              AND json_type(attachment.value, '$.sizeBytes') = 'integer'
              AND json_extract(attachment.value, '$.sizeBytes') >= 0
            GROUP BY json_extract(attachment.value, '$.id')
          )
        `.pipe(
          Effect.mapError(
            (cause) => new PersistenceSqlError({ operation: "summarizeYokaiFiles", cause }),
          ),
        );
        return rows[0] ?? { count: 0, sizeBytes: 0 };
      }),
      page: Effect.fn("YokaiConversationFiles.page")(function* ({ threadId, before, limit }) {
        const pageSize = Number.isFinite(limit)
          ? Math.max(1, Math.min(100, Math.floor(limit)))
          : 50;
        const rows = yield* sql<{
          itemId: TurnItemId;
          ordinal: number;
          attachments: string;
        }>`
          SELECT turn_item_id AS "itemId", ordinal,
                 json_extract(payload_json, '$.attachments') AS attachments
          FROM orchestration_v2_projection_turn_items
          WHERE thread_id = ${threadId}
            AND type IN ('user_message', 'assistant_message')
            AND json_valid(payload_json)
            AND json_type(payload_json, '$.attachments') = 'array'
            AND json_array_length(payload_json, '$.attachments') > 0
            AND (${before?.ordinal ?? null} IS NULL OR ordinal < ${before?.ordinal ?? null}
                 OR (ordinal = ${before?.ordinal ?? null} AND turn_item_id < ${before?.itemId ?? null}))
          ORDER BY ordinal DESC, turn_item_id DESC
          LIMIT ${pageSize + 1}
        `.pipe(
          Effect.mapError(
            (cause) => new PersistenceSqlError({ operation: "listYokaiFiles", cause }),
          ),
        );
        const page = rows.slice(0, pageSize);
        const last = page.at(-1);
        const messages = page.flatMap((row) => {
          const raw: unknown = JSON.parse(row.attachments);
          const attachments = Array.isArray(raw)
            ? raw.flatMap((value: unknown) => {
                const decoded = decodeAttachment(value);
                return decoded._tag === "Some" ? [decoded.value] : [];
              })
            : [];
          return attachments.length > 0
            ? [{ itemId: row.itemId, ordinal: row.ordinal, attachments }]
            : [];
        });
        return {
          messages,
          nextCursor:
            rows.length > pageSize && last ? { ordinal: last.ordinal, itemId: last.itemId } : null,
        };
      }),
    });
  }),
);
