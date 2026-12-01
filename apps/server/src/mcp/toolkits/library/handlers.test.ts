import { expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  type LibraryAccess,
  type LibraryItem,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type YokaiProfile,
} from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as LibraryService from "../../../library/LibraryService.ts";
import * as ThreadManagement from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../../../serverSettings.ts";
import * as WorkflowRuntime from "../../../workflows/WorkflowRuntime.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { liveThreadShell } from "../../McpToolAccess.testkit.ts";
import * as LibraryHandlers from "./handlers.ts";
import { LibraryToolkit } from "./tools.ts";

const environmentId = EnvironmentId.make("environment:library");
const item = (id: string, visibility: LibraryItem["visibility"]): LibraryItem => ({
  id,
  name: `${id}.md`,
  kind: "document",
  visibility,
  description: "",
  mimeType: "text/markdown",
  sizeBytes: 1,
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
});
const yokai = (threadId: string, libraryAccess?: LibraryAccess): YokaiProfile => ({
  id: `yokai:${threadId}`,
  name: "Kappa",
  role: "",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project"),
  threadId: ThreadId.make(threadId),
  modelSelection: null,
  ...(libraryAccess === undefined ? {} : { libraryAccess }),
});

const shell = (id: string, extra: { parent?: string; workflow?: string } = {}) => {
  const base = liveThreadShell(ThreadId.make(id));
  return {
    ...base,
    lineage:
      extra.parent === undefined
        ? base.lineage
        : {
            rootThreadId: ThreadId.make(extra.parent),
            parentThreadId: ThreadId.make(extra.parent),
            relationshipToParent: "subagent" as const,
          },
    ...(extra.workflow === undefined
      ? {}
      : {
          workflowRun: { environmentId, runId: "run", workflow: extra.workflow, step: "s" },
        }),
  };
};

const listAs = (threadId: string | undefined) =>
  Effect.gen(function* () {
    const toolkit = yield* LibraryToolkit;
    return yield* toolkit.handle("hyakki_library", { action: "list" }).pipe(
      Stream.unwrap,
      Stream.runCollect,
      Effect.map((parts): unknown => parts.at(-1)?.result),
      Effect.catch((failure) => Effect.succeed<unknown>(failure)),
    );
  }).pipe(
    Effect.provide(
      McpToolAccess.HandlersLayer.layer(LibraryHandlers.layer).pipe(
        Layer.provideMerge(
          Layer.mergeAll(
            Layer.succeed(McpInvocationContext.McpInvocationContext, {
              environmentId,
              requestNamespace: "provider:library",
              thread:
                threadId === undefined
                  ? undefined
                  : {
                      threadId: ThreadId.make(threadId),
                      providerSessionId: "provider:library",
                      providerInstanceId: ProviderInstanceId.make("codex"),
                    },
              client: undefined,
              capabilities: new Set(["orchestration" as const]),
              issuedAt: 0,
            }),
            Layer.mock(ThreadManagement.ThreadManagementService)({
              getThreadShell: (id) =>
                Effect.succeed(
                  id === "thread:helper"
                    ? shell(id, { parent: "thread:yokai-private" })
                    : id === "thread:step"
                      ? shell(id, { workflow: "nightly" })
                      : id === "thread:other-step"
                        ? shell(id, { workflow: "weekly" })
                        : shell(id),
                ),
            }),
            ServerSettings.layerTest({
              yokais: [
                yokai("thread:yokai-default"),
                yokai("thread:yokai-private", "private"),
                yokai("thread:yokai-none", "none"),
              ],
            }),
            Layer.mock(WorkflowRuntime.WorkflowDefinitions)({
              read: Effect.succeed({
                directory: "",
                single: false,
                files: [
                  {
                    name: "nightly.ts",
                    source: "",
                    workflows: ["nightly@1"],
                    libraryAccess: { nightly: "all" },
                    problems: [],
                  },
                ],
                problems: [],
                revision: 1,
                problem: null,
              }),
            }),
            Layer.mock(LibraryService.LibraryService)({
              list: Effect.succeed([item("open", "public"), item("secret", "private")]),
            }),
          ),
        ),
      ),
    ),
  );

const ids = (result: unknown) =>
  (result as { items?: ReadonlyArray<{ id: string }> }).items?.map((entry) => entry.id);

it.effect("scopes the library to the calling thread's Yokai or workflow", () =>
  Effect.gen(function* () {
    expect(ids(yield* listAs("thread:plain"))).toEqual(["open", "secret"]);
    expect(ids(yield* listAs("thread:yokai-default"))).toEqual(["open"]);
    expect(ids(yield* listAs("thread:yokai-private"))).toEqual(["secret"]);
    expect(yield* listAs("thread:yokai-none")).toMatchObject({ code: "invalid_request" });
    // A subagent never reads more than the Yokai that started it.
    expect(ids(yield* listAs("thread:helper"))).toEqual(["secret"]);
    expect(ids(yield* listAs("thread:step"))).toEqual(["open", "secret"]);
    // A workflow that sets nothing gets the public library.
    expect(ids(yield* listAs("thread:other-step"))).toEqual(["open"]);
    // Clients from outside a thread get nothing.
    expect(yield* listAs(undefined)).toMatchObject({ code: "thread_credential_required" });
  }),
);
