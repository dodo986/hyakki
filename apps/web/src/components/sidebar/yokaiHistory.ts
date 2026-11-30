import type { OlderSettledScope } from "@hyakki/client-runtime/state/threads";
import type { EnvironmentId, ThreadId } from "@hyakki/contracts";

export const yokaiThreadKey = (environmentId: EnvironmentId, threadId: ThreadId) =>
  JSON.stringify([environmentId, threadId]);

export function excludeYokaisFromHistory(
  scopes: ReadonlyArray<OlderSettledScope>,
  configs: ReadonlyMap<
    EnvironmentId,
    {
      readonly environment: {
        readonly capabilities: { readonly shellOlderSettledThreadFilter?: boolean | undefined };
      };
      readonly settings: { readonly yokais: ReadonlyArray<{ readonly threadId: ThreadId | null }> };
    }
  >,
): ReadonlyArray<OlderSettledScope> {
  return scopes.map((scope) => {
    const config = configs.get(scope.environmentId);
    if (config?.environment.capabilities.shellOlderSettledThreadFilter !== true) return scope;
    const threadIds = [
      ...new Set(
        config.settings.yokais.flatMap((yokai) => (yokai.threadId ? [yokai.threadId] : [])),
      ),
    ];
    return threadIds.length === 0
      ? scope
      : { ...scope, threadFilter: { mode: "exclude", threadIds } };
  });
}
