import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  IsoDateTime,
  MessageId,
  NonNegativeInt,
  ThreadId,
  TrimmedNonEmptyString,
  TrimmedString,
} from "./baseSchemas.ts";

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

/** Names the team's folder on disk, so it stays a plain path segment. */
export const YokaiTeamId = TrimmedNonEmptyString.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,128}$/));
export type YokaiTeamId = typeof YokaiTeamId.Type;

export const YOKAI_TEAM_MEMBERS_MAX = 12;

export const YokaiTeam = Schema.Struct({
  id: YokaiTeamId,
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(80)),
  purpose: TrimmedString.check(Schema.isMaxLength(2000)).pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
  ),
  memberIds: Schema.Array(TrimmedNonEmptyString.check(Schema.isMaxLength(128))).check(
    Schema.isMaxLength(YOKAI_TEAM_MEMBERS_MAX),
  ),
});
export type YokaiTeam = typeof YokaiTeam.Type;

const YokaiTeamRoomText = TrimmedNonEmptyString.check(Schema.isMaxLength(20_000));

export const YokaiTeamRoomMessage = Schema.Struct({
  id: TrimmedNonEmptyString,
  /** The posting Yokai, or null for the person using Hyakki. */
  authorYokaiId: Schema.NullOr(Schema.String),
  authorName: Schema.String,
  /** A notice from Hyakki itself, such as the room pausing, rather than a post. */
  notice: Schema.optionalKey(Schema.Boolean),
  text: Schema.String,
  createdAt: IsoDateTime,
});
export type YokaiTeamRoomMessage = typeof YokaiTeamRoomMessage.Type;

export const YokaiTeamDocument = Schema.Struct({
  path: Schema.String,
  sizeBytes: NonNegativeInt,
  modifiedAt: Schema.NullOr(IsoDateTime),
});
export type YokaiTeamDocument = typeof YokaiTeamDocument.Type;

export const YokaiTeamRoomSnapshot = Schema.Struct({
  teamId: YokaiTeamId,
  folder: Schema.String,
  messages: Schema.Array(YokaiTeamRoomMessage),
  documents: Schema.Array(YokaiTeamDocument),
});
export type YokaiTeamRoomSnapshot = typeof YokaiTeamRoomSnapshot.Type;

export const YokaiTeamRoomEvent = Schema.Union([
  Schema.TaggedStruct("snapshot", { room: YokaiTeamRoomSnapshot }),
  Schema.TaggedStruct("message", {
    message: YokaiTeamRoomMessage,
    documents: Schema.Array(YokaiTeamDocument),
  }),
]);
export type YokaiTeamRoomEvent = typeof YokaiTeamRoomEvent.Type;

export const YokaiTeamRoomPostInput = Schema.Struct({
  teamId: YokaiTeamId,
  text: YokaiTeamRoomText,
});
export type YokaiTeamRoomPostInput = typeof YokaiTeamRoomPostInput.Type;

export class YokaiTeamRoomError extends Schema.TaggedError<YokaiTeamRoomError>()(
  "YokaiTeamRoomError",
  {
    reason: Schema.Literals(["not-found", "not-member", "not-yokai", "choose-team", "storage"]),
    /** For `choose-team` and `not-found` from an agent: the teams it is in. */
    teams: Schema.optional(Schema.Array(Schema.String)),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    const teams = this.teams?.length ? ` Your teams: ${this.teams.join(", ")}.` : "";
    switch (this.reason) {
      case "not-found":
        return `This team no longer exists.${teams}`;
      case "not-member":
        return "Only the team's members can post in its room.";
      case "not-yokai":
        return "Only a Yokai's own conversation can use its team rooms.";
      case "choose-team":
        return `Pass team: you are in several teams.${teams}`;
      case "storage":
        return "Could not read or write the team room.";
    }
  }
}

const TeamArgument = TrimmedNonEmptyString.check(Schema.isMaxLength(128)).annotate({
  description: "The team's id or exact name. Optional when you are in one team.",
});

export const YokaiTeamPostToolInput = Schema.Struct({
  team: Schema.optionalKey(TeamArgument),
  message: YokaiTeamRoomText,
});
export type YokaiTeamPostToolInput = typeof YokaiTeamPostToolInput.Type;

export const YokaiTeamReadToolInput = Schema.Struct({
  team: Schema.optionalKey(TeamArgument),
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })).annotate({
      description: "How many of the latest messages to return. Defaults to 30.",
    }),
  ),
});
export type YokaiTeamReadToolInput = typeof YokaiTeamReadToolInput.Type;

export const YokaiTeamRoomToolResult = Schema.Struct({
  team: Schema.String,
  purpose: Schema.String,
  members: Schema.Array(Schema.String),
  folder: Schema.String,
  messages: Schema.Array(
    Schema.Struct({ author: Schema.String, text: Schema.String, createdAt: IsoDateTime }),
  ),
  /** Set when the room stopped waking members until the person posts again. */
  paused: Schema.optionalKey(Schema.Boolean),
});
export type YokaiTeamRoomToolResult = typeof YokaiTeamRoomToolResult.Type;

/** How many of a room's latest messages a client holds. */
export const YOKAI_TEAM_ROOM_WINDOW = 200;

export const applyYokaiTeamRoomEvent = (
  room: YokaiTeamRoomSnapshot | undefined,
  event: YokaiTeamRoomEvent,
): YokaiTeamRoomSnapshot | undefined => {
  if (event._tag === "snapshot") return event.room;
  if (room === undefined) return undefined;
  const known = room.messages.some((message) => message.id === event.message.id);
  return {
    ...room,
    documents: event.documents,
    messages: known
      ? room.messages
      : [...room.messages, event.message].slice(-YOKAI_TEAM_ROOM_WINDOW),
  };
};
