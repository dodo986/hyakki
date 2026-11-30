const savedProfiles = new WeakMap<object, Map<string, object>>();

export function rememberYokaiSave<T extends object>(environmentId: string, previous: T, saved: T) {
  const entries = savedProfiles.get(previous) ?? new Map<string, object>();
  entries.set(environmentId, saved);
  savedProfiles.set(previous, entries);
}

export function resolveYokaiProfile<T extends object>(environmentId: string, current: T): T {
  return (savedProfiles.get(current)?.get(environmentId) as T | undefined) ?? current;
}
