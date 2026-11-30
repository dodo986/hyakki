import { expect, it } from "@effect/vitest";
import { EnvironmentId, ProviderInstanceId, ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { McpSchema, McpServer } from "effect/ai";
import * as Computer from "../yokai/YokaiComputerService.ts";
import * as McpHttpServer from "./McpHttpServer.ts";
import * as Invocation from "./McpInvocationContext.ts";
import * as Testkit from "./McpToolAccess.testkit.ts";
import * as McpToolAccess from "./McpToolAccess.ts";
import * as ComputerHandlers from "./toolkits/computer/handlers.ts";
import { YokaiComputerToolkit } from "./toolkits/computer/tools.ts";

const threadId = ThreadId.make("thread-yokai-test");
const scope = (enabled: boolean) => ({
  environmentId: EnvironmentId.make("env-yokai-test"),
  requestNamespace: "yokai-test",
  thread: {
    threadId,
    providerSessionId: "yokai-test",
    providerInstanceId: ProviderInstanceId.make("codex"),
  },
  client: undefined,
  capabilities: new Set<Invocation.McpCapability>(enabled ? ["computer"] : []),
  issuedAt: 1,
});
const client = McpSchema.McpServerClient.of({
  clientId: 1,
  clientCapabilities: {},
  clientInfo: { name: "test", version: "1" },
  protocolVersion: "2025-06-18",
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  },
  getClient: Effect.die("unused"),
});
const layer = McpHttpServer.layerYokaiComputerScreenshot.pipe(
  Layer.provideMerge(McpHttpServer.layerInProcessMcpServer),
  Layer.provideMerge(Testkit.liveThreadsLayer),
  Layer.provideMerge(
    Layer.mock(Computer.YokaiComputerService)({
      perform: () =>
        Effect.succeed({ content: [{ type: "image", mimeType: "image/png", data: "aGVsbG8=" }] }),
    }),
  ),
);

it.effect("returns an image to an authorized Yokai and rejects a disabled computer", () =>
  Effect.gen(function* () {
    const server = yield* McpServer.McpServer;
    const call = (enabled: boolean) =>
      server
        .callTool({ name: "yokai_computer_screenshot", arguments: {} })
        .pipe(
          Effect.provideService(Invocation.McpInvocationContext, scope(enabled)),
          Effect.provideService(McpSchema.McpServerClient, client),
        );
    const result = yield* call(true);
    expect(result.isError).toBe(false);
    expect(result.content.map((item) => item.type)).toEqual(["text", "image"]);
    expect(result.structuredContent).toMatchObject({
      screenshot: { mimeType: "image/png", width: 1280, height: 800 },
    });
    const denied = yield* Effect.result(call(false));
    expect(denied._tag === "Failure" || (denied._tag === "Success" && denied.success.isError)).toBe(
      true,
    );
  }).pipe(Effect.provide(layer)),
);

it.effect("routes computer actions to the caller's thread and denies disabled callers", () =>
  Effect.gen(function* () {
    const reached: Array<unknown> = [];
    const service = Layer.mock(Computer.YokaiComputerService)({
      open: (thread) =>
        Effect.sync(() => {
          reached.push(["open", thread]);
        }),
      openBrowser: (thread) =>
        Effect.sync(() => {
          reached.push(["browser", thread]);
        }),
      perform: (thread, action) =>
        Effect.sync(() => {
          reached.push(["action", thread, action]);
          return null;
        }),
      close: (thread) =>
        Effect.sync(() => {
          reached.push(["close", thread]);
        }),
    });
    const handlers = McpToolAccess.HandlersLayer.layer(ComputerHandlers.layer).pipe(
      Layer.provideMerge(Testkit.liveThreadsLayer),
      Layer.provideMerge(service),
    );
    const action = { kind: "click", x: 10, y: 20 } as const;
    const call = (enabled: boolean) =>
      Effect.gen(function* () {
        const toolkit = yield* YokaiComputerToolkit;
        const values = [
          ["yokai_computer_open", {}],
          ["yokai_computer_open_browser", {}],
          ["yokai_computer_action", { action }],
          ["yokai_computer_close", {}],
        ] as const;
        return yield* Effect.forEach(values, ([name, input]) =>
          toolkit.handle(name, input as never).pipe(
            Stream.unwrap,
            Stream.runCollect,
            Effect.map((parts) => parts.at(-1)?.result),
          ),
        );
      }).pipe(
        Effect.provideService(Invocation.McpInvocationContext, scope(enabled)),
        Effect.provide(handlers),
      );
    const allowed = yield* call(true);
    expect(allowed).toEqual([{ ready: true }, { ready: true }, null, { closed: true }]);
    expect(reached).toEqual([
      ["open", threadId],
      ["browser", threadId],
      ["action", threadId, action],
      ["close", threadId],
    ]);
    const denied = yield* call(false);
    expect(denied).toHaveLength(4);
    for (const result of denied) expect(result).toMatchObject({ code: "capability_denied" });
    expect(reached).toHaveLength(4);
  }),
);
