import { assert, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as NodeSqliteClient from "@hyakki/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as Deferred from "effect/Deferred";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";

import migration from "../persistence/Migrations/120_YokaiMemories.ts";
import * as Repository from "../persistence/YokaiMemories.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Memory from "./YokaiMemoryService.ts";

it.effect("serializes disabling memory with an in-flight agent write", () =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const disabling = yield* Deferred.make<void>();
    const layer = Memory.layer.pipe(
      Layer.provideMerge(
        Layer.merge(
          ServerSettings.layerTest({
            yokais: [
              {
                id: "kappa",
                name: "Kappa",
                role: "",
                description: "",
                instructions: "",
                projectId: ProjectId.make("project"),
                threadId: ThreadId.make("thread-kappa"),
                modelSelection: null,
              },
            ],
          }),
          Layer.mock(Repository.YokaiMemoryRepository)({
            list: () => Effect.succeed([]),
            put: () =>
              Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(release))),
          }),
        ),
      ),
    );
    yield* Effect.gen(function* () {
      const service = yield* Memory.YokaiMemoryService;
      const settings = yield* ServerSettings.ServerSettingsService;
      const write = yield* service
        .put({
          yokaiId: "kappa",
          id: "one",
          content: "Remember",
          agentThreadId: ThreadId.make("thread-kappa"),
        })
        .pipe(Effect.forkChild);
      yield* Deferred.await(started);
      const disable = yield* Deferred.succeed(disabling, undefined).pipe(
        Effect.andThen(
          settings.updateSettings({ editYokai: { id: "kappa", memoryEnabled: false } }),
        ),
        Effect.forkChild,
      );
      yield* Deferred.await(disabling);
      yield* Effect.yieldNow;
      assert.isUndefined(disable.pollUnsafe());
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(write);
      yield* Fiber.join(disable);
      assert.equal(
        (yield* Effect.flip(
          service.put({
            yokaiId: "kappa",
            id: "two",
            content: "Late",
            agentThreadId: ThreadId.make("thread-kappa"),
          }),
        )).reason,
        "disabled",
      );
    }).pipe(Effect.provide(layer));
  }),
);

it.effect("blocks agent memory access while retaining user-managed entries", () =>
  Effect.gen(function* () {
    yield* migration;
    const memories = yield* Memory.YokaiMemoryService;
    const settings = yield* ServerSettings.ServerSettingsService;
    yield* memories.put({ yokaiId: "kappa", id: "one", content: "Keep this." });
    yield* settings.updateSettings({ editYokai: { id: "kappa", memoryEnabled: false } });
    assert.equal(
      (yield* Effect.flip(memories.ownerForThread(ThreadId.make("thread-kappa")))).reason,
      "disabled",
    );
    assert.equal(
      (yield* Effect.flip(memories.list("kappa", ThreadId.make("thread-kappa")))).reason,
      "disabled",
    );
    assert.equal(
      (yield* Effect.flip(
        memories.put({
          yokaiId: "kappa",
          id: "two",
          content: "No",
          agentThreadId: ThreadId.make("thread-kappa"),
        }),
      )).reason,
      "disabled",
    );
    assert.equal(
      (yield* Effect.flip(
        memories.remove({
          yokaiId: "kappa",
          id: "one",
          agentThreadId: ThreadId.make("thread-kappa"),
        }),
      )).reason,
      "disabled",
    );
    assert.equal((yield* memories.list("kappa"))[0]?.content, "Keep this.");
    yield* settings.updateSettings({ editYokai: { id: "kappa", memoryEnabled: true } });
    assert.equal(
      (yield* memories.list("kappa", ThreadId.make("thread-kappa")))[0]?.content,
      "Keep this.",
    );
    yield* settings.updateSettings({
      unbindYokaiConversation: { id: "kappa", threadId: ThreadId.make("thread-kappa") },
    });
    yield* settings.updateSettings({
      bindYokaiConversation: { id: "kappa", threadId: ThreadId.make("thread-new") },
    });
    assert.equal(
      (yield* Effect.flip(memories.list("kappa", ThreadId.make("thread-kappa")))).reason,
      "not-found",
    );
    assert.equal(
      (yield* Effect.flip(
        memories.put({
          yokaiId: "kappa",
          id: "two",
          content: "Stale",
          agentThreadId: ThreadId.make("thread-kappa"),
        }),
      )).reason,
      "not-found",
    );
    assert.equal(
      (yield* Effect.flip(
        memories.remove({
          yokaiId: "kappa",
          id: "one",
          agentThreadId: ThreadId.make("thread-kappa"),
        }),
      )).reason,
      "not-found",
    );
    assert.equal(
      (yield* memories.list("kappa", ThreadId.make("thread-new")))[0]?.content,
      "Keep this.",
    );
  }).pipe(
    Effect.provide(
      Memory.layer.pipe(
        Layer.provideMerge(
          Layer.merge(
            Repository.layer,
            ServerSettings.layerTest({
              yokais: [
                {
                  id: "kappa",
                  name: "Kappa",
                  role: "",
                  description: "",
                  instructions: "",
                  projectId: ProjectId.make("project"),
                  threadId: ThreadId.make("thread-kappa"),
                  modelSelection: null,
                },
              ],
            }),
          ),
        ),
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
      ),
    ),
  ),
);

