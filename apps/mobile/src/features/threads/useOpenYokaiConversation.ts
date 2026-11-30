import {
  AuthOrchestrationOperateScope,
  CommandId,
  DEFAULT_PROVIDER_INTERACTION_MODE,
  ThreadId,
  type EnvironmentId,
  type YokaiProfile,
} from "@hyakki/contracts";
import { resolveProjectSettings } from "@hyakki/shared/projectSettings";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import { useGT } from "gt-react-native";
import { useState } from "react";
import * as Dialog from "../../components/ui/Dialog";
import {
  buildModelOptions,
  resolveDefaultableModelSelection,
  resolveNewTaskModelSelection,
} from "../../lib/modelOptions";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { useProjects } from "../../state/entities";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { readEnvironmentScope } from "../../state/session";
import { environmentThreadShells, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { refreshArchivedThreadsForEnvironment } from "../archive/useArchivedThreadSnapshots";
import { loadArchivedYokaiThreads } from "./loadArchivedYokaiThreads";

const attempts = new Map<
  string,
  { threadId: ThreadId; projectId: YokaiProfile["projectId"]; created: boolean }
>();
const active = new Set<string>();

async function withYokaiBusy<T>(
  key: string,
  setBusy: (value: boolean) => void,
  work: () => Promise<T>,
  onError: () => void,
) {
  active.add(key);
  setBusy(true);
  try {
    return await work();
  } catch {
    onError();
    return undefined;
  } finally {
    active.delete(key);
    setBusy(false);
  }
}

export function useOpenYokaiConversation() {
  const gt = useGT();
  const projects = useProjects();
  const selectDetail = useSelectWorkspaceDetail();
  const create = useAtomCommand(threadEnvironment.create, { reportFailure: false });
  const unarchive = useAtomCommand(threadEnvironment.unarchive, { reportFailure: false });
  const update = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const open = async (environmentId: EnvironmentId, yokaiId: string) => {
    const key = JSON.stringify([environmentId, yokaiId]);
    if (active.has(key)) return;
    const config = appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId);
    const profile = config?.settings.yokais.find((item) => item.id === yokaiId);
    if (!config || !profile) {
      Dialog.alert(gt("This Yokai is unavailable."));
      return;
    }
    if (profile.threadId) {
      attempts.delete(key);
      const threadId = profile.threadId;
      if (
        !appAtomRegistry.get(
          environmentThreadShells.threadShellAtom(scopeThreadRef(environmentId, threadId)),
        )
      ) {
        const ready = await withYokaiBusy(
          key,
          setBusy,
          async () => {
            const archived = await loadArchivedYokaiThreads(environmentId);
            const current = appAtomRegistry
              .get(environmentServerConfigsAtom)
              .get(environmentId)
              ?.settings.yokais.find((item) => item.id === yokaiId);
            if (current?.threadId !== threadId) {
              Dialog.alert(
                gt("This Yokai changed on another device. Reopen it to see its conversation."),
              );
              return false;
            }
            if (archived.some((thread) => thread.id === threadId)) {
              const result = await unarchive({ environmentId, input: { threadId } });
              if (result._tag !== "Success") {
                Dialog.alert(gt("The thread could not be unarchived."));
                return false;
              }
              refreshArchivedThreadsForEnvironment(environmentId);
              if (
                appAtomRegistry
                  .get(environmentServerConfigsAtom)
                  .get(environmentId)
                  ?.settings.yokais.find((item) => item.id === yokaiId)?.threadId !== threadId
              ) {
                Dialog.alert(
                  gt("This Yokai changed on another device. Reopen it to see its conversation."),
                );
                return false;
              }
            }
            return true;
          },
          () => Dialog.alert(gt("The environment request failed.")),
        );
        if (!ready) return;
      }
      selectDetail({
        name: "Thread",
        params: { environmentId: String(environmentId), threadId: String(profile.threadId) },
      });
      return;
    }
    const project = projects.find(
      (item) =>
        item.environmentId === environmentId &&
        item.id === profile.projectId &&
        item.archivedAt === null,
    );
    if (
      !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope) ||
      !appAtomRegistry.get(serverEnvironment.updateSettings.permissionAtom(environmentId))
    ) {
      Dialog.alert(gt("This connection cannot start a Yokai conversation."));
      return;
    }
    if (!project) {
      Dialog.alert(gt("This Yokai's project or providers are unavailable."));
      return;
    }
    await withYokaiBusy(
      key,
      setBusy,
      async () => {
        let attempt = attempts.get(key);
        if (attempt && attempt.projectId !== profile.projectId) {
          attempts.delete(key);
          attempt = undefined;
        }
        if (!attempt?.created) {
          const defaults = resolveProjectSettings(config.settings, project.id, project).settings;
          const chosen = resolveDefaultableModelSelection(
            config,
            profile.modelSelection ?? defaults.defaultModelSelection,
            project.id,
          );
          const modelSelection = resolveNewTaskModelSelection({
            draftSelection: chosen,
            projectDefaultSelection: null,
            stickySelection: null,
            modelOptions: buildModelOptions(config, chosen, undefined, project.id),
          });
          if (!modelSelection) {
            Dialog.alert(
              gt("Choose an available provider in Settings before starting a conversation."),
            );
            return;
          }
          const threadId = attempt?.threadId ?? ThreadId.make(uuidv4());
          attempt = { threadId, projectId: profile.projectId, created: false };
          attempts.set(key, attempt);
          const result = await create({
            environmentId,
            input: {
              threadId,
              commandId: CommandId.make(`yokai:create:${threadId}`),
              projectId: project.id,
              title: gt("Yokai · {name}", { name: profile.name }),
              titleRenamed: true,
              modelSelection,
              runtimeMode: profile.runtimeMode ?? defaults.defaultRuntimeMode,
              interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
              branch: null,
              worktreePath: null,
            },
          });
          if (result._tag !== "Success") {
            Dialog.alert(gt("Could not start this conversation. Try again."));
            return;
          }
          attempt = { ...attempt, created: true };
          attempts.set(key, attempt);
        }
        const result = await update({
          environmentId,
          input: { patch: { bindYokaiConversation: { id: yokaiId, threadId: attempt.threadId } } },
        });
        if (result._tag !== "Success") {
          Dialog.alert(gt("The conversation was created, but could not be linked. Try again."));
          return;
        }
        const bound = result.value.yokais.find((item) => item.id === yokaiId)?.threadId;
        if (bound !== attempt.threadId) {
          attempts.delete(key);
          Dialog.alert(
            gt("This Yokai changed on another device. Reopen it to see its conversation."),
          );
          return;
        }
        attempts.delete(key);
        selectDetail({
          name: "Thread",
          params: { environmentId: String(environmentId), threadId: String(bound) },
        });
      },
      () => Dialog.alert(gt("The environment request failed.")),
    );
  };
  return { open, busy };
}
