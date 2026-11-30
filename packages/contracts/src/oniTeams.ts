import * as Schema from "effect/Schema";

// Read models for the separate oni daemon's version 1 team protocol.
// They are not write models: oni owns team configuration and governance.
export const OniTeamMember = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  title: Schema.String,
  lead: Schema.optionalKey(Schema.Boolean),
  model: Schema.optionalKey(Schema.String),
  instructions: Schema.optionalKey(Schema.String),
  rank: Schema.optionalKey(Schema.String),
  spirit: Schema.optionalKey(Schema.String),
  seat: Schema.optionalKey(Schema.String),
  reportsTo: Schema.optionalKey(Schema.String),
  capabilities: Schema.optionalKey(Schema.String),
  paused: Schema.optionalKey(Schema.Boolean),
});
export type OniTeamMember = typeof OniTeamMember.Type;

export const OniTeam = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  purpose: Schema.String,
  folder: Schema.String,
  members: Schema.NullOr(Schema.Array(OniTeamMember)),
  paused: Schema.optionalKey(Schema.Boolean),
  created: Schema.String,
  updated: Schema.String,
});
export type OniTeam = typeof OniTeam.Type;
export const OniTeamsResult = Schema.Struct({ teams: Schema.NullOr(Schema.Array(OniTeam)) });
export const OniTeamSummary = Schema.Struct({ id: Schema.String, name: Schema.String });
export type OniTeamSummary = typeof OniTeamSummary.Type;
export const OniTeamSummariesResult = Schema.Struct({ teams: Schema.Array(OniTeamSummary) });

export const OniTeamMessage = Schema.Struct({
  id: Schema.String,
  team: Schema.String,
  task: Schema.String,
  from: Schema.optionalKey(Schema.String),
  to: Schema.optionalKey(Schema.String),
  member: Schema.optionalKey(Schema.String),
  kind: Schema.String,
  title: Schema.String,
  body: Schema.String,
  created: Schema.String,
  delivered: Schema.optionalKey(Schema.Boolean),
  sourceSession: Schema.optionalKey(Schema.String),
  retired: Schema.optionalKey(Schema.Boolean),
});
export type OniTeamMessage = typeof OniTeamMessage.Type;
export const OniTeamMessagesResult = Schema.Struct({
  messages: Schema.NullOr(Schema.Array(OniTeamMessage)),
  next: Schema.optionalKey(Schema.String),
});

export const OniConnectInput = Schema.Struct({
  team: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  token: Schema.RedactedFromValue(
    Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)),
  ),
});
export const OniMessagesInput = Schema.Struct({
  before: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(512))),
  limit: Schema.optionalKey(
    Schema.Number.check(
      Schema.isInt(),
      Schema.isGreaterThanOrEqualTo(1),
      Schema.isLessThanOrEqualTo(100),
    ),
  ),
});
export class OniMessagesError extends Schema.TaggedError<OniMessagesError>()("OniMessagesError", {
  operation: Schema.Literals(["teams", "connect", "messages"]),
}) {
  override get message(): string {
    switch (this.operation) {
      case "teams":
        return "Could not find Oni teams.";
      case "connect":
        return "Could not connect to Oni. Check the team and access code.";
      case "messages":
        return "Could not read Oni messages. Connect again.";
    }
  }
}
