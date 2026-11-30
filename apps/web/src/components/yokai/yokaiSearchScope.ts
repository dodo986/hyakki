import type { EnvironmentId, ThreadId } from "@hyakki/contracts";

export function yokaiSearchScope(
  environments: ReadonlyArray<{
    id: EnvironmentId;
    supportsThreadFilter: boolean;
    threads: ReadonlyArray<ThreadId>;
  }>,
) {
  const searchable = environments.filter(
    (entry) => entry.supportsThreadFilter && entry.threads.length > 0,
  );
  return {
    environmentIds: searchable.map((entry) => entry.id),
    threadIdsByEnvironment: Object.fromEntries(
      searchable.map((entry) => [entry.id, entry.threads]),
    ),
    unavailable: environments.some(
      (entry) => !entry.supportsThreadFilter && entry.threads.length > 0,
    ),
  };
}
