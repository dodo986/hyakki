import type { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";

type Target = { environmentId: EnvironmentId; yokaiId: string; threadId: ThreadId };

export function YokaiUsage({ target }: { target: Target }) {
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
        <Text className="text-base font-hyakki-medium text-foreground">{gt("Usage")}</Text>
      </Pressable>
      {open ? <UsageContent target={target} /> : null}
    </View>
  );
}

function UsageContent({ target }: { target: Target }) {
  const gt = useGT();
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiUsage({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId, threadId: target.threadId },
    }),
  );
  const usage = query.data;
  return (
    <View className="gap-2">
      {query.isPending && !usage ? (
        <Text className="text-sm text-foreground-muted">{gt("Loading usage…")}</Text>
      ) : null}
      {query.error ? (
        <>
          <Text className="text-sm text-foreground-muted">{query.error}</Text>
          <Pressable accessibilityRole="button" onPress={query.refresh}>
            <Text className="text-sm text-foreground">{gt("Retry")}</Text>
          </Pressable>
        </>
      ) : null}
      {usage && usage.measuredTurns === 0 ? (
        <Text className="text-sm text-foreground-muted">{gt("No recorded usage yet.")}</Text>
      ) : null}
      {usage && usage.measuredTurns > 0 ? (
        <>
          <Text className="text-sm text-foreground">
            {gt("Input tokens")}:{" "}
            {usage.inputTokens === null ? gt("Unavailable") : usage.inputTokens.toLocaleString()}
          </Text>
          <Text className="text-sm text-foreground">
            {gt("Output tokens")}:{" "}
            {usage.outputTokens === null ? gt("Unavailable") : usage.outputTokens.toLocaleString()}
          </Text>
          <Text className="text-xs text-foreground-muted">
            {gt("Recorded for this conversation’s main agent.")}
          </Text>
        </>
      ) : null}
      {usage && usage.incompleteTurns > 0 ? (
        <Text className="text-xs text-foreground-muted">
          {gt("Some turns did not report complete usage; totals may be lower than actual usage.")}
        </Text>
      ) : null}
      {usage && usage.turnsWithSubagents > 0 ? (
        <Text className="text-xs text-foreground-muted">
          {gt("Subagent usage is not included.")}
        </Text>
      ) : null}
    </View>
  );
}
