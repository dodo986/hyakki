import { expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  OrchestratorMcpFailure,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type YokaiProfile,
} from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { McpSchema, McpServer, Tool, Toolkit } from "effect/ai";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as McpHttpServer from "./McpHttpServer.ts";
import * as McpInvocationContext from "./McpInvocationContext.ts";
import * as McpToolAccess from "./McpToolAccess.ts";
import { liveThreadShell } from "./McpToolAccess.testkit.ts";
import { readThread } from "./threadAccess.ts";
import { threadIsolation } from "./threadIsolation.ts";

const kappaThread = ThreadId.make("thread:kappa");
const tenguThread = ThreadId.make("thread:tengu");
const oniThread = ThreadId.make("thread:oni");
const kappaChild = ThreadId.make("thread:kappa-child");
const stepThread = ThreadId.make("thread:workflow-step");
const stepChild = ThreadId.make("thread:workflow-step-child");
const codingThread = ThreadId.make("thread:coding");

const yokai = (id: string, name: string, threadId: ThreadId): YokaiProfile => ({
  id,
  name,
  role: "",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project:mcp-test"),
  threadId,
  modelSelection: null,
});
const settings = {
  ...DEFAULT_SERVER_SETTINGS,
  yokais: [
    yokai("kappa", "Kappa", kappaThread),
    yokai("tengu", "Tengu", tenguThread),
    yokai("oni", "Oni", oniThread),
  ],
  yokaiTeams: [{ id: "night", name: "Night", purpose: "", memberIds: ["kappa", "tengu"] }],
};

const childOf = (id: ThreadId, parent: ThreadId): OrchestrationV2ThreadShell => ({
  ...liveThreadShell(id),
  lineage: { rootThreadId: parent, parentThreadId: parent, relationshipToParent: "subagent" },
});
const workflowRun = {
  environmentId: EnvironmentId.make("environment"),
  runId: "run:1",
  workflow: "nightly",
  step: "build",
};
const shells = new Map<ThreadId, OrchestrationV2ThreadShell>([
  [kappaThread, liveThreadShell(kappaThread)],
  [tenguThread, liveThreadShell(tenguThread)],
  [oniThread, liveThreadShell(oniThread)],
  [kappaChild, childOf(kappaChild, kappaThread)],
  [stepThread, { ...liveThreadShell(stepThread), workflowRun }],
  [stepChild, childOf(stepChild, stepThread)],
  [codingThread, liveThreadShell(codingThread)],
]);

// The same derivation `/mcp` makes for each request.
const callerScope = (threadId: ThreadId): McpInvocationContext.McpInvocationScope => {
  const caller = shells.get(threadId)!;
  const isolation = threadIsolation(
    settings,
    caller,
    shells.get(caller.lineage.rootThreadId) ?? null,
  );
  return {
    environmentId: EnvironmentId.make("environment"),
    requestNamespace: `provider:${threadId}`,
    thread: {
      threadId,
      providerSessionId: `provider:${threadId}`,
      providerInstanceId: ProviderInstanceId.make("codex"),
    },
    client: undefined,
    capabilities: new Set(["orchestration"]),
    issuedAt: 0,
    ...(isolation === undefined ? {} : { isolation }),
  };
};

const probe = {
  parameters: Schema.Struct({ threadId: ThreadId }),
  success: Schema.Struct({ ran: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagement.ThreadManagementService,
  ],
};
const IsolationToolkit = Toolkit.make(
  Tool.make("thread_read", probe),
  Tool.make("shared_read", probe),
  Tool.make("thread_send", probe),
);
const ran = Effect.succeed({ ran: "ran" });
const handlers = McpToolAccess.toLayer(IsolationToolkit, {
  thread_read: McpToolAccess.readsThreads(
    (input) => [input.threadId],
    () => ran,
  ),
  // The thread toolkit's reads go through threadAccess.readThread.
  shared_read: McpToolAccess.reads((input) =>
    readThread(input.threadId).pipe(Effect.as({ ran: "ran" })),
  ),
  thread_send: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    () => ran,
  ),
});
const server = McpHttpServer.toolkitRegistration(IsolationToolkit, handlers).pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(
    Layer.mock(ThreadManagement.ThreadManagementService)({
      getThreadShell: (threadId) => Effect.succeed(shells.get(threadId) ?? null),
      getProjectThreadRecords: (input) =>
        Effect.succeed({ thread: shells.get(input.threadId)! } as never),
    }),
  ),
);

