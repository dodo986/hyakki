import {
  YokaiMemoryContent,
  YokaiMemoryId,
  YokaiMemoryError,
  type YokaiMemory,
  type ThreadId,
} from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Semaphore from "effect/Semaphore";
import * as Schema from "effect/Schema";

import * as YokaiMemories from "../persistence/YokaiMemories.ts";
import * as ServerSettings from "../serverSettings.ts";

const MAX_MEMORIES = 50;
const decodeMemoryId = Schema.decodeEffect(YokaiMemoryId);
const decodeMemoryContent = Schema.decodeEffect(YokaiMemoryContent);
export class YokaiMemoryService extends Context.Service<
  YokaiMemoryService,
  {
    readonly list: (
      yokaiId: string,
      agentThreadId?: ThreadId,
    ) => Effect.Effect<ReadonlyArray<YokaiMemory>, YokaiMemoryError>;
    readonly put: (input: {
      yokaiId: string;
      id: string;
      content: string;
      agentThreadId?: ThreadId;
    }) => Effect.Effect<ReadonlyArray<YokaiMemory>, YokaiMemoryError>;
    readonly remove: (input: {
      yokaiId: string;
      id: string;
      agentThreadId?: ThreadId;
    }) => Effect.Effect<ReadonlyArray<YokaiMemory>, YokaiMemoryError>;
    readonly ownerForThread: (threadId: ThreadId) => Effect.Effect<string, YokaiMemoryError>;
  }
>()("hyakki/yokai/YokaiMemoryService") {}

export const layer = Layer.effect(
  YokaiMemoryService,
  Effect.gen(function* () {
    const repository = yield* YokaiMemories.YokaiMemoryRepository;
    const settings = yield* ServerSettings.ServerSettingsService;
    const lock = yield* Semaphore.make(1);
    const storageError = () => new YokaiMemoryError({ reason: "storage" });
    const withYokai = <A>(
      id: string,
      action: Effect.Effect<A, YokaiMemoryError>,
      agentThreadId?: ThreadId,
    ) =>
      settings
        .withSettingsSnapshot((snapshot) => {
          const profile = snapshot.yokais.find((item) => item.id === id);
          if (!profile) return Effect.fail(new YokaiMemoryError({ reason: "not-found" }));
          if (agentThreadId !== undefined) {
            const owners = snapshot.yokais.filter((item) => item.threadId === agentThreadId);
            if (owners.length > 1)
              return Effect.fail(new YokaiMemoryError({ reason: "ambiguous" }));
            if (owners[0]?.id !== id)
              return Effect.fail(new YokaiMemoryError({ reason: "not-found" }));
            if (profile.memoryEnabled === false)
              return Effect.fail(new YokaiMemoryError({ reason: "disabled" }));
          }
          return action;
        })
        .pipe(
          Effect.mapError((error) =>
            error._tag === "ServerSettingsError" ? storageError() : error,
          ),
        );
    const list = Effect.fn("YokaiMemoryService.list")(function* (
      id: string,
      agentThreadId?: ThreadId,
    ) {
      return yield* withYokai(
        id,
        repository.list(id).pipe(Effect.mapError(storageError)),
        agentThreadId,
      );
    });
    return YokaiMemoryService.of({
      list,
      ownerForThread: Effect.fn("YokaiMemoryService.ownerForThread")(function* (threadId) {
        const value = yield* settings.getSettings.pipe(Effect.mapError(storageError));
        const owners = value.yokais.filter((profile) => profile.threadId === threadId);
        if (owners.length > 1) return yield* new YokaiMemoryError({ reason: "ambiguous" });
        const owner = owners[0];
        if (owner === undefined) return yield* new YokaiMemoryError({ reason: "not-found" });
        if (owner.memoryEnabled === false)
          return yield* new YokaiMemoryError({ reason: "disabled" });
        return owner.id;
      }),
      put: Effect.fn("YokaiMemoryService.put")(function (input) {
        return lock.withPermits(1)(
          withYokai(
            input.yokaiId,
            Effect.gen(function* () {
              const id = yield* decodeMemoryId(input.id).pipe(
                Effect.mapError(() => new YokaiMemoryError({ reason: "invalid" })),
              );
              const content = yield* decodeMemoryContent(input.content).pipe(
                Effect.mapError(() => new YokaiMemoryError({ reason: "invalid" })),
              );
              const memories = yield* repository
                .list(input.yokaiId)
                .pipe(Effect.mapError(storageError));
              const existing = memories.find((memory) => memory.id === id);
              if (!existing && memories.length >= MAX_MEMORIES)
                return yield* new YokaiMemoryError({ reason: "limit" });
              const now = DateTime.formatIso(yield* DateTime.now);
              yield* repository
                .put(input.yokaiId, {
                  id,
                  content,
                  createdAt: existing?.createdAt ?? now,
                  updatedAt: now,
                })
                .pipe(Effect.mapError(storageError));
              return yield* repository.list(input.yokaiId).pipe(Effect.mapError(storageError));
            }),
            input.agentThreadId,
          ),
        );
      }),
      remove: Effect.fn("YokaiMemoryService.remove")(function (input) {
        return lock.withPermits(1)(
          withYokai(
            input.yokaiId,
            Effect.gen(function* () {
              yield* repository.remove(input.yokaiId, input.id);
              return yield* repository.list(input.yokaiId);
            }).pipe(Effect.mapError(storageError)),
            input.agentThreadId,
          ),
        );
      }),
    });
  }),
);
