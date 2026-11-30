import type { EnvironmentId } from "@hyakki/contracts";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { appAtomRegistry } from "../../state/atom-registry";
import { orchestrationEnvironment } from "../../state/orchestration";

export async function loadArchivedYokaiThreads(environmentId: EnvironmentId) {
  const snapshot = await Effect.runPromise(
    AtomRegistry.getResult(
      appAtomRegistry,
      orchestrationEnvironment.archivedShellSnapshot({ environmentId, input: {} }),
      { suspendOnWaiting: true },
    ),
  );
  return snapshot.threads;
}
