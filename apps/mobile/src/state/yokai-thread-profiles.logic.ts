import type { EnvironmentId, ServerConfig, ThreadId } from "@hyakki/contracts";

export type YokaiThreadProfile = {
  readonly id?: string;
  readonly name: string;
  readonly role: string;
  readonly chatColor?: string | null;
};
export const yokaiThreadKey = (environmentId: EnvironmentId, threadId: ThreadId) =>
  JSON.stringify([environmentId, threadId]);

export function yokaisNeedingSetup<T extends { readonly threadId: ThreadId | null }>(
  profiles: ReadonlyArray<T>,
  loadedThreadIds?: ReadonlySet<ThreadId>,
) {
  const counts = new Map<ThreadId, number>();
  for (const profile of profiles) {
    if (profile.threadId) counts.set(profile.threadId, (counts.get(profile.threadId) ?? 0) + 1);
  }
  return profiles.filter(
    (profile) =>
      profile.threadId === null ||
      (counts.get(profile.threadId) ?? 0) > 1 ||
      (loadedThreadIds !== undefined && !loadedThreadIds.has(profile.threadId)),
  );
}

export function yokaiHistoryFilters(
  configs: ReadonlyMap<
    EnvironmentId,
    {
      readonly settings: Pick<ServerConfig["settings"], "yokais">;
      readonly environment: {
        readonly capabilities: Pick<
          ServerConfig["environment"]["capabilities"],
          "shellOlderSettledThreadFilter"
        >;
      };
    }
  >,
  mode: "include" | "exclude",
) {
  const filters = new Map<
    EnvironmentId,
    { mode: "include" | "exclude"; threadIds: ReadonlyArray<ThreadId> }
  >();
  const unsupported = new Set<EnvironmentId>();
  for (const [environmentId, config] of configs) {
    const threadIds = [
      ...new Set(
        config.settings.yokais.flatMap((profile) => (profile.threadId ? [profile.threadId] : [])),
      ),
    ].sort();
    if (config.environment.capabilities.shellOlderSettledThreadFilter === true)
      filters.set(environmentId, { mode, threadIds });
    else if (threadIds.length > 0) unsupported.add(environmentId);
  }
  return { filters, unsupported };
}

export function yokaiThreadProfiles(
  configs: ReadonlyMap<EnvironmentId, Pick<ServerConfig, "settings">>,
) {
  const next = new Map<string, YokaiThreadProfile>();
  const ambiguous = new Set<string>();
  for (const [environmentId, config] of configs) {
    for (const profile of config.settings.yokais) {
      if (profile.threadId === null) continue;
      const key = yokaiThreadKey(environmentId, profile.threadId);
      if (next.has(key)) ambiguous.add(key);
      next.set(
        key,
        ambiguous.has(key)
          ? { name: "", role: "" }
          : {
              id: profile.id,
              name: profile.name,
              role: profile.role,
              ...(profile.chatColor ? { chatColor: profile.chatColor } : {}),
            },
      );
    }
  }
  return next;
}
