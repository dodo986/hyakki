import * as Schema from "effect/Schema";
import { NonNegativeInt, ThreadId, TurnItemId } from "./baseSchemas.ts";
import { ChatAttachment } from "./chatAttachment.ts";

export const YokaiFileCursor = Schema.Struct({ ordinal: NonNegativeInt, itemId: TurnItemId });
export type YokaiFileCursor = typeof YokaiFileCursor.Type;
export const YokaiFileMessage = Schema.Struct({
  itemId: TurnItemId,
  ordinal: NonNegativeInt,
  attachments: Schema.Array(ChatAttachment),
});
export type YokaiFileMessage = typeof YokaiFileMessage.Type;
export const YokaiFilesPage = Schema.Struct({
  threadId: ThreadId,
  messages: Schema.Array(YokaiFileMessage),
  nextCursor: Schema.NullOr(YokaiFileCursor),
  summary: Schema.optionalKey(Schema.Struct({ count: NonNegativeInt, sizeBytes: NonNegativeInt })),
});
export type YokaiFilesPage = typeof YokaiFilesPage.Type;

export class YokaiFilesError extends Schema.TaggedError<YokaiFilesError>()("YokaiFilesError", {
  reason: Schema.Literals(["not-found", "changed", "ambiguous", "storage"]),
}) {
  override get message(): string {
    switch (this.reason) {
      case "not-found":
        return "This Yokai has no conversation.";
      case "changed":
        return "This Yokai's conversation changed. Reopen Files to continue.";
      case "ambiguous":
        return "Multiple Yokais are linked to this conversation.";
      case "storage":
        return "Could not load this Yokai's files.";
    }
  }
}
