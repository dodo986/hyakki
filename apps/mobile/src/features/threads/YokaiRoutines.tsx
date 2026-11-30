import type {
  EnvironmentId,
  ModelSelection,
  ProjectId,
  RuntimeMode,
  ThreadId,
} from "@hyakki/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { openSettings } from "../settings/settings-navigation";
import { createDraft, editDraft, moveDraftToThread } from "../settings/scheduledTaskDraft";
import { startScheduledTaskEditor } from "../settings/scheduled-task-editor-state";
import { useEnvironments } from "../../state/environments";

type Props = {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  threadId: ThreadId;
  modelSelection: ModelSelection | null;
  runtimeMode: RuntimeMode;
  leave: (action: () => void) => void;
};

export function YokaiRoutines({
  environmentId,
  projectId,
  threadId,
  modelSelection,
  runtimeMode,
  leave,
}: Props) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-11 justify-center"
      >
        <Text className="text-base font-hyakki-medium text-foreground">{gt("Routines")}</Text>
      </Pressable>
      {open ? (
        <RoutineList
          environmentId={environmentId}
          projectId={projectId}
          threadId={threadId}
          modelSelection={modelSelection}
          runtimeMode={runtimeMode}
          leave={leave}
        />
      ) : null}
    </View>
  );
}

function RoutineList({
  environmentId,
  projectId,
  threadId,
  modelSelection,
  runtimeMode,
  leave,
}: Props) {
  const gt = useGT();
  const navigation = useNavigation();
  const { environments } = useEnvironments();
  const environmentLabel =
    environments.find((item) => item.environmentId === environmentId)?.label ??
    String(environmentId);
  const canSchedule = useAtomValue(
    serverEnvironment.upsertScheduledTask.permissionAtom(environmentId),
  );
  const query = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
  );
  const routines = query.data?.tasks.filter(
    (task) => task.threadId === threadId && task.projectId === projectId,
  );
  return (
    <View className="gap-2">
      {query.isPending && !query.data ? (
        <Text className="text-sm text-foreground-muted">{gt("Loading routines…")}</Text>
      ) : null}
      {query.error ? <Text className="text-sm text-foreground-muted">{query.error}</Text> : null}
      {query.isSuccess && routines?.length === 0 ? (
        <Text className="text-sm text-foreground-muted">{gt("No routines yet.")}</Text>
      ) : null}
      {routines?.map((task) => (
        <Pressable
          key={task.id}
          accessibilityRole="button"
          onPress={() =>
            leave(() => {
              startScheduledTaskEditor({ environmentId, environmentLabel, draft: editDraft(task) });
              openSettings(navigation, "SettingsScheduledTaskEdit");
            })
          }
          className="rounded-xl bg-card p-3"
        >
          <Text className="text-sm font-hyakki-medium text-foreground">{task.title}</Text>
          {!task.enabled ? (
            <Text className="text-xs text-foreground-muted">{gt("Paused")}</Text>
          ) : null}
        </Pressable>
      ))}
      <Button
        label={gt("Create routine")}
        tone="secondary"
        disabled={!canSchedule}
        onPress={() =>
          leave(() => {
            const draft = moveDraftToThread(createDraft(projectId, modelSelection), {
              id: threadId,
              projectId,
            });
            startScheduledTaskEditor({
              environmentId,
              environmentLabel,
              draft: { ...draft, workspace: "root", runtimeMode },
            });
            openSettings(navigation, "SettingsScheduledTaskNew");
          })
        }
      />
    </View>
  );
}
