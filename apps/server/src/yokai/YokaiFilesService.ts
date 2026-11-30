import {
  YokaiFilesError,
  type ThreadId,
  type YokaiFileCursor,
  type YokaiFilesPage,
} from "@hyakki/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Files from "../persistence/YokaiConversationFiles.ts";
import * as ServerSettings from "../serverSettings.ts";

export class YokaiFilesService extends Context.Service<
  YokaiFilesService,
  {
    readonly page: (input: {
      yokaiId: string;
      threadId: ThreadId;
      before?: YokaiFileCursor;
    }) => Effect.Effect<YokaiFilesPage, YokaiFilesError>;
  }
>()("hyakki/yokai/YokaiFilesService") {}

export const layer = Layer.effect(
  YokaiFilesService,
  Effect.gen(function* () {
    const files = yield* Files.YokaiConversationFiles;
    const settings = yield* ServerSettings.ServerSettingsService;
    return YokaiFilesService.of({
      page: Effect.fn("YokaiFilesService.page")(function (input) {
        return settings
          .withSettingsSnapshot((snapshot) => {
            const profile = snapshot.yokais.find((item) => item.id === input.yokaiId);
            if (!profile?.threadId)
              return Effect.fail(new YokaiFilesError({ reason: "not-found" }));
            if (profile.threadId !== input.threadId)
              return Effect.fail(new YokaiFilesError({ reason: "changed" }));
            if (snapshot.yokais.filter((item) => item.threadId === profile.threadId).length !== 1)
              return Effect.fail(new YokaiFilesError({ reason: "ambiguous" }));
            return Effect.all({
              page: files.page({
                threadId: profile.threadId,
                ...(input.before ? { before: input.before } : {}),
                limit: 50,
              }),
              summary: input.before ? Effect.undefined : files.summary(profile.threadId),
            }).pipe(
              Effect.map(({ page, summary }) => ({
                ...page,
                threadId: input.threadId,
                ...(summary ? { summary } : {}),
              })),
              Effect.mapError(() => new YokaiFilesError({ reason: "storage" })),
            );
          })
          .pipe(
            Effect.mapError((error) =>
              error._tag === "ServerSettingsError"
                ? new YokaiFilesError({ reason: "storage" })
                : error,
            ),
          );
      }),
    });
  }),
);
