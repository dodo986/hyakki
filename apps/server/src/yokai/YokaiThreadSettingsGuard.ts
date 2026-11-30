import type { ThreadId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import type * as ServerSettings from "../serverSettings.ts";

export function withYokaiThreadBinding<A, E, R, F>(
  settings: ServerSettings.ServerSettingsService["Service"],
  threadId: ThreadId,
  yokaiId: string,
  dispatch: Effect.Effect<A, E, R>,
  reject: () => F,
) {
  return settings.withSettingsSnapshot((snapshot): Effect.Effect<A, E | F, R> => {
    const owners = snapshot.yokais.filter((profile) => profile.threadId === threadId);
    return owners.length === 1 && owners[0]?.id === yokaiId ? dispatch : Effect.fail(reject());
  });
}
