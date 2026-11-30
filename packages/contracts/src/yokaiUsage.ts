import * as Schema from "effect/Schema";
import { NonNegativeInt, ThreadId } from "./baseSchemas.ts";

export const YokaiUsageSummary = Schema.Struct({
  threadId: ThreadId,
  inputTokens: Schema.NullOr(NonNegativeInt),
  outputTokens: Schema.NullOr(NonNegativeInt),
  measuredTurns: NonNegativeInt,
  incompleteTurns: NonNegativeInt,
  turnsWithSubagents: NonNegativeInt,
});
export type YokaiUsageSummary = typeof YokaiUsageSummary.Type;

export class YokaiUsageError extends Schema.TaggedError<YokaiUsageError>()("YokaiUsageError", {
  reason: Schema.Literals(["not-found", "changed", "ambiguous", "storage"]),
}) {
  override get message(): string {
    return "Could not load this Yokai's usage.";
  }
}