it.effect("persists scoped memories, validates input, and bounds each Yokai's memories", () =>
  Effect.gen(function* () {
    yield* migration;
    const memories = yield* Memory.YokaiMemoryService;
    assert.equal(yield* memories.ownerForThread(ThreadId.make("thread-kappa")), "kappa");
    assert.equal(yield* memories.ownerForThread(ThreadId.make("thread-tengu")), "tengu");
    assert.equal(
      (yield* Effect.flip(memories.ownerForThread(ThreadId.make("thread-normal")))).reason,
      "not-found",
    );
    yield* memories.put({ yokaiId: "kappa", id: "one", content: "  Prefers citations.  " });
    assert.equal((yield* memories.list("kappa"))[0]?.content, "Prefers citations.");
    assert.equal((yield* memories.list("tengu")).length, 0);
    const invalid = yield* Effect.flip(
      memories.put({ yokaiId: "kappa", id: "empty", content: "  " }),
    );
    assert.equal(invalid.reason, "invalid");
    const missing = yield* Effect.flip(memories.list("missing"));
    assert.equal(missing.reason, "not-found");
    for (let index = 0; index < 49; index++)
      yield* memories.put({ yokaiId: "kappa", id: `m-${index}`, content: "Remember this." });
    assert.equal(
      (yield* Effect.flip(memories.put({ yokaiId: "kappa", id: "overflow", content: "Too many" })))
        .reason,
      "limit",
    );
    yield* memories.put({ yokaiId: "kappa", id: "one", content: "Updated." });
    yield* memories.remove({ yokaiId: "kappa", id: "one" });
    assert.equal((yield* memories.list("kappa")).length, 49);
  }).pipe(
    Effect.provide(
      Memory.layer.pipe(
        Layer.provide(
          Layer.merge(
            Repository.layer,
            ServerSettings.layerTest({
              yokais: ["kappa", "tengu"].map((id) => ({
                id,
                name: id,
                role: "",
                description: "",
                instructions: "",
                projectId: ProjectId.make("project"),
                threadId: ThreadId.make(`thread-${id}`),
                modelSelection: null,
              })),
            }),
          ),
        ),
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
      ),
    ),
  ),
);

it.effect("refuses a thread claimed by multiple Yokais", () =>
  Effect.gen(function* () {
    const service = yield* Memory.YokaiMemoryService;
    const failure = yield* Effect.flip(service.ownerForThread(ThreadId.make("shared")));
    assert.equal(failure.reason, "ambiguous");
    const accessFailure = yield* Effect.flip(service.list("one", ThreadId.make("shared")));
    assert.equal(accessFailure.reason, "ambiguous");
  }).pipe(
    Effect.provide(
      Memory.layer.pipe(
        Layer.provide(
          Layer.merge(
            ServerSettings.layerTest({
              yokais: ["one", "two"].map((id) => ({
                id,
                name: id,
                role: "",
                description: "",
                instructions: "",
                projectId: ProjectId.make("project"),
                threadId: ThreadId.make("shared"),
                modelSelection: null,
              })),
            }),
            Layer.mock(Repository.YokaiMemoryRepository)({ list: () => Effect.succeed([]) }),
          ),
        ),
      ),
    ),
  ),
);

it.effect("finishes a memory write before removing its Yokai", () =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const removalStarted = yield* Deferred.make<void>();
    const layer = Memory.layer.pipe(
      Layer.provideMerge(
        Layer.merge(
          ServerSettings.layerTest({
            yokais: [
              {
                id: "kappa",
                name: "Kappa",
                role: "",
                description: "",
                instructions: "",
                projectId: ProjectId.make("project"),
                threadId: null,
                modelSelection: null,
              },
            ],
          }),
          Layer.mock(Repository.YokaiMemoryRepository)({
            list: () => Effect.succeed([]),
            put: () =>
              Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(release))),
          }),
        ),
      ),
    );
    yield* Effect.gen(function* () {
      const service = yield* Memory.YokaiMemoryService;
      const settings = yield* ServerSettings.ServerSettingsService;
      const write = yield* service
        .put({ yokaiId: "kappa", id: "one", content: "Remember" })
        .pipe(Effect.forkChild);
      yield* Deferred.await(started);
      const removal = yield* Deferred.succeed(removalStarted, undefined).pipe(
        Effect.andThen(settings.updateSettings({ removeYokai: "kappa" })),
        Effect.forkChild,
      );
      yield* Deferred.await(removalStarted);
      yield* Effect.yieldNow;
      assert.isUndefined(removal.pollUnsafe());
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(write);
      yield* Fiber.join(removal);
      assert.equal(
        (yield* Effect.flip(service.put({ yokaiId: "kappa", id: "two", content: "Late" }))).reason,
        "not-found",
      );
    }).pipe(Effect.provide(layer));
  }),
);
