import {
  ProviderInstanceId,
  RunId,
  ThreadId,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadShell,
} from "@hyakki/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";
import {
  nextYokaiBackupModel,
  yokaiBackupCommand,
  yokaiRecoveryAttempts,
} from "./yokaiBackupModels.ts";

const choice = (model: string, provider = "provider") => ({
  instanceId: ProviderInstanceId.make(provider),
  model,
});

describe("Yokai backup model selection", () => {
  it("only builds a continuation for an eligible limited run", () => {
    const run = {
      id: RunId.make("run"),
      status: "failed",
      modelSelection: choice("primary"),
    } as OrchestrationV2Run;
    const shell = {
      id: ThreadId.make("thread"),
      status: "failed",
      lastErrorClass: "usage_limit",
      latestRunId: run.id,
      activeRunId: null,
      archivedAt: null,
      settledOverride: null,
      pendingRuntimeRequest: null,
    } as OrchestrationV2ThreadShell;
    const input = {
      shell,
      run,
      runs: [run],
      policy: { automatic: true, order: [choice("backup")] },
      available: () => true,
      nowMs: 0,
    };
    expect(yokaiBackupCommand(input)).toMatchObject({
      manualContinuationOfRunId: run.id,
      modelSelection: choice("backup"),
    });
    for (const change of [
      { archivedAt: DateTime.makeUnsafe(1) },
      { settledOverride: "settled" },
      { pendingRuntimeRequest: {} },
      { activeRunId: RunId.make("active") },
      { snoozedUntil: DateTime.makeUnsafe(1) },
      { lastErrorClass: "unknown" },
    ]) {
      expect(
        yokaiBackupCommand({
          ...input,
          shell: { ...shell, ...change } as OrchestrationV2ThreadShell,
        }),
      ).toBeNull();
    }
    expect(
      yokaiBackupCommand({ ...input, policy: { automatic: false, order: [choice("backup")] } }),
    ).toBeNull();
  });
  it("tracks only the continuation chain and terminates on damaged cycles", () => {
    const original = { id: RunId.make("original"), modelSelection: choice("primary") };
    const next = {
      id: RunId.make("next"),
      modelSelection: choice("backup"),
      manualContinuationOfRunId: original.id,
    };
    const latest = {
      id: RunId.make("latest"),
      modelSelection: choice("other"),
      usageLimitContinuationOfRunId: next.id,
    };
    expect(yokaiRecoveryAttempts(latest, [original, next, latest])).toEqual([
      latest.modelSelection,
      next.modelSelection,
      original.modelSelection,
    ]);
    expect(
      yokaiRecoveryAttempts(next, [{ ...original, manualContinuationOfRunId: next.id }, next]),
    ).toEqual([next.modelSelection, original.modelSelection]);
  });
  it("chooses the first available unattempted model without retrying the same model with different options", () => {
    const current = choice("primary");
    const used = choice("used");
    const ready = choice("ready");
    const policy = { automatic: true, order: [current, used, choice("offline"), ready] };
    expect(
      nextYokaiBackupModel({
        policy,
        current,
        attempted: [{ ...used, options: [{ id: "effort", value: "high" }] }],
        available: (model) => model.model !== "offline",
      }),
    ).toEqual(ready);
  });
  it("asks first when automatic switching is off and stops when all options are exhausted", () => {
    const current = choice("primary");
    const backup = choice("backup");
    expect(
      nextYokaiBackupModel({
        policy: { automatic: false, order: [backup] },
        current,
        attempted: [],
        available: () => true,
      }),
    ).toBeNull();
    expect(
      nextYokaiBackupModel({
        policy: { automatic: true, order: [backup] },
        current,
        attempted: [backup],
        available: () => true,
      }),
    ).toBeNull();
  });
});
