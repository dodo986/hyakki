import {
  OniMessagesError,
  type OniConnectInput,
  type OniMessagesInput,
  type OniTeamMessagesResult,
  type OniTeamSummariesResult,
} from "@hyakki/contracts";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { openOniHelper } from "./OniHelper.ts";
import { OniMessageSession } from "./OniMessageSession.ts";

class OniMessages extends Context.Service<
  OniMessages,
  {
    readonly teams: () => Effect.Effect<typeof OniTeamSummariesResult.Type, OniMessagesError>;
    readonly connect: (
      input: typeof OniConnectInput.Type,
    ) => Effect.Effect<typeof OniTeamMessagesResult.Type, OniMessagesError>;
    readonly messages: (
      input: typeof OniMessagesInput.Type,
    ) => Effect.Effect<typeof OniTeamMessagesResult.Type, OniMessagesError>;
    readonly disconnect: () => Effect.Effect<void>;
  }
>()("hyakki/yokai/OniMessages") {}

export const make = Effect.fn("OniMessages.make")(function* () {
  const executable = yield* Config.String("HYAKKI_ONI_MESSAGE_BRIDGE").pipe(
    Config.withDefault("/usr/bin/oni-message-bridge"),
  );
  const session = yield* Effect.acquireRelease(
    Effect.sync(() => new OniMessageSession(() => openOniHelper(executable))),
    (value) => Effect.sync(() => value.close()),
  );
  return OniMessages.of({
    teams: Effect.fn("OniMessages.teams")(() =>
      Effect.tryPromise({
        try: async () => {
          const result = await session.teams();
          return { teams: (result.teams ?? []).map(({ id, name }) => ({ id, name })) };
        },
        catch: () => new OniMessagesError({ operation: "teams" }),
      }),
    ),
    connect: Effect.fn("OniMessages.connect")((input) =>
      Effect.tryPromise({
        try: () => session.connect(input.team, Redacted.value(input.token)),
        catch: () => new OniMessagesError({ operation: "connect" }),
      }),
    ),
    messages: Effect.fn("OniMessages.messages")((input) =>
      Effect.tryPromise({
        try: () => session.messages(input),
        catch: () => new OniMessagesError({ operation: "messages" }),
      }),
    ),
    disconnect: Effect.fn("OniMessages.disconnect")(() => Effect.sync(() => session.close())),
  });
});
