import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  RunId,
  ScheduledTaskId,
  ThreadId,
  UsageDay,
  type ScheduledTask,
  type WorkflowRun,
  type WorkflowSummary,
  type YokaiProfile,
} from "@hyakki/contracts";
import { describe, expect, it } from "vite-plus/test";

import { makeThreadFixture } from "../../test-fixtures";
import {
  activeWorkflowRows,
  dailyTokenSeries,
  recentThreadRows,
  runningThreadRows,
  threadRowKey,
  upcomingRows,
  yokaiRoster,
} from "./dashboard.logic";

const environmentId = EnvironmentId.make("env");
const projectId = ProjectId.make("project");
const runtime = (status: "running" | "idle", activityStartedAt: string) => ({
  status,
  activeRunId: status === "idle" ? null : RunId.make(`run-${activityStartedAt}`),
  activityStartedAt,
  providerInstanceId: ProviderInstanceId.make("codex"),
  providerName: null,
  lastError: null,
  updatedAt: activityStartedAt,
});

describe("runningThreadRows", () => {
  it("lists working and waiting threads with their project and Yokai, waiting first", () => {
    const yokai = { name: "Kitsune" } as YokaiProfile;
    const shells = [
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make("late"),
        title: "Later",
        runtime: runtime("running", "2026-11-30T10:05:00.000Z"),
      }),
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make("idle"),
        runtime: runtime("idle", "2026-11-30T09:00:00.000Z"),
      }),
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make("early"),
        title: "Earlier",
        runtime: runtime("running", "2026-11-30T10:00:00.000Z"),
      }),
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make("asks"),
        title: "Asks",
        hasPendingApprovals: true,
      }),
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make("archived"),
        archivedAt: "2026-11-30T10:00:00.000Z",
        runtime: runtime("running", "2026-11-30T10:00:00.000Z"),
      }),
    ];
    const rows = runningThreadRows(
      shells,
      new Map([[threadRowKey(environmentId, projectId), "Hyakki"]]),
      new Map([[threadRowKey(environmentId, "late"), yokai]]),
    );
    expect(rows.map((row) => row.title)).toEqual(["Asks", "Earlier", "Later"]);
    expect(rows[1]).toMatchObject({
      projectTitle: "Hyakki",
      startedAt: "2026-11-30T10:00:00.000Z",
    });
    expect(rows[2]?.yokai).toBe(yokai);
  });
});

describe("activeWorkflowRows", () => {
  const run = (runId: string, status: WorkflowRun["status"], startedAt: string) =>
    ({ runId, status, startedAt, resumesAt: null }) as WorkflowRun;

  it("keeps unfinished runs and puts the ones waiting on a person first", () => {
    const rows = activeWorkflowRows([
      {
        environmentId,
        snapshot: {
          workflows: [],
          runs: [
            run("done", "completed", "2026-11-30T08:00:00.000Z"),
            run("busy", "running", "2026-11-30T10:00:00.000Z"),
            run("asking", "waiting", "2026-11-30T09:00:00.000Z"),
          ],
          questions: [{ runId: "asking", name: "q", request: null, askedAt: "", thread: null }],
        },
      },
      { environmentId: EnvironmentId.make("loading"), snapshot: undefined },
    ]);
    expect(rows.map((row) => [row.run.runId, row.needsYou])).toEqual([
      ["asking", true],
      ["busy", false],
    ]);
  });
});

describe("upcomingRows", () => {
  it("takes each enabled source's next time, soonest first", () => {
    const task = (id: string, nextRunAt: string | null, enabled = true) =>
      ({
        id: ScheduledTaskId.make(id),
        title: id,
        enabled,
        nextRunAt,
        threadId: null,
      }) as ScheduledTask;
    const rows = upcomingRows(
      [
        {
          environmentId,
          tasks: [
            task("later", "2026-12-01T09:00:00.000Z"),
            task("off", "2026-11-30T11:00:00.000Z", false),
            task("never", null),
          ],
          workflows: [
            {
              name: "triage",
              version: 1,
              triggers: [],
              schedules: [
                { schedule: { type: "interval", everyMs: 60_000 } },
                {
                  schedule: { type: "interval", everyMs: 60_000 },
                  nextAt: "2026-11-30T12:00:00.000Z",
                },
              ],
            } as WorkflowSummary,
          ],
        },
      ],
      new Map(),
      5,
    );
    expect(rows.map((row) => row.title)).toEqual(["triage", "later"]);
  });
});

