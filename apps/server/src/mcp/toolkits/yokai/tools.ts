import {
  OrchestratorMcpFailure,
  ProjectId,
  TrimmedNonEmptyString,
  YokaiProfile,
  YokaiTeam,
} from "@hyakki/contracts";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import { Tool, Toolkit } from "effect/ai";

import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Settings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const YokaiTool = Tool.make("hyakki_yokai", {
  description:
    "Yokais are persistent named agents with their own memory, files, tables, computer and browser; a team is Yokais sharing a room and folder. list: Yokais and teams. create: a Yokai from `name`, `role`, `description`, `instructions`, and optionally `projectId` (default: your thread's project), `modelSelection`, `chatColor`. update: change those fields of Yokai `id`. delete: remove Yokai `id`. save_team: create a team, or change team `teamId`, from `name`, `purpose`, `memberIds` (Yokai ids). delete_team: remove team `teamId`. Not from inside a Yokai's own conversation.",
  parameters: Schema.Struct({
    action: Schema.Literals(["list", "create", "update", "delete", "save_team", "delete_team"]),
    id: Schema.optional(YokaiProfile.fields.id),
    name: Schema.optional(YokaiProfile.fields.name),
    role: Schema.optional(YokaiProfile.fields.role),
    description: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
    instructions: Schema.optional(YokaiProfile.fields.instructions),
    projectId: Schema.optional(ProjectId),
    modelSelection: Schema.optional(YokaiProfile.fields.modelSelection),
    chatColor: YokaiProfile.fields.chatColor,
    teamId: Schema.optional(YokaiTeam.fields.id),
    purpose: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
    memberIds: Schema.optional(YokaiTeam.fields.memberIds),
  }),
  success: Schema.Struct({
    yokais: Schema.Array(YokaiProfile),
    teams: Schema.Array(YokaiTeam),
    created: Schema.optional(TrimmedNonEmptyString),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ThreadCommandExecutor.ThreadCommandExecutor,
    Settings.ServerSettingsService,
    SecureRandom.SecureRandom,
  ],
})
  .annotate(Tool.Title, "Yokais and teams")
  .annotate(Tool.Destructive, true);

export const YokaiToolkit = Toolkit.make(YokaiTool);
