import type { EnvironmentId, ThreadId } from "@hyakki/contracts";
import {
  allWorkflowRunNodes,
  groupWorkflowRuns,
  workflowRunState,
} from "@hyakki/client-runtime/workflows";
import { StackActions, useNavigation } from "@react-navigation/native";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";

export function YokaiWorkflows({
  environmentId,
  threadId,
  leave,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  leave: (action: () => void) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const [open, setOpen] = useState(false);
  const runs = useEnvironmentQuery(
    open
      ? serverEnvironment.workflowRunsAbout({ environmentId, input: { subject: "", threadId } })
      : null,
  );
  const nodes = runs.data
    ? allWorkflowRunNodes(groupWorkflowRuns([], runs.data.runs, runs.data.questions))
    : [];
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-11 justify-center"
      >
        <Text className="text-base font-hyakki-medium text-foreground">{gt("Workflows")}</Text>
      </Pressable>
      {open ? (
        <View className="gap-2">
          <Pressable
            accessibilityRole="button"
            disabled={runs.isPending}
            onPress={runs.refresh}
            className="min-h-11 justify-center self-start"
          >
            <Text className="text-sm font-hyakki-medium text-foreground">{gt("Refresh")}</Text>
          </Pressable>
          {runs.isPending && !runs.data ? (
            <Text className="text-sm text-foreground-muted">{gt("Loading…")}</Text>
          ) : null}
          {runs.error ? <Text className="text-sm text-foreground-muted">{runs.error}</Text> : null}
          {runs.data?.runs.length === 0 ? (
            <Text className="text-sm text-foreground-muted">{gt("No workflow runs yet")}</Text>
          ) : null}
          {nodes.slice(0, 10).map((node) => (
            <Pressable
              key={node.run.runId}
              accessibilityRole="button"
              className="rounded-xl bg-card p-3"
              onPress={() =>
                leave(() =>
                  navigation.dispatch(
                    StackActions.replace("WorkflowRun", { environmentId, runId: node.run.runId }),
                  ),
                )
              }
            >
              <Text className="text-sm font-hyakki-medium text-foreground">
                {node.run.title || node.run.workflow}
              </Text>
              <Text className="text-xs text-foreground-muted">
                {workflowRunState(node, messages).word}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
