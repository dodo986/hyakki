import * as Schema from "effect/Schema";
import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const YokaiMemoryId = TrimmedNonEmptyString.check(Schema.isMaxLength(128));
export const YokaiMemoryContent = TrimmedNonEmptyString.check(Schema.isMaxLength(1000));
export const YokaiMemory = Schema.Struct({
  id: YokaiMemoryId,
  content: YokaiMemoryContent,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type YokaiMemory = typeof YokaiMemory.Type;

export class YokaiMemoryError extends Schema.TaggedError<YokaiMemoryError>()("YokaiMemoryError", {
  reason: Schema.Literals(["not-found", "ambiguous", "disabled", "limit", "invalid", "storage"]),
}) {
  override get message(): string {
    switch (this.reason) {
      case "not-found":
        return "This Yokai no longer exists.";
      case "ambiguous":
        return "Multiple Yokais are linked to this conversation.";
      case "disabled":
        return "Memory is turned off for this Yokai.";
      case "limit":
        return "This Yokai has reached its memory limit.";
      case "invalid":
        return "This memory is empty or too long.";
      case "storage":
        return "Could not access Yokai memories.";
    }
  }
}
