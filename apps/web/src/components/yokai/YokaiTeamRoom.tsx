import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@hyakki/client-runtime/environment";
import type {
  EnvironmentId,
  YokaiProfile,
  YokaiTeam,
  YokaiTeamDocument,
  YokaiTeamRoomMessage,
} from "@hyakki/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  FolderIcon,
  SendIcon,
  UserIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { isElectron } from "../../env";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useClientSettings } from "../../hooks/useSettings";
import { formatBytes } from "../../lib/formatBytes";
import { useQuietThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatDateTimeTimestamp, formatDayAwareTimestamp } from "../../timestampFormat";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { Textarea } from "../ui/textarea";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { useOpenYokaiConversation } from "./useOpenYokaiConversation";
import { YokaiAvatar } from "./YokaiAvatar";

const PINNED_DISTANCE_PX = 96;

export function YokaiTeamRoomPage({
  environmentId,
  team,
  yokais,
  connected,
}: {
  environmentId: EnvironmentId | null;
  team: YokaiTeam | undefined;
  yokais: ReadonlyArray<YokaiProfile>;
  connected: boolean;
}) {
  return (
    <SidebarInset>
      <WorkspacePageHeader electron={isElectron}>
        <Button variant="ghost" size="sm" render={<Link to="/yokais" search={{ view: "teams" }} />}>
          <ArrowLeftIcon />
          <T>Teams</T>
        </Button>
        <h1 className="min-w-0 truncate text-sm font-medium">{team?.name}</h1>
      </WorkspacePageHeader>
      {environmentId === null || team === undefined ? (
        <main className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
          {environmentId === null ? (
            <T>Connect an environment to open this team.</T>
          ) : (
            <T>This team no longer exists.</T>
          )}
        </main>
      ) : (
        <TeamRoom
          key={`${environmentId}:${team.id}`}
          environmentId={environmentId}
          team={team}
          yokais={yokais}
          connected={connected}
        />
      )}
    </SidebarInset>
  );
}

function TeamRoom({
  environmentId,
  team,
  yokais,
  connected,
}: {
  environmentId: EnvironmentId;
  team: YokaiTeam;
  yokais: ReadonlyArray<YokaiProfile>;
  connected: boolean;
}) {
  const gt = useGT();
  const room = useEnvironmentQuery(
    serverEnvironment.yokaiTeamRoom({ environmentId, input: { teamId: team.id } }),
    useMessages(),
  );
  const members = team.memberIds.flatMap((id) => yokais.find((profile) => profile.id === id) ?? []);
  const [showDocuments, setShowDocuments] = useState(false);
  const pinned = useRef(true);
  const messages = room.data?.messages ?? [];
  const lastId = messages.at(-1)?.id;
  return (
    <div className="flex min-h-0 flex-1">
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-border px-4 py-3 sm:px-6">
          {team.purpose ? (
            <p className="line-clamp-2 text-sm text-muted-foreground">{team.purpose}</p>
          ) : null}
          <div className="mt-2 flex items-center gap-2">
            <ul aria-label={gt("Members")} className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
              {members.map((profile) => (
                <TeamMember key={profile.id} environmentId={environmentId} profile={profile} />
              ))}
            </ul>
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              aria-expanded={showDocuments}
              onClick={() => setShowDocuments((shown) => !shown)}
            >
              <FolderIcon />
              <T>Documents</T>
            </Button>
          </div>
          {members.length === 0 ? (
            <p className="mt-1 text-sm text-muted-foreground">
              <T>This team has no members. Add Yokais to it on the Teams page.</T>
            </p>
          ) : null}
        </div>
        <div
          className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6"
          onScroll={(event) => {
            const node = event.currentTarget;
            pinned.current =
              node.scrollHeight - node.scrollTop - node.clientHeight < PINNED_DISTANCE_PX;
          }}
        >
          {room.error ? (
            <p role="alert" className="text-sm text-destructive">
              {room.error}
            </p>
          ) : room.data === null ? (
            <p className="text-sm text-muted-foreground">
              <T>Loading the room…</T>
            </p>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <p className="font-medium">
                <T>No messages yet</T>
              </p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                <T>
                  Give the team a goal. Every member reads it, they discuss a plan here, and they
                  keep shared notes in the team's documents.
                </T>
              </p>
            </div>
          ) : (
            <ol className="mx-auto flex max-w-3xl flex-col gap-4">
              {messages.map((message) => (
                <li
                  key={message.id}
                  ref={
                    message.id === lastId
                      ? (node) => {
                          if (node && pinned.current) node.scrollIntoView({ block: "end" });
                        }
                      : undefined
                  }
                >
                  <RoomMessage
                    environmentId={environmentId}
                    folder={room.data?.folder}
                    message={message}
                    author={yokais.find((profile) => profile.id === message.authorYokaiId)}
                  />
                </li>
              ))}
            </ol>
          )}
        </div>
        <Composer
          environmentId={environmentId}
          teamId={team.id}
          disabled={!connected || members.length === 0}
          onSent={() => {
            pinned.current = true;
          }}
        />
      </main>
      <aside
        aria-label={gt("Shared documents")}
        className={`${showDocuments ? "flex" : "hidden"} w-72 shrink-0 flex-col border-s border-border lg:flex`}
      >
        <Documents folder={room.data?.folder ?? null} documents={room.data?.documents ?? []} />
      </aside>
    </div>
  );
}