describe("dailyTokenSeries", () => {
  it("fills missing days and sums savings across providers", () => {
    expect(
      dailyTokenSeries(
        ["2026-11-29", "2026-11-30"],
        [
          {
            day: "2026-11-30",
            totalTokens: 500,
            costUsd: 0,
            byProvider: new Map([
              ["codex", { costUsd: 0, totalTokens: 100 }],
              ["claude", { costUsd: 0, totalTokens: 400 }],
            ]),
          },
        ],
        [
          { day: UsageDay.make("2026-11-30"), provider: "claude", estimatedTokens: 20 },
          { day: UsageDay.make("2026-11-30"), provider: "codex", estimatedTokens: 5 },
        ],
      ),
    ).toEqual([
      { day: "2026-11-29", tokens: 0, saved: 0, byProvider: [] },
      {
        day: "2026-11-30",
        tokens: 500,
        saved: 25,
        byProvider: [
          { provider: "claude", tokens: 400 },
          { provider: "codex", tokens: 100 },
        ],
      },
    ]);
  });
});

describe("yokaiRoster", () => {
  it("shows what each Yokai is doing, waiting first, and the teams it is on", () => {
    const yokai = (id: string, threadId: string | null) =>
      ({ id, name: id, threadId: threadId && ThreadId.make(threadId) }) as YokaiProfile;
    const shells = new Map(
      [
        makeThreadFixture({
          environmentId,
          id: ThreadId.make("busy"),
          runtime: runtime("running", "2026-11-30T10:00:00.000Z"),
        }),
        makeThreadFixture({
          environmentId,
          id: ThreadId.make("asking"),
          hasPendingUserInput: true,
        }),
        makeThreadFixture({ environmentId, id: ThreadId.make("quiet") }),
      ].map((shell) => [threadRowKey(environmentId, shell.id), shell]),
    );
    const rows = yokaiRoster(
      [
        {
          environmentId,
          yokais: [
            yokai("fresh", null),
            yokai("quiet", "quiet"),
            yokai("busy", "busy"),
            yokai("asking", "asking"),
          ],
          teams: [{ id: "ops", name: "Ops", purpose: "", memberIds: ["busy", "asking"] }],
        },
      ],
      shells,
    );
    expect(rows.map((row) => [row.profile.id, row.status, row.teams])).toEqual([
      ["asking", "needs-you", ["Ops"]],
      ["busy", "working", ["Ops"]],
      ["quiet", "idle", []],
      ["fresh", "new", []],
    ]);
  });
});

describe("recentThreadRows", () => {
  it("lists recent code threads, leaving out Yokai chats and workflow steps", () => {
    const thread = (id: string, updatedAt: string, extra: object = {}) =>
      makeThreadFixture({
        environmentId,
        projectId,
        id: ThreadId.make(id),
        title: id,
        updatedAt,
        ...extra,
      });
    const rows = recentThreadRows(
      [
        thread("old", "2026-11-28T00:00:00.000Z"),
        thread("new", "2026-11-30T00:00:00.000Z"),
        thread("yokai", "2026-11-30T01:00:00.000Z"),
        thread("step", "2026-11-30T02:00:00.000Z", {
          lineage: {
            parentThreadId: null,
            relationshipToParent: null,
            rootThreadId: ThreadId.make("step"),
            workflowStep: true,
          },
        }),
      ],
      new Map([[threadRowKey(environmentId, projectId), "Hyakki"]]),
      new Set([threadRowKey(environmentId, "yokai")]),
      5,
    );
    expect(rows.map((row) => [row.title, row.projectTitle])).toEqual([
      ["new", "Hyakki"],
      ["old", "Hyakki"],
    ]);
  });
});
