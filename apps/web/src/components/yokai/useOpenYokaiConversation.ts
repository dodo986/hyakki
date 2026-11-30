import {
  CommandId,
  AuthOrchestrationOperateScope,
  DEFAULT_PROVIDER_INTERACTION_MODE,
  type EnvironmentId,
  type YokaiProfile,
} from "@hyakki/contracts";
import { resolveProjectSettings } from "@hyakki/shared/projectSettings";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { useGT } from "gt-react";
import { useRef, useState } from "react";

import { newThreadId } from "../../lib/utils";
import { resolveProjectDefaultProviderModelSelection } from "../../providerInstances";
import { readThreadShell, useProjects, useServerConfigs } from "../../state/entities";
import { useEnvironmentProviders } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { orchestrationEnvironment } from "../../state/orchestration";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { refreshArchivedThreadsForEnvironment } from "../../lib/archivedThreadsState";
import { restoreYokaiConversation } from "./restoreYokaiConversation";

type Attempt = {
  environmentId: EnvironmentId;
  profileId: string;
  projectId: YokaiProfile["projectId"];
  threadId: ReturnType<typeof newThreadId>;
  created: boolean;
};
const pendingAttempts = new Map<string, Attempt>();
const activeAttempts = new Set<string>();

async function withCleanup<T>(work: () => Promise<T>, cleanup: () => void): Promise<T> {
  try {
    return await work();
  } finally {
    cleanup();
  }
}

export function useOpenYokaiConversation() {
  const gt = useGT();
  const navigate = useNavigate();
  const projects = useProjects();
  const configs = useServerConfigs();
  const providers = useEnvironmentProviders();
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const createThread = useOrchestrationCommand(threadEnvironment.create);
  const unarchiveThread = useOrchestrationCommand(threadEnvironment.unarchive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const open = async (environmentId: EnvironmentId, requested: YokaiProfile) => {
    if (inFlight.current) return false;
    setError(null);
    const settings = configs.get(environmentId)?.settings;
    const profile = settings?.yokais.find((item) => item.id === requested.id);
    if (!settings || !profile) {
      if (settings) pendingAttempts.delete(JSON.stringify([environmentId, requested.id]));
      setError(gt("This Yokai was removed on another device."));
      return false;
    }
    if (profile.threadId) {
      const threadId = profile.threadId;
      pendingAttempts.delete(JSON.stringify([environmentId, profile.id]));
      const ref = scopeThreadRef(environmentId, profile.threadId);
      if (!readThreadShell(ref)) {
        inFlight.current = true;
        setBusy(true);
        const restored = await withCleanup(
          async () => {
            const outcome = await restoreYokaiConversation({
              threadId,
              loadArchived: async () =>
                (
                  await Effect.runPromise(
                    AtomRegistry.getResult(
                      appAtomRegistry,
                      orchestrationEnvironment.archivedShellSnapshot({ environmentId, input: {} }),
                      { suspendOnWaiting: true },
                    ),
                  )
                ).threads,
              currentThreadId: () =>
                appAtomRegistry
                  .get(serverEnvironment.settingsValueAtom(environmentId))
                  ?.yokais.find((item) => item.id === profile.id)?.threadId,
              unarchive: async () => {
                const result = await unarchiveThread({ environmentId, input: { threadId } });
                if (result._tag !== "Success") return false;
                refreshArchivedThreadsForEnvironment(environmentId);
                return true;
              },
            });
            if (outcome === "changed") {
              setError(
                gt("This Yokai changed on another device. Reopen it to see its conversation."),
              );
              return false;
            }
            if (outcome === "failed") {
              setError(gt("Failed to unarchive thread"));
              return false;
            }
            return true;
          },
          () => {
            inFlight.current = false;
            setBusy(false);
          },
        ).catch(() => {
          setError(gt("The environment request failed."));
          return false;
        });
        if (!restored) return false;
      }
      await navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: profile.threadId },
      });
      return true;
    }
    if (
      !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope) ||
      !appAtomRegistry.get(serverEnvironment.updateSettings.permissionAtom(environmentId))
    ) {
      setError(gt("This connection cannot start a Yokai conversation."));
      return false;
    }
    const project = projects.find(
      (item) => item.environmentId === environmentId && item.id === profile.projectId,
    );
    const availableProviders = providers.get(environmentId);
    if (!project || !availableProviders) {
      setError(gt("This Yokai's project or providers are unavailable."));
      return false;
    }
    const attemptKey = JSON.stringify([environmentId, profile.id]);
    if (activeAttempts.has(attemptKey)) return false;
    activeAttempts.add(attemptKey);
    inFlight.current = true;
    setBusy(true);
    return withCleanup(
      async () => {
        let attempt = pendingAttempts.get(attemptKey) ?? null;
        if (attempt && attempt.projectId !== profile.projectId) {
          pendingAttempts.delete(attemptKey);
          attempt = null;
        }
        if (!attempt?.created) {
          const projectSettings = resolveProjectSettings(settings, project.id, project).settings;
          const selection =
            profile.modelSelection ??
            projectSettings.defaultModelSelection ??
            resolveProjectDefaultProviderModelSelection(availableProviders, settings, project.id);
          if (!selection) {
            setError(
              gt("Choose an available provider in Settings before starting a conversation."),
            );
            return false;
          }
          const threadId = attempt?.threadId ?? newThreadId();
          attempt = {
            environmentId,
            profileId: profile.id,
            projectId: profile.projectId,
            threadId,
            created: false,
          };
          pendingAttempts.set(attemptKey, attempt);
          const created = await createThread({
            environmentId,
            input: {
              threadId,
              commandId: CommandId.make(`yokai:create:${threadId}`),
              projectId: project.id,
              title: gt("Yokai · {name}", { name: profile.name }),
              titleRenamed: true,
              modelSelection: selection,
              runtimeMode: profile.runtimeMode ?? projectSettings.defaultRuntimeMode,
              interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
              branch: null,
              worktreePath: null,
            },
          });
          if (created._tag !== "Success") {
            setError(gt("Could not start this conversation. Try again."));
            return false;
          }
          attempt = { ...attempt, created: true };
          pendingAttempts.set(attemptKey, attempt);
        }
        const threadId = attempt.threadId;
        const saved = await update({
          environmentId,
          input: { patch: { bindYokaiConversation: { id: profile.id, threadId } } },
        });
        if (saved._tag !== "Success") {
          setError(gt("The conversation was created, but could not be linked. Try again."));
          return false;
        }
        const bound = saved.value.yokais.find((item) => item.id === profile.id)?.threadId;
        if (bound !== threadId) {
          pendingAttempts.delete(attemptKey);
          setError(gt("This Yokai changed on another device. Reopen it to see its conversation."));
          return false;
        }
        pendingAttempts.delete(attemptKey);
        await navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
        return true;
      },
      () => {
        activeAttempts.delete(attemptKey);
        inFlight.current = false;
        setBusy(false);
      },
    );
  };
  return { open, busy, error, clearError: () => setError(null) };
}
