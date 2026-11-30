import type { EnvironmentId, OniTeamSummary, OniTeamMessage } from "@hyakki/contracts";
import * as Redacted from "effect/Redacted";
import { T, useGT } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";
import { useClientSettings } from "../../hooks/useSettings";
import { serverEnvironment } from "../../state/server";
import { formatDateTimeTimestamp } from "../../timestampFormat";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

export function OniTeamMessages({
  environmentId,
  defaultOpen = false,
}: {
  environmentId: EnvironmentId;
  defaultOpen?: boolean;
}) {
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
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
    setBusy(false);
    if (result._tag === "Success") {
      setTeams(result.value.teams ?? []);
    } else
      setError(
        gt(
          "Could not open Oni. Make sure Oni and its message helper are installed and running on this environment.",
        ),
      );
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
      return true;
    }
    setMessages(null);
    setError(gt("Could not read team messages. Connect again with a new access code."));
    return false;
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
    setBusy(false);
    setError(null);
  };
  return (
    <section
      className="mt-10 border-t border-border pt-6"
      aria-labelledby="oni-team-messages-title"
    >
      <details className="group" open={defaultOpen}>
        <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRightIcon className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
          <span id="oni-team-messages-title">
            <T>Oni team messages</T>
          </span>
        </summary>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            <T>Read messages shared by your Oni teams separately from Yokai conversations.</T>
          </p>
          {messages !== null ? (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void stop()}>
              <T>Disconnect</T>
            </Button>
          ) : null}
        </div>
        {messages === null ? (
          <div className="mt-4 max-w-xl space-y-4 rounded-lg border border-border p-4">
            <p className="text-sm text-muted-foreground">
              <T>
                In Oni, open a team’s settings and create an access code under Share messages. The
                code works once and expires after five minutes.
              </T>
            </p>
            {teams === null ? (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void loadTeams()}>
                <T>Find teams</T>
              </Button>
            ) : teams.length === 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  <T>No Oni teams found.</T>
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void loadTeams()}
                >
                  <T>Refresh</T>
                </Button>
              </div>
            ) : (
              <>
                <div className="grid gap-2">
                  <Label>
                    <T>Team</T>
                  </Label>
                  <Select value={teamId} onValueChange={setTeamId}>
                    <SelectTrigger aria-label={gt("Team")}>
                      <SelectValue>{team?.name}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {teams.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="oni-access-code">
                    <T>Access code</T>
                  </Label>
                  <Input
                    id="oni-access-code"
                    type="password"
                    autoComplete="off"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  disabled={busy || !teamId || !code.trim()}
                  onClick={() => void start()}
                >
                  <T>Connect</T>
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{team?.name}</p>
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  setError(null);
                  void loadMessages().finally(() => setBusy(false));
                }}
              >
                <T>Refresh</T>
              </Button>
            </div>
            {messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                <T>No team messages yet.</T>
              </p>
            ) : (
              <ol className="space-y-2">
                {messages.map((message) => (
                  <li key={message.id} className="rounded-lg border border-border p-3">
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>{message.from || message.member || message.kind}</span>
                      <time dateTime={message.created}>
                        {formatDateTimeTimestamp(message.created, timestampFormat)}
                      </time>
                    </div>
                    {message.title ? (
                      <p className="mt-2 text-sm font-medium">{message.title}</p>
                    ) : null}
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.body}</p>
                  </li>
                ))}
              </ol>
            )}
            {before ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void loadMessages(before).finally(() => setBusy(false));
                }}
              >
                <T>Load older messages</T>
              </Button>
            ) : null}
          </div>
        )}
        {error ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </details>
    </section>
  );
}
