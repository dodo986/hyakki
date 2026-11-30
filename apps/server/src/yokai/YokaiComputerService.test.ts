import { assert, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerSettings from "../serverSettings.ts";
import * as Computer from "./YokaiComputer.ts";
import * as Service from "./YokaiComputerService.ts";

it.effect("computer calls stay bound to the enabled Yokai and stop after access is revoked", () =>
  Effect.gen(function* () {
    const calls: string[] = [];
    const settings = ServerSettings.layerTest({
      yokais: [
        {
          id: "kappa",
          name: "Kappa",
          role: "",
          description: "",
          instructions: "",
          computerAccess: true,
          projectId: ProjectId.make("project"),
          threadId: ThreadId.make("thread"),
          modelSelection: null,
        },
        {
          id: "tengu",
          name: "Tengu",
          role: "",
          description: "",
          instructions: "",
          computerAccess: true,
          projectId: ProjectId.make("project"),
          threadId: ThreadId.make("other-thread"),
          modelSelection: null,
        },
      ],
    });
    yield* Effect.gen(function* () {
      const service = yield* Service.YokaiComputerService;
      const config = yield* ServerSettings.ServerSettingsService;
      const thread = ThreadId.make("thread");
      const missing = yield* service.control(thread, "kappa", { kind: "open" }).pipe(Effect.flip);
      assert.equal(missing.reason, "missing-driver");
      assert.deepEqual(yield* service.perform(thread, { kind: "screen" }), { ok: true });
      assert.deepEqual(yield* service.control(thread, "kappa", { kind: "screen" }), { ok: true });
      const wrongOwner = yield* service
        .control(thread, "tengu", { kind: "screen" })
        .pipe(Effect.flip);
      assert.equal(wrongOwner.reason, "not-found");
      yield* service.openBrowser(thread);
      yield* service.openBrowser(ThreadId.make("other-thread"));
      yield* config.updateSettings({ editYokai: { id: "kappa", browserAccess: false } });
      const browserDenied = yield* service.openBrowser(thread).pipe(Effect.flip);
      assert.equal(browserDenied.reason, "disabled");
      const stranger = yield* service
        .perform(ThreadId.make("other"), { kind: "screen" })
        .pipe(Effect.flip);
      assert.equal(stranger.reason, "not-found");
      yield* config.updateSettings({ editYokai: { id: "kappa", computerAccess: false } });
      const denied = yield* service.perform(thread, { kind: "screen" }).pipe(Effect.flip);
      assert.equal(denied.reason, "disabled");
      yield* service.close(thread);
      assert.deepEqual(calls, [
        "perform:kappa",
        "perform:kappa",
        "browser:kappa",
        "browser:tengu",
        "close:kappa",
      ]);
    }).pipe(
      Effect.provide(
        Service.layer.pipe(
          Layer.provideMerge(
            Layer.merge(
              settings,
              Layer.mock(Computer.YokaiComputer)({
                open: () =>
                  Effect.fail(
                    new Computer.YokaiComputerError({
                      reason: "missing-driver",
                      cause: new Error("missing"),
                    }),
                  ),
                perform: (id) =>
                  Effect.sync(() => {
                    calls.push(`perform:${id}`);
                    return { ok: true };
                  }),
                close: (id) =>
                  Effect.sync(() => {
                    calls.push(`close:${id}`);
                  }),
                openBrowser: (id) =>
                  Effect.sync(() => {
                    calls.push(`browser:${id}`);
                  }),
              }),
            ),
          ),
        ),
      ),
    );
  }),
);
