import { OrchestratorMcpFailure, type ServerSettings } from "@hyakki/contracts";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";

import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as Settings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { unavailable } from "../../threadAccess.ts";
import { YokaiToolkit } from "./tools.ts";

const invalid = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });
const required = <A>(value: A | undefined, name: string) =>
  value === undefined
    ? Effect.fail(invalid(`This action needs \`${name}\`.`))
    : Effect.succeed(value);
const listed = (settings: ServerSettings) => ({
  yokais: settings.yokais,
  teams: settings.yokaiTeams,
});

export const layer = McpToolAccess.toLayer(YokaiToolkit, {
  hyakki_yokai: McpToolAccess.either(
    (input) => input.action === "list",
    McpToolAccess.reads(() =>
      Effect.gen(function* () {
        const settings = yield* Settings.ServerSettingsService;
        return listed(yield* settings.getSettings.pipe(Effect.mapError(unavailable)));
      }),
    ),
    McpToolAccess.writesEnvironment((input, check) =>
      Effect.gen(function* () {
        const scope = yield* McpInvocationContext.McpInvocationContext;
        const executor = yield* ThreadCommandExecutor.ThreadCommandExecutor;
        const settings = yield* Settings.ServerSettingsService;
        const random = yield* SecureRandom.SecureRandom;
        const change = Effect.gen(function* () {
          // The turn may have ended, or the thread's modes changed, while this waited for the lock.
          const caller = yield* check;
          const current = yield* settings.getSettings.pipe(Effect.mapError(unavailable));
          if (
            scope.thread !== undefined &&
            current.yokais.some((yokai) => yokai.threadId === scope.thread?.threadId)
          ) {
            return yield* invalid("A Yokai cannot create or change Yokais or teams.");
          }
          const fields = {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.role === undefined ? {} : { role: input.role }),
            ...(input.description === undefined ? {} : { description: input.description }),
            ...(input.instructions === undefined ? {} : { instructions: input.instructions }),
            ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
            ...(input.modelSelection === undefined ? {} : { modelSelection: input.modelSelection }),
            ...(input.chatColor === undefined ? {} : { chatColor: input.chatColor }),
          };
          const update = (patch: Parameters<typeof settings.updateSettings>[0]) =>
            settings.updateSettings(patch).pipe(Effect.mapError(unavailable));
          if (input.action === "create") {
            const projectId = input.projectId ?? caller.caller?.projectId;
            const id = yield* random.uuidV4();
            const next = yield* update({
              upsertYokai: {
                ...fields,
                id,
                name: yield* required(input.name, "name"),
                role: input.role ?? "",
                description: input.description ?? "",
                instructions: input.instructions ?? "",
                projectId: yield* required(projectId, "projectId"),
                threadId: null,
                modelSelection: input.modelSelection ?? null,
              },
            });
            if (!next.yokais.some((yokai) => yokai.id === id)) {
              return yield* invalid("The Yokai was not created. An environment holds at most 100.");
            }
            return { ...listed(next), created: id };
          }
          if (input.action === "update" || input.action === "delete") {
            const id = yield* required(input.id, "id");
            if (!current.yokais.some((yokai) => yokai.id === id)) {
              return yield* invalid(`No Yokai has the id ${id}.`);
            }
            return listed(
              yield* update(
                input.action === "update" ? { editYokai: { ...fields, id } } : { removeYokai: id },
              ),
            );
          }
          if (input.action === "delete_team") {
            return listed(
              yield* update({ removeYokaiTeam: yield* required(input.teamId, "teamId") }),
            );
          }
          const team = current.yokaiTeams.find((candidate) => candidate.id === input.teamId);
          if (input.teamId !== undefined && team === undefined) {
            return yield* invalid(`No team has the id ${input.teamId}.`);
          }
          const id = team?.id ?? (yield* random.uuidV4());
          const next = yield* update({
            upsertYokaiTeam: {
              id,
              name: input.name ?? (yield* required(team?.name, "name")),
              purpose: input.purpose ?? team?.purpose ?? "",
              memberIds: input.memberIds ?? team?.memberIds ?? [],
            },
          });
          if (!next.yokaiTeams.some((candidate) => candidate.id === id)) {
            return yield* invalid("The team was not saved. An environment holds at most 50.");
          }
          return { ...listed(next), ...(team === undefined ? { created: id } : {}) };
        });
        return yield* scope.thread === undefined
          ? change
          : executor.withLock(scope.thread.threadId, change);
      }),
    ),
  ),
});
