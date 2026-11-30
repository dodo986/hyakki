import { assert, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Files from "../persistence/YokaiConversationFiles.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Service from "./YokaiFilesService.ts";

it.effect("reads only the conversation currently bound to the requested Yokai", () =>
  Effect.gen(function* () {
    const service = yield* Service.YokaiFilesService;
    const settings = yield* ServerSettings.ServerSettingsService;
    const first = ThreadId.make("first");
    const next = ThreadId.make("next");
    assert.equal((yield* service.page({ yokaiId: "kappa", threadId: first })).threadId, first);
    assert.equal(
      (yield* Effect.flip(service.page({ yokaiId: "tengu", threadId: first }))).reason,
      "not-found",
    );
    assert.equal(
      (yield* Effect.flip(service.page({ yokaiId: "kappa", threadId: next }))).reason,
      "changed",
    );
    yield* settings.updateSettings({ unbindYokaiConversation: { id: "kappa", threadId: first } });
    yield* settings.updateSettings({ bindYokaiConversation: { id: "kappa", threadId: next } });
    assert.equal(
      (yield* Effect.flip(service.page({ yokaiId: "kappa", threadId: first }))).reason,
      "changed",
    );
    assert.equal((yield* service.page({ yokaiId: "kappa", threadId: next })).threadId, next);
  }).pipe(
    Effect.provide(
      Service.layer.pipe(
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
                  threadId: ThreadId.make("first"),
                  modelSelection: null,
                },
              ],
            }),
            Layer.mock(Files.YokaiConversationFiles)({
              page: () => Effect.succeed({ messages: [], nextCursor: null }),
              summary: () => Effect.succeed({ count: 0, sizeBytes: 0 }),
            }),
          ),
        ),
      ),
    ),
  ),
);

it.effect("refuses to expose files when multiple Yokais claim the same conversation", () =>
  Effect.gen(function* () {
    const service = yield* Service.YokaiFilesService;
    const result = yield* Effect.flip(
      service.page({ yokaiId: "kappa", threadId: ThreadId.make("shared") }),
    );
    assert.equal(result.reason, "ambiguous");
  }).pipe(
    Effect.provide(
      Service.layer.pipe(
        Layer.provideMerge(
          Layer.merge(
            ServerSettings.layerTest({
              yokais: ["kappa", "tengu"].map((id) => ({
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
            Layer.mock(Files.YokaiConversationFiles)({
              page: () => Effect.die("must not read ambiguous files"),
            }),
          ),
        ),
      ),
    ),
  ),
);
