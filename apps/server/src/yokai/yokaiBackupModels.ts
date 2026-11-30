// @effect-diagnostics cryptoRandomUUID:off -- command ids only need unique delivery identities.
import {
  CommandId,
  MessageId,
  type ModelSelection,
  type OrchestrationV2Command,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadShell,
  type YokaiBackupModels,
} from "@hyakki/contracts";
import * as DateTime from "effect/DateTime";

type RecoveryRun = Pick<
  OrchestrationV2Run,
  "id" | "modelSelection" | "manualContinuationOfRunId" | "usageLimitContinuationOfRunId"
>;

export function yokaiRecoveryAttempts(
  latest: RecoveryRun,
  runs: ReadonlyArray<RecoveryRun>,
): ReadonlyArray<ModelSelection> {
  const byId = new Map(runs.map((run) => [run.id, run]));
  const seen = new Set<OrchestrationV2Run["id"]>();
  const attempts: ModelSelection[] = [];
  let run: RecoveryRun | undefined = latest;
  while (run && !seen.has(run.id)) {
    seen.add(run.id);
    attempts.push(run.modelSelection);
    const previous: RecoveryRun["id"] | undefined =
      run.manualContinuationOfRunId ?? run.usageLimitContinuationOfRunId;
    run = previous === undefined ? undefined : byId.get(previous);
  }
  return attempts;
}

/** Select only an available model that has not already been attempted for this recovery. */
export function nextYokaiBackupModel(input: {
  readonly policy: YokaiBackupModels | null | undefined;
  readonly current: ModelSelection;
  readonly attempted: ReadonlyArray<ModelSelection>;
  readonly available: (model: ModelSelection) => boolean;
}): ModelSelection | null {
  if (!input.policy?.automatic) return null;
  const sameModel = (left: ModelSelection, right: ModelSelection) =>
    left.instanceId === right.instanceId && left.model === right.model;
  return (
    input.policy.order.find(
      (model) =>
        !sameModel(model, input.current) &&
        !input.attempted.some((attempt) => sameModel(model, attempt)) &&
        input.available(model),
    ) ?? null
  );
}

export function yokaiBackupCommand(input: {
  readonly shell: OrchestrationV2ThreadShell;
  readonly run: OrchestrationV2Run;
  readonly runs: ReadonlyArray<OrchestrationV2Run>;
  readonly policy: YokaiBackupModels | null | undefined;
  readonly available: (model: ModelSelection) => boolean;
  readonly nowMs: number;
}): OrchestrationV2Command | null {
  const { shell, run } = input;
  if (
    shell.status !== "failed" ||
    shell.lastErrorClass !== "usage_limit" ||
    shell.latestRunId !== run.id ||
    run.status !== "failed" ||
    shell.activeRunId !== null ||
    shell.archivedAt !== null ||
    shell.settledOverride === "settled" ||
    shell.pendingRuntimeRequest !== null ||
    (shell.snoozedUntil != null && DateTime.toEpochMillis(shell.snoozedUntil) > input.nowMs)
  )
    return null;
  const modelSelection = nextYokaiBackupModel({
    policy: input.policy,
    current: run.modelSelection,
    attempted: yokaiRecoveryAttempts(run, input.runs),
    available: input.available,
  });
  if (modelSelection === null) return null;
  const identity = `${shell.id}:${run.id}:${crypto.randomUUID()}`;
  return {
    type: "message.dispatch",
    commandId: CommandId.make(`yokai-backup:${identity}`),
    messageId: MessageId.make(`yokai-backup:${identity}`),
    threadId: shell.id,
    manualContinuationOfRunId: run.id,
    automaticYokaiContinuation: true,
    modelSelection,
    text: "Continue where you left off.",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "agent",
    creationSource: "server",
  };
}
