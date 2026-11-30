import { type ThreadId, type YokaiComputerControl } from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as ServerSettings from "../serverSettings.ts";
import * as Computer from "./YokaiComputer.ts";
import type { ComputerAction } from "./YokaiComputerProtocol.ts";

export class YokaiComputerServiceError extends Schema.TaggedError<YokaiComputerServiceError>()(
  "YokaiComputerServiceError",
  {
    reason: Schema.Literals([
      "not-found",
      "ambiguous",
      "disabled",
      "unavailable",
      "unsupported",
      "missing-display",
      "missing-driver",
      "missing-browser",
    ]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message() {
    switch (this.reason) {
      case "not-found":
        return "This conversation is not linked to a Yokai.";
      case "ambiguous":
        return "More than one Yokai owns this conversation.";
      case "disabled":
        return "Computer access is off for this Yokai.";
      case "unavailable":
        return "The Yokai's computer is unavailable.";
      case "unsupported":
        return "Yokai computers are currently supported on Linux hosts.";
      case "missing-display":
        return "The Xvfb display server is not installed on this host.";
      case "missing-driver":
        return "The cua-driver executable is not installed on this host.";
      case "missing-browser":
        return "The Chromium browser is not installed on this host.";
    }
  }
}

export class YokaiComputerService extends Context.Service<
  YokaiComputerService,
  {
    readonly open: (threadId: ThreadId) => Effect.Effect<void, YokaiComputerServiceError>;
    readonly openBrowser: (threadId: ThreadId) => Effect.Effect<void, YokaiComputerServiceError>;
    readonly perform: (
      threadId: ThreadId,
      action: ComputerAction,
    ) => Effect.Effect<Schema.Json, YokaiComputerServiceError>;
    readonly close: (threadId: ThreadId) => Effect.Effect<void, YokaiComputerServiceError>;
    readonly control: (
      threadId: ThreadId,
      yokaiId: string,
      action: YokaiComputerControl,
    ) => Effect.Effect<Schema.Json, YokaiComputerServiceError>;
  }
>()("hyakki/yokai/YokaiComputerService") {}

export const layer = Layer.effect(
  YokaiComputerService,
  Effect.gen(function* () {
    const settings = yield* ServerSettings.ServerSettingsService;
    const computer = yield* Computer.YokaiComputer;
    const withOwner = <A>(
      threadId: ThreadId,
      enabled: boolean,
      run: (id: string) => Effect.Effect<A, Computer.YokaiComputerError>,
      needsBrowser = false,
      expectedId?: string,
    ) =>
      settings
        .withSettingsSnapshot((snapshot) => {
          const owners = snapshot.yokais.filter((profile) => profile.threadId === threadId);
          if (owners.length > 1)
            return Effect.fail(new YokaiComputerServiceError({ reason: "ambiguous" }));
          const owner = owners[0];
          if (!owner) return Effect.fail(new YokaiComputerServiceError({ reason: "not-found" }));
          if (expectedId !== undefined && owner.id !== expectedId)
            return Effect.fail(new YokaiComputerServiceError({ reason: "not-found" }));
          if (enabled && owner.computerAccess !== true)
            return Effect.fail(new YokaiComputerServiceError({ reason: "disabled" }));
          if (needsBrowser && owner.browserAccess === false)
            return Effect.fail(new YokaiComputerServiceError({ reason: "disabled" }));
          return run(owner.id).pipe(
            Effect.mapError(
              (cause) =>
                new YokaiComputerServiceError({ reason: cause.reason ?? "unavailable", cause }),
            ),
          );
        })
        .pipe(
          Effect.mapError((error) =>
            error._tag === "ServerSettingsError"
              ? new YokaiComputerServiceError({ reason: "unavailable", cause: error })
              : error,
          ),
        );
    return YokaiComputerService.of({
      open: Effect.fn("YokaiComputerService.open")(function (threadId) {
        return withOwner(threadId, true, (id) => computer.open(id).pipe(Effect.asVoid));
      }),
      openBrowser: Effect.fn("YokaiComputerService.openBrowser")(function (threadId) {
        return withOwner(threadId, true, (id) => computer.openBrowser(id), true);
      }),
      perform: Effect.fn("YokaiComputerService.perform")(function (threadId, action) {
        return withOwner(threadId, true, (id) => computer.perform(id, action));
      }),
      close: Effect.fn("YokaiComputerService.close")(function (threadId) {
        return withOwner(threadId, false, (id) => computer.close(id));
      }),
      control: Effect.fn("YokaiComputerService.control")(function (threadId, yokaiId, action) {
        const run = (id: string): Effect.Effect<Schema.Json, Computer.YokaiComputerError> => {
          switch (action.kind) {
            case "open":
              return computer.open(id).pipe(Effect.as(null));
            case "open-browser":
              return computer.openBrowser(id).pipe(Effect.as(null));
            case "close":
              return computer.close(id).pipe(Effect.as(null));
            default:
              return computer.perform(id, action);
          }
        };
        return withOwner(
          threadId,
          action.kind !== "close",
          run,
          action.kind === "open-browser",
          yokaiId,
        );
      }),
    });
  }),
);
