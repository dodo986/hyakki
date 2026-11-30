import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, OniTeamMessage, OniTeamSummary } from "@hyakki/contracts";
import { useNavigation } from "@react-navigation/native";
import * as Redacted from "effect/Redacted";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

export function OniTeamMessagesScreen() {
  const gt = useGT();
  const navigation = useNavigation();
  const configs = useAtomValue(environmentServerConfigsAtom);
  const environments = [...configs].filter(
    ([, config]) => config.environment.capabilities.yokaiOniMessages === true,
  );
  const [selected, setSelected] = useState<EnvironmentId | null>(null);
  const environmentId = selected ?? (environments.length === 1 ? environments[0]![0] : null);
  return (
    <View className="flex-1 bg-sheet">
      <SheetHeader title={gt("Oni team messages")} onClose={() => navigation.goBack()} />
      <ScrollView
        contentContainerClassName="gap-4 px-5 pb-10 pt-4"
        keyboardShouldPersistTaps="handled"
      >
        {environmentId ? (
          <OniMessagesForEnvironment
            key={environmentId}
            environmentId={environmentId}
            onChooseEnvironment={environments.length > 1 ? () => setSelected(null) : undefined}
          />
        ) : (
          <>
            <Text className="text-sm text-foreground-muted">
              {gt("Choose an environment to see its Oni teams.")}
            </Text>
            {environments.map(([id, config]) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                className="min-h-12 justify-center rounded-xl bg-card px-4"
                onPress={() => setSelected(id)}
              >
                <Text className="text-base text-foreground">{config.environment.label || id}</Text>
              </Pressable>
            ))}
            {environments.length === 0 ? (
              <Text className="text-sm text-foreground-muted">
                {gt("No environment supports Oni team messages.")}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

export function OniMessagesForEnvironment({
  environmentId,
  onChooseEnvironment,
}: {
  environmentId: EnvironmentId;
  onChooseEnvironment?: () => void;
}) {
  const gt = useGT();
  const allowed = useAtomValue(serverEnvironment.oniConnect.permissionAtom(environmentId));
  const listTeams = useAtomCommand(serverEnvironment.oniTeams, {
    reportFailure: false,
    reportDefect: false,
  });
  const connect = useAtomCommand(serverEnvironment.oniConnect, {
    reportFailure: false,
    reportDefect: false,
  });
  const read = useAtomCommand(serverEnvironment.oniMessages, {
    reportFailure: false,
    reportDefect: false,
  });
  const disconnect = useAtomCommand(serverEnvironment.oniDisconnect, {
    reportFailure: false,
    reportDefect: false,
  });
  const [teams, setTeams] = useState<readonly OniTeamSummary[] | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [messages, setMessages] = useState<readonly OniTeamMessage[] | null>(null);
  const [before, setBefore] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const team = teams?.find((item) => item.id === teamId);
  const loadTeams = async () => {
    setBusy(true);
    setError(null);
    const result = await listTeams({ environmentId, input: {} });
    if (result._tag === "Success") setTeams(result.value.teams);
    else
      setError(
        gt(
          "Could not open Oni. Make sure Oni and its message helper are installed and running on this environment.",
        ),
      );
    setBusy(false);
  };
  const loadMessages = async (cursor?: string) => {
    const result = await read({
      environmentId,
      input: { ...(cursor ? { before: cursor } : {}), limit: 50 },
    });
    if (result._tag === "Success") {
      setMessages((previous) =>
        cursor
          ? [...(previous ?? []), ...(result.value.messages ?? [])]
          : (result.value.messages ?? []),
      );
      setBefore(result.value.next);
    } else {
      setMessages(null);
      setError(gt("Could not read team messages. Connect again with a new access code."));
    }
  };
  const start = async () => {
    if (!teamId || !code.trim()) return;
    const token = Redacted.make(code.trim());
    setCode("");
    setBusy(true);
    setError(null);
    await disconnect({ environmentId, input: {} });
    const result = await connect({ environmentId, input: { team: teamId, token } });
    if (result._tag === "Success") await loadMessages();
    else
      setError(
        gt("Could not connect. Create a new access code for this team in Oni and try again."),
      );
    setBusy(false);
  };
  const stop = async () => {
    setBusy(true);
    await disconnect({ environmentId, input: {} });
    setMessages(null);
    setBefore(undefined);
    setError(null);
    setBusy(false);
  };
  if (!allowed)
    return (
      <View className="gap-3">
        <Text className="text-sm text-foreground-muted">
          {gt("You do not have permission to view Oni team messages.")}
        </Text>
        {onChooseEnvironment ? (
          <Button label={gt("Change environment")} tone="secondary" onPress={onChooseEnvironment} />
        ) : null}
      </View>
    );
  return (
    <View className="gap-4">
      {onChooseEnvironment ? (
        <Button
          label={gt("Change environment")}
          tone="secondary"
          disabled={busy}
          onPress={() => void stop().then(onChooseEnvironment)}
        />
      ) : null}
      <Text className="text-sm text-foreground-muted">
        {gt("Read messages shared by your Oni teams separately from Yokai conversations.")}
      </Text>
      {messages === null ? (
        <>
          <Text className="text-sm text-foreground-muted">
            {gt(
              "In Oni, open a team’s settings and create an access code under Share messages. The code works once and expires after five minutes.",
            )}
          </Text>
          {teams === null ? (
            <Button
              label={gt("Find teams")}
              tone="secondary"
              disabled={busy}
              onPress={() => void loadTeams()}
            />
          ) : (
            <>
              {teams.length === 0 ? (
                <View className="gap-2">
                  <Text className="text-sm text-foreground-muted">{gt("No Oni teams found.")}</Text>
                  <Button
                    label={gt("Refresh")}
                    tone="secondary"
                    disabled={busy}
                    onPress={() => void loadTeams()}
                  />
                </View>
              ) : (
                <>
                  <Text className="text-sm font-hyakki-medium text-foreground">{gt("Team")}</Text>
                  {teams.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: teamId === item.id }}
                      className={`min-h-12 justify-center rounded-xl px-4 ${teamId === item.id ? "border border-primary bg-primary/10" : "border border-transparent bg-card"}`}
                      onPress={() => setTeamId(item.id)}
                    >
                      <Text className="text-base text-foreground">{item.name}</Text>
                    </Pressable>
                  ))}
                  <Text className="text-sm font-hyakki-medium text-foreground">
                    {gt("Access code")}
                  </Text>
                  <AppTextInput
                    accessibilityLabel={gt("Access code")}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={code}
                    onChangeText={setCode}
                  />
                  <Button
                    label={gt("Connect")}
                    disabled={busy || !teamId || !code.trim()}
                    onPress={() => void start()}
                  />
                </>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <Text className="text-base font-hyakki-medium text-foreground">{team?.name}</Text>
          <View className="flex-row gap-2">
            <Button
              label={gt("Refresh")}
              tone="secondary"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                setError(null);
                void loadMessages().finally(() => setBusy(false));
              }}
            />
            <Button
              label={gt("Disconnect")}
              tone="secondary"
              disabled={busy}
              onPress={() => void stop()}
            />
          </View>
          {messages.length === 0 ? (
            <Text className="text-sm text-foreground-muted">{gt("No team messages yet.")}</Text>
          ) : (
            messages.map((message) => (
              <View key={message.id} className="gap-1 rounded-xl bg-card p-3">
                <Text className="text-xs text-foreground-muted">
                  {message.from || message.member || message.kind} · {message.created}
                </Text>
                {message.title ? (
                  <Text className="text-sm font-hyakki-medium text-foreground">
                    {message.title}
                  </Text>
                ) : null}
                <Text className="text-sm text-foreground">{message.body}</Text>
              </View>
            ))
          )}
          {before ? (
            <Button
              label={gt("Load older messages")}
              tone="secondary"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                void loadMessages(before).finally(() => setBusy(false));
              }}
            />
          ) : null}
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
