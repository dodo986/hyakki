import { assert, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Usage from "../persistence/YokaiConversationUsage.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Service from "./YokaiUsageService.ts";

const first = ThreadId.make("first");
const second = ThreadId.make("second");
const profile = {
  id: "kappa",
  name: "Kappa",
  role: "",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project"),
  threadId: first,
  modelSelection: null,
};
const empty = {
  inputTokens: 12,
  outputTokens: 3,
  measuredTurns: 1,
  incompleteTurns: 0,
  turnsWithSubagents: 0,
};

it.effect("only exposes usage for the conversation currently owned by the Yokai", () =>
  Effect.gen(function* () {
    const service = yield* Service.YokaiUsageService;
    const settings = yield* ServerSettings.ServerSettingsService;
    assert.deepEqual(yield* service.summary({ yokaiId: "kappa", threadId: first }), {
      ...empty,
      threadId: first,
    });
    assert.equal(
      (yield* Effect.flip(service.summary({ yokaiId: "missing", threadId: first }))).reason,
      "not-found",
    );
    assert.equal(
      (yield* Effect.flip(service.summary({ yokaiId: "kappa", threadId: second }))).reason,
      "changed",
    );
    yield* settings.updateSettings({ unbindYokaiConversation: { id: "kappa", threadId: first } });
    yield* settings.updateSettings({ bindYokaiConversation: { id: "kappa", threadId: second } });
    assert.equal(
      (yield* Effect.flip(service.summary({ yokaiId: "kappa", threadId: first }))).reason,
      "changed",
    );
  }).pipe(
    Effect.provide(
      Service.layer.pipe(
        Layer.provideMerge(
          Layer.merge(
            ServerSettings.layerTest({ yokais: [profile] }),
            Layer.mock(Usage.YokaiConversationUsage)({ summary: () => Effect.succeed(empty) }),
          ),
        ),
      ),
    ),
  ),
);

it.effect("refuses ambiguous conversation ownership", () =>
  Effect.gen(function* () {
    const service = yield* Service.YokaiUsageService;
    assert.equal(
      (yield* Effect.flip(service.summary({ yokaiId: "kappa", threadId: first }))).reason,
      "ambiguous",
    );
  }).pipe(
    Effect.provide(
      Service.layer.pipe(
        Layer.provideMerge(
          Layer.merge(
            ServerSettings.layerTest({ yokais: [profile, { ...profile, id: "tengu" }] }),
            Layer.mock(Usage.YokaiConversationUsage)({
              summary: () => Effect.die("must not read ambiguous usage"),
            }),
          ),
        ),
      ),
    ),
  ),
);
