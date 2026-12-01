import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  EnvironmentId,
  ProviderInstanceId,
  type ServerSettings,
  ThreadId,
} from "@hyakki/contracts";
import { applyServerSettingsPatch } from "@hyakki/shared/serverSettings";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import * as ThreadCommandExecutor from "../../../orchestration-v2/ThreadCommandExecutor.ts";
import * as Settings from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { liveThreadsLayer } from "../../McpToolAccess.testkit.ts";
import * as YokaiHandlers from "./handlers.ts";
import { YokaiToolkit } from "./tools.ts";

const threadId = ThreadId.make("thread:yokai-maker");

const withSettings = (store: Ref.Ref<ServerSettings>) =>
  McpToolAccess.HandlersLayer.layer(YokaiHandlers.layer).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        NodeCrypto.layer,
        liveThreadsLayer,
        ThreadCommandExecutor.layer,
        Layer.succeed(McpInvocationContext.McpInvocationContext, {
          environmentId: EnvironmentId.make("environment:yokai"),
          requestNamespace: "provider:yokai",
          thread: {
            threadId,
            providerSessionId: "provider:yokai",
            providerInstanceId: ProviderInstanceId.make("codex"),
          },
          client: undefined,
          capabilities: new Set(["orchestration" as const]),
          issuedAt: 0,
        }),
        Layer.mock(Settings.ServerSettingsService)({
          getSettings: Ref.get(store),
          updateSettings: (patch) =>
            Ref.updateAndGet(store, (current) => applyServerSettingsPatch(current, patch)),
        }),
      ),
    ),
  );

const call = (input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const toolkit = yield* YokaiToolkit;
    return yield* toolkit.handle("hyakki_yokai", input as never).pipe(
      Stream.unwrap,
      Stream.runCollect,
      Effect.map((parts) => parts.at(-1)?.result as Record<string, unknown>),
    );
  });

it.effect("a thread creates a Yokai in its own project, edits it, and puts it on a team", () =>
  Effect.gen(function* () {
    const store = yield* Ref.make(DEFAULT_SERVER_SETTINGS);
    yield* Effect.gen(function* () {
      const created = yield* call({ action: "create", name: "Scout", role: "Researcher" });
      const id = created.created as string;
      yield* call({ action: "update", id, instructions: "Read the news." });
      const team = yield* call({ action: "save_team", name: "Desk", memberIds: [id, "ghost"] });
      yield* call({ action: "save_team", teamId: team.created, purpose: "Morning brief" });
    }).pipe(Effect.provide(withSettings(store)));
    const { yokais, yokaiTeams } = yield* Ref.get(store);
    expect(yokais).toMatchObject([
      { name: "Scout", role: "Researcher", instructions: "Read the news." },
    ]);
    expect(yokais[0]?.projectId).toBe("project:mcp-test");
    expect(yokaiTeams).toMatchObject([
      { name: "Desk", purpose: "Morning brief", memberIds: [yokais[0]?.id] },
    ]);
  }),
);

it.effect("a Yokai's own conversation lists Yokais but cannot change them", () =>
  Effect.gen(function* () {
    const store = yield* Ref.make(DEFAULT_SERVER_SETTINGS);
    const results = yield* Effect.gen(function* () {
      const { created } = yield* call({ action: "create", name: "Scout" });
      yield* Ref.update(store, (current) => ({
        ...current,
        yokais: current.yokais.map((yokai) => ({ ...yokai, threadId })),
      }));
      return [
        yield* call({ action: "create", name: "Clone" }),
        yield* call({ action: "delete", id: created }),
        yield* call({ action: "list" }),
      ];
    }).pipe(Effect.provide(withSettings(store)));
    expect(results[0]).toMatchObject({ code: "invalid_request" });
    expect(results[1]).toMatchObject({ code: "invalid_request" });
    expect(results[2]).toMatchObject({ yokais: [{ name: "Scout" }] });
  }),
);