const decodeOutcome = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Union([Schema.Struct({ ran: Schema.String }), Schema.Struct({ code: Schema.String })]),
  ),
);
const call = (tool: string, caller: ThreadId, threadId: ThreadId) =>
  McpServer.McpServer.pipe(
    Effect.flatMap((mcp) => mcp.callTool({ name: tool, arguments: { threadId } })),
    Effect.flatMap(({ content }) =>
      decodeOutcome(content.map((part) => (part.type === "text" ? part.text : "")).join("")),
    ),
    Effect.map((outcome) => ("code" in outcome ? outcome.code : outcome.ran)),
    Effect.provideService(McpInvocationContext.McpInvocationContext, callerScope(caller)),
    Effect.provideService(
      McpSchema.McpServerClient,
      McpSchema.McpServerClient.of({
        clientId: 1,
        protocolVersion: "2025-06-18",
        clientCapabilities: {},
        clientInfo: { name: "mcp-test", version: "1" },
        initializePayload: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "mcp-test", version: "1" },
        },
        getClient: Effect.die("unused"),
      }),
    ),
    Effect.provide(server),
  );

it.effect.each([
  ["a Yokai reads its own conversation", "thread_read", kappaThread, kappaThread, "ran"],
  ["a Yokai reads a teammate's conversation", "thread_read", kappaThread, tenguThread, "ran"],
  ["a Yokai reads work it delegated", "shared_read", kappaThread, kappaChild, "ran"],
  [
    "a Yokai cannot read an unrelated thread",
    "thread_read",
    kappaThread,
    codingThread,
    "capability_denied",
  ],
  [
    "a Yokai cannot read a Yokai outside its teams",
    "shared_read",
    kappaThread,
    oniThread,
    "capability_denied",
  ],
  [
    "a Yokai cannot send to an unrelated thread",
    "thread_send",
    kappaThread,
    codingThread,
    "capability_denied",
  ],
  [
    "a Yokai's subagent shares its isolation",
    "thread_read",
    kappaChild,
    codingThread,
    "capability_denied",
  ],
  [
    "a Yokai without a team reaches no other Yokai",
    "thread_read",
    oniThread,
    kappaThread,
    "capability_denied",
  ],
  [
    "a workflow thread cannot read an unrelated thread",
    "thread_read",
    stepThread,
    codingThread,
    "capability_denied",
  ],
  ["a workflow thread reads its own subagent", "thread_read", stepThread, stepChild, "ran"],
  [
    "a workflow step's subagent cannot read outside the run",
    "shared_read",
    stepChild,
    codingThread,
    "capability_denied",
  ],
  ["a coding thread still reads any thread", "thread_read", codingThread, kappaThread, "ran"],
  ["a coding thread still sends to any thread", "thread_send", codingThread, stepThread, "ran"],
] as const)("%s", ([, tool, caller, target, expected]) =>
  call(tool, caller, target).pipe(Effect.map((outcome) => expect(outcome).toBe(expected))),
);

it("only Yokai and workflow threads are isolated", () => {
  expect(callerScope(codingThread).isolation).toBeUndefined();
  expect(callerScope(kappaThread).isolation?.homes).toEqual([kappaThread, tenguThread]);
  expect(callerScope(stepChild).isolation?.homes).toEqual([stepThread]);
});
