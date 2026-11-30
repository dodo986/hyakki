import { YokaiUsageError, type ThreadId, type YokaiUsageSummary } from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Usage from "../persistence/YokaiConversationUsage.ts";
import * as ServerSettings from "../serverSettings.ts";

export class YokaiUsageService extends Context.Service<
  YokaiUsageService,
  {
    readonly summary: (input: {
      yokaiId: string;
      threadId: ThreadId;
    }) => Effect.Effect<YokaiUsageSummary, YokaiUsageError>;
  }
>()("hyakki/yokai/YokaiUsageService") {}

export const layer = Layer.effect(
  YokaiUsageService,
  Effect.gen(function* () {
    const usage = yield* Usage.YokaiConversationUsage;
    const settings = yield* ServerSettings.ServerSettingsService;
    return YokaiUsageService.of({
      summary: Effect.fn("YokaiUsageService.summary")(function (input) {
        return settings
          .withSettingsSnapshot((snapshot) => {
            const profile = snapshot.yokais.find((item) => item.id === input.yokaiId);
            if (!profile?.threadId)
              return Effect.fail(new YokaiUsageError({ reason: "not-found" }));
            if (profile.threadId !== input.threadId)
              return Effect.fail(new YokaiUsageError({ reason: "changed" }));
            if (snapshot.yokais.filter((item) => item.threadId === profile.threadId).length !== 1)
              return Effect.fail(new YokaiUsageError({ reason: "ambiguous" }));
            return usage.summary(profile.threadId).pipe(
              Effect.map((result) => ({ ...result, threadId: input.threadId })),
              Effect.mapError(() => new YokaiUsageError({ reason: "storage" })),
            );
          })
          .pipe(
            Effect.mapError((error) =>
              error._tag === "ServerSettingsError"
                ? new YokaiUsageError({ reason: "storage" })
                : error,
            ),
          );
      }),
    });
  }),
);
