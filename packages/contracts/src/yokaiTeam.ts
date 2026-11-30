import * as Schema from "effect/Schema";
import { MessageId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

const YokaiTeammate = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  role: Schema.String,
  description: Schema.String,
  hasConversation: Schema.Boolean,
});

export const YokaiTeammatesResult = Schema.Struct({ teammates: Schema.Array(YokaiTeammate) });
export type YokaiTeammatesResult = typeof YokaiTeammatesResult.Type;

export const YokaiMessageTeammateInput = Schema.Struct({
  teammate: TrimmedNonEmptyString.check(Schema.isMaxLength(128)).annotate({
    description: "The teammate's id or exact name.",
  }),
  message: TrimmedNonEmptyString.check(Schema.isMaxLength(20_000)),
  reply: Schema.optionalKey(
    Schema.Boolean.annotate({
      description: "True when answering a teammate's message. A reply asks for no answer back.",
    }),
  ),
});
export type YokaiMessageTeammateInput = typeof YokaiMessageTeammateInput.Type;

export const YokaiMessageTeammateResult = Schema.Struct({
  teammate: Schema.String,
  threadId: ThreadId,
  link: Schema.optional(Schema.String),
  messageId: MessageId,
  delivery: Schema.Literals(["started", "queued", "steered", "restarted"]),
});
export type YokaiMessageTeammateResult = typeof YokaiMessageTeammateResult.Type;
