import { assert, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as ServerSettings from "../serverSettings.ts";
import { withYokaiThreadBinding } from "./YokaiThreadSettingsGuard.ts";

const threadId = ThreadId.make("thread");
const profile = {
  id: "kappa",
  name: "Kappa",
  role: "",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project"),
  threadId,
  modelSelection: null,
};

it.effect("keeps rebinding behind a guarded thread update and rejects stale ownership", () =>
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    const entered = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const unbound = yield* Deferred.make<void>();
    const guarded = yield* withYokaiThreadBinding(
      settings,
      threadId,
      "kappa",
      Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
      () => "wrong-owner" as const,
    ).pipe(Effect.forkChild({ startImmediately: true }));
    yield* Deferred.await(entered);
    const mutation = yield* settings
      .updateSettings({ unbindYokaiConversation: { id: "kappa", threadId } })
      .pipe(
        Effect.tap(() => Deferred.succeed(unbound, undefined)),
        Effect.forkChild({ startImmediately: true }),
      );
    yield* Effect.yieldNow;
    assert.isTrue(Option.isNone(yield* Deferred.poll(unbound)));
    yield* Deferred.succeed(release, undefined);
    yield* Fiber.join(guarded);
    yield* Fiber.join(mutation);
    assert.equal(
      yield* Effect.flip(
        withYokaiThreadBinding(
          settings,
          threadId,
          "kappa",
          Effect.void,
          () => "wrong-owner" as const,
        ),
      ),
      "wrong-owner",
    );
  }).pipe(Effect.provide(ServerSettings.layerTest({ yokais: [profile] }))),
);

it.effect("does not dispatch when multiple Yokais claim the conversation", () =>
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    assert.equal(
      yield* Effect.flip(
        withYokaiThreadBinding(
          settings,
          threadId,
          "kappa",
          Effect.die("must not dispatch"),
          () => "ambiguous" as const,
        ),
      ),
      "ambiguous",
    );
  }).pipe(
    Effect.provide(ServerSettings.layerTest({ yokais: [profile, { ...profile, id: "tengu" }] })),
  ),
);
