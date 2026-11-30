import {
  OrchestratorMcpFailure,
  type OrchestrationV2ThreadShell,
  type ServerSettings,
  type ThreadId,
} from "@hyakki/contracts";
import * as Effect from "effect/Effect";

/**
 * A Yokai's conversation and a workflow run's agent threads work in isolation: Hyakki's thread
 * tools reach only the threads in their own family (the thread, what it delegated, its forks)
 * and, for a Yokai, its teammates' conversations. Like a link's fence it routes Hyakki's tools;
 * the agent still runs as this environment's user.
 */
export interface ThreadIsolation {
  /** Names the isolated work in a refusal, after "as". */
  readonly owner: string;
  /** Threads whose families the caller reaches. */
  readonly homes: ReadonlyArray<ThreadId>;
}

type FamilyMember = Pick<OrchestrationV2ThreadShell, "id" | "lineage">;

export const yokaiTeammateIds = (settings: Pick<ServerSettings, "yokaiTeams">, yokaiId: string) =>
  new Set(
    settings.yokaiTeams
      .filter((team) => team.memberIds.includes(yokaiId))
      .flatMap((team) => team.memberIds)
      .filter((id) => id !== yokaiId),
  );

export const threadIsolation = (
  settings: Pick<ServerSettings, "yokais" | "yokaiTeams">,
  caller: FamilyMember & Pick<OrchestrationV2ThreadShell, "workflowRun">,
  root: Pick<OrchestrationV2ThreadShell, "workflowRun"> | null,
): ThreadIsolation | undefined => {
  const family = [caller.id, caller.lineage.parentThreadId, caller.lineage.rootThreadId];
  const yokai = settings.yokais.find(
    (profile) => profile.threadId !== null && family.includes(profile.threadId),
  );
  if (yokai?.threadId != null) {
    const teammates = yokaiTeammateIds(settings, yokai.id);
    return {
      owner: `the Yokai ${yokai.name}`,
      homes: [
        yokai.threadId,
        ...settings.yokais.flatMap((profile) =>
          teammates.has(profile.id) && profile.threadId !== null ? [profile.threadId] : [],
        ),
      ],
    };
  }
  const run = caller.workflowRun ?? root?.workflowRun;
  return run === undefined
    ? undefined
    : { owner: `a run of the workflow ${run.workflow}`, homes: [caller.lineage.rootThreadId] };
};

export const reaches = (isolation: ThreadIsolation | undefined, target: FamilyMember) =>
  isolation === undefined ||
  isolation.homes.includes(target.id) ||
  isolation.homes.includes(target.lineage.rootThreadId) ||
  (target.lineage.parentThreadId !== null &&
    isolation.homes.includes(target.lineage.parentThreadId));

interface IsolatedScope {
  readonly isolation?: ThreadIsolation | undefined;
  readonly thread: { readonly threadId: ThreadId } | undefined;
}

export const assertReaches = (scope: IsolatedScope, target: FamilyMember) =>
  scope.isolation === undefined ||
  target.id === scope.thread?.threadId ||
  reaches(scope.isolation, target)
    ? Effect.void
    : Effect.fail(
        new OrchestratorMcpFailure({
          code: "capability_denied",
          message: `This thread works in isolation as ${scope.isolation.owner}, so Hyakki's thread tools reach only its own thread, the work it delegated, and its team's conversations. Thread ${target.id} is outside that.`,
        }),
      );

export const assertNotIsolated = (scope: IsolatedScope, what: string) =>
  scope.isolation === undefined
    ? Effect.void
    : Effect.fail(
        new OrchestratorMcpFailure({
          code: "capability_denied",
          message: `This thread works in isolation as ${scope.isolation.owner}, so it cannot ${what}. Start helpers with delegate_task: their threads stay inside its isolation.`,
        }),
      );