function TeamMember({
  environmentId,
  profile,
}: {
  environmentId: EnvironmentId;
  profile: YokaiProfile;
}) {
  const gt = useGT();
  const conversation = useOpenYokaiConversation();
  const shell = useQuietThreadShell(
    profile.threadId ? scopeThreadRef(environmentId, profile.threadId) : null,
  );
  const status = !profile.threadId
    ? null
    : shell?.hasPendingApprovals || shell?.hasPendingUserInput
      ? gt("Needs your attention")
      : shell?.runtime?.status === "running"
        ? gt("Working")
        : gt("Idle");
  return (
    <li className="flex shrink-0 items-center gap-2 rounded-full border border-border py-1 ps-1 pe-3">
      <YokaiAvatar color={profile.chatColor ?? null} />
      <span className="min-w-0">
        <span className="block max-w-40 truncate text-sm font-medium">{profile.name}</span>
        {status === null ? (
          <Button
            variant="link"
            size="micro"
            disabled={conversation.busy}
            onClick={() => void conversation.open(environmentId, profile)}
          >
            <T>No conversation yet. Start it</T>
          </Button>
        ) : (
          <span
            className={`block text-xs ${shell?.runtime?.status === "running" ? "text-success-foreground" : "text-muted-foreground"}`}
          >
            {status}
          </span>
        )}
      </span>
    </li>
  );
}

function RoomMessage({
  environmentId,
  folder,
  message,
  author,
}: {
  environmentId: EnvironmentId;
  folder: string | undefined;
  message: YokaiTeamRoomMessage;
  author: YokaiProfile | undefined;
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (message.notice)
    return (
      <p className="text-center text-xs text-muted-foreground" role="status">
        {message.text}
      </p>
    );
  return (
    <article className="flex gap-3">
      {message.authorYokaiId === null ? (
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
        >
          <UserIcon className="size-4" />
        </span>
      ) : (
        <YokaiAvatar color={author?.chatColor ?? null} />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium">
            {message.authorYokaiId === null ? <T>You</T> : message.authorName}
          </span>
          <time
            dateTime={message.createdAt}
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            {formatDayAwareTimestamp(message.createdAt, timestampFormat)}
          </time>
        </p>
        <ChatMarkdown
          text={message.text}
          cwd={folder}
          environmentId={environmentId}
          parseRawHtml={false}
          className="mt-0.5 text-sm"
        />
      </div>
    </article>
  );
}

function Composer({
  environmentId,
  teamId,
  disabled,
  onSent,
}: {
  environmentId: EnvironmentId;
  teamId: YokaiTeam["id"];
  disabled: boolean;
  onSent: () => void;
}) {
  const gt = useGT();
  const post = useAtomCommand(serverEnvironment.postYokaiTeamRoom);
  const permitted = useAtomValue(serverEnvironment.postYokaiTeamRoom.permissionAtom(environmentId));
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const blocked = disabled || !permitted;
  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending || blocked) return;
    setSending(true);
    const result = await post({ environmentId, input: { teamId, text: trimmed } });
    setSending(false);
    if (result._tag === "Success") {
      setText("");
      onSent();
    }
  };
  return (
    <form
      className="border-t border-border px-4 py-3 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        <Textarea
          aria-label={gt("Message the team")}
          placeholder={
            permitted ? gt("Message the team") : gt("This connection cannot post in the room")
          }
          rows={2}
          maxLength={20000}
          value={text}
          disabled={blocked}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void send();
          }}
        />
        <Button
          type="submit"
          size="icon"
          aria-label={gt("Send")}
          disabled={blocked || sending || !text.trim()}
        >
          <SendIcon />
        </Button>
      </div>
    </form>
  );
}

function Documents({
  folder,
  documents,
}: {
  folder: string | null;
  documents: ReadonlyArray<YokaiTeamDocument>;
}) {
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium">
          <T>Shared documents</T>
        </h2>
        {folder ? (
          <div className="mt-1 flex items-center gap-1">
            <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
              {folder}
            </p>
            <Button
              variant="ghost-muted"
              size="icon-micro"
              aria-label={isCopied ? gt("Copied") : gt("Copy folder path")}
              onClick={() => copyToClipboard(folder, undefined)}
            >
              {isCopied ? <CheckIcon /> : <CopyIcon />}
            </Button>
          </div>
        ) : null}
      </div>
      {documents.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          <T>No documents yet. Members keep plans and notes here.</T>
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto py-1">
          {documents.map((document) => (
            <li key={document.path} className="flex gap-2 px-4 py-1.5">
              <FileTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block truncate font-mono text-xs">{document.path}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatBytes(document.sizeBytes)}
                  {document.modifiedAt
                    ? ` · ${formatDateTimeTimestamp(document.modifiedAt, timestampFormat)}`
                    : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
