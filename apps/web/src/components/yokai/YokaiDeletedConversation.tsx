import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ThreadId } from "@hyakki/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";
import { useState } from "react";

import { useServerConfigs } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { uniqueYokaiForThread } from "./yokaiIdentity";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";

export function YokaiDeletedConversation({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const profile = uniqueYokaiForThread(settings?.yokais, threadId);
  const supported =
    useServerConfigs().get(environmentId)?.environment.capabilities.yokaiConversationUnbind ===
    true;
  const canEdit = useAtomValue(serverEnvironment.updateSettings.permissionAtom(environmentId));
  const update = useAtomCommand(serverEnvironment.updateSettings);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (!profile) return null;
  return (
    <div className="chat-content-lane">
      <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm" role="status">
        <p className="font-medium">
          <T>This Yokai’s conversation is unavailable.</T>
        </p>
        <p className="mt-1 text-muted-foreground">
          <T>
            It may have been deleted or may still be loading. Setting up a new conversation unlinks
            the current one; it does not restore its messages.
          </T>
        </p>
        <p className="mt-2 text-muted-foreground">
          <T>
            Existing routines stay linked to the current conversation. You can change them in
            Scheduled tasks.
          </T>
        </p>
        <Button
          className="mt-2"
          size="sm"
          variant="ghost"
          onClick={() =>
            void navigate({ to: "/settings/scheduled-tasks", search: { environmentId } })
          }
        >
          <T>Scheduled tasks</T>
        </Button>
        {supported ? (
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            disabled={!canEdit || busy}
            onClick={() => {
              setBusy(true);
              setError(false);
              void update({
                environmentId,
                input: { patch: { unbindYokaiConversation: { id: profile.id, threadId } } },
              }).then((result) => {
                setBusy(false);
                if (
                  result._tag === "Success" &&
                  result.value.yokais.some(
                    (item) => item.id === profile.id && item.threadId === null,
                  )
                ) {
                  void navigate({ to: "/yokais" });
                } else setError(true);
              });
            }}
          >
            <T>Set up a new conversation</T>
          </Button>
        ) : (
          <p className="mt-2 text-muted-foreground">
            <T>Update this environment to use Yokais.</T>
          </p>
        )}
        {error ? (
          <p className="mt-2 text-destructive" role="alert">
            <T>Could not save changes. Try again.</T>
          </p>
        ) : null}
      </div>
    </div>
  );
}
