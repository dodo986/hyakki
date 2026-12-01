import { useLocation, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import * as DateTime from "effect/DateTime";
import { T, useGT } from "gt-react";
import { GhostIcon, MessagesSquareIcon, PlusIcon, SettingsIcon, UsersIcon } from "lucide-react";
import type { EnvironmentId, YokaiProfile } from "@hyakki/contracts";
import { scopeThreadRef, scopedThreadKey } from "@hyakki/client-runtime/environment";
import { threadSearchMatchKey } from "@hyakki/client-runtime/state/thread-search";
import {
  findSearchTokenRanges,
  foldSearchQuery,
  splitSearchText,
} from "@hyakki/shared/paletteSearch";

import { isElectron } from "../../env";
import { useShownThreadRouteTarget } from "../../hooks/useShownThreadRouteTarget";
import { useConnectedEnvironmentIds, useEnvironments } from "../../state/environments";
import { useThreadSearch } from "../../state/queries";
import { findForMessageMatch, openThreadFindOnQuery } from "../chat/threadFindStore";
import { useQuietThreadShells, useServerConfigs } from "../../state/entities";
import type { EnvironmentThreadShell } from "@hyakki/client-runtime/state/models";
import { useClientSettings } from "../../hooks/useSettings";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { hasUnseenCompletion } from "../Sidebar.logic";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarChromeFooter, SidebarChromeHeader } from "../sidebar/SidebarChrome";
import { SidebarContent, useSidebar } from "../ui/sidebar";
import { Input } from "../ui/input";
import ThreadSidebar from "../Sidebar";
import type { SidebarRouteReveal } from "../sidebar/routeReveal";
import { requestCloseYokaiSettings, useYokaiSettingsPanel } from "./YokaiSettingsPanel";
import { useOpenYokaiConversation } from "./useOpenYokaiConversation";
import { yokaiSearchScope } from "./yokaiSearchScope";
import { YokaiAvatar } from "./YokaiAvatar";

function YokaiSearchExcerpt({ text, query }: { text: string; query: string }) {
  const snippet = text.replace(/^#{1,6}\s+/, "");
  return (
    <span className="block truncate text-xs text-muted-foreground">
      {splitSearchText(snippet, findSearchTokenRanges(snippet, query)).map((part) =>
        part.highlighted ? (
          <mark key={part.start} className="bg-transparent font-semibold text-foreground">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}

export function useYokaiWorkspace() {
  const configs = useServerConfigs();
  const target = useShownThreadRouteTarget().shownTarget;
  const pathname = useLocation({ select: (location) => location.pathname });
  const profiles = [...configs].flatMap(([environmentId, config]) =>
    config.settings.yokais.map((profile) => ({ environmentId, profile })),
  );
  const matches =
    target?.kind === "server"
      ? profiles.filter(
          ({ environmentId, profile }) =>
            environmentId === target.threadRef.environmentId &&
            profile.threadId === target.threadRef.threadId,
        )
      : [];
  const active = matches.length === 1 ? matches[0] : undefined;
  return {
    profiles,
    active,
    isYokaiWorkspace:
      pathname === "/yokais" || pathname.startsWith("/yokais/") || matches.length > 0,
  };
}

export function WorkspaceSidebar({
  routeReveal,
  workspace: { profiles, active, isYokaiWorkspace },
}: {
  routeReveal: SidebarRouteReveal;
  workspace: ReturnType<typeof useYokaiWorkspace>;
}) {
  if (!isYokaiWorkspace) return <ThreadSidebar routeReveal={routeReveal} />;
  return <YokaiWorkspaceSidebar profiles={profiles} active={active} />;
}

function YokaiWorkspaceSidebar({
  profiles,
  active,
}: {
  profiles: ReadonlyArray<{ environmentId: EnvironmentId; profile: YokaiProfile }>;
  active: { environmentId: EnvironmentId; profile: YokaiProfile } | undefined;
}) {
  const { environments } = useEnvironments();
  const configs = useServerConfigs();
  const navigate = useNavigate();
  const gt = useGT();
  const { isMobile, setOpenMobile } = useSidebar();
  const pathname = useLocation({ select: (location) => location.pathname });
  const teams = [...configs].flatMap(([environmentId, config]) =>
    config.settings.yokaiTeams.map((team) => ({ environmentId, team })),
  );
  const openSettings = useYokaiSettingsPanel((state) => state.open);
  const conversation = useOpenYokaiConversation();
  const [search, setSearch] = useState("");
  const query = foldSearchQuery(search.trim());
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const searchScope = yokaiSearchScope(
    connectedEnvironmentIds.map((environmentId) => {
      const config = configs.get(environmentId);
      return {
        id: environmentId,
        supportsThreadFilter: config?.environment.capabilities.threadSearchThreadFilter === true,
        threads: [
          ...new Set(
            (config?.settings.yokais ?? []).flatMap((profile) =>
              profile.threadId ? [profile.threadId] : [],
            ),
          ),
        ],
      };
    }),
  );
  const messageSearch = useThreadSearch(searchScope.environmentIds, search, {
    threadIdsByEnvironment: searchScope.threadIdsByEnvironment,
  });
  const messageMatches = new Map(
    messageSearch.matches.map((match) => [threadSearchMatchKey(match), match]),
  );
  const matchesProfile = ({
    environmentId,
    profile,
  }: {
    environmentId: EnvironmentId;
    profile: YokaiProfile;
  }) =>
    foldSearchQuery(
      [
        profile.name,
        profile.role,
        environments.find((item) => item.environmentId === environmentId)?.label ?? "",
      ].join(" "),
    ).includes(query);
  const visibleProfiles = query
    ? profiles.filter(
        ({ environmentId, profile }) =>
          matchesProfile({ environmentId, profile }) ||
          (profile.threadId !== null &&
            messageMatches.has(
              threadSearchMatchKey({ environmentId, threadId: profile.threadId }),
            )),
      )
    : profiles;
  const showEnvironment = new Set(profiles.map(({ environmentId }) => environmentId)).size > 1;

  const shells = useQuietThreadShells();
  const shellByThread = new Map(
    shells.map((shell) => [scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id)), shell]),
  );
  const shellOf = (environmentId: EnvironmentId, profile: YokaiProfile) =>
    profile.threadId
      ? shellByThread.get(scopedThreadKey(scopeThreadRef(environmentId, profile.threadId)))
      : undefined;
  const needsYou = (environmentId: EnvironmentId, profile: YokaiProfile) => {
    const shell = shellOf(environmentId, profile);
    return Boolean(
      shell &&
      (shell.hasPendingApprovals || shell.hasPendingUserInput || hasUnseenCompletion(shell)),
    );
  };
  const unreadCount = profiles.filter(({ environmentId, profile }) =>
    needsYou(environmentId, profile),
  ).length;
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const shownFilter = unreadCount === 0 ? "all" : filter;
  const lastActivity = (environmentId: EnvironmentId, profile: YokaiProfile) =>
    shellOf(environmentId, profile)?.source.latestVisibleMessage?.updatedAt ?? null;
  // Newest conversation first, as a chat app lists them; Yokais that never spoke keep their order.
  const listed = visibleProfiles
    .filter(
      ({ environmentId, profile }) => shownFilter === "all" || needsYou(environmentId, profile),
    )
    .toSorted((a, b) => {
      const at = lastActivity(a.environmentId, a.profile);
      const bt = lastActivity(b.environmentId, b.profile);
      return (
        (bt === null ? 0 : DateTime.toEpochMillis(bt)) -
        (at === null ? 0 : DateTime.toEpochMillis(at))
      );
    });

  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  const goToYokais = (search?: { view: "teams" }) =>
    void requestCloseYokaiSettings().then((allowed) => {
      if (!allowed) return;
      closeMobile();
      void navigate({ to: "/yokais", ...(search ? { search } : {}) });
    });
  return (
    <>
      <SidebarChromeHeader isElectron={isElectron} section={gt("Yokais")} />
      <SidebarContent>
        <div className="flex flex-col gap-2 px-2 pt-1">
          <div className="flex items-center gap-1.5">
            <Input
              size="sm"
              type="search"
              className="flex-1"
              aria-label={gt("Search Yokais and messages")}
              placeholder={gt("Search")}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <SharedTooltipTrigger
              label={gt("New Yokai")}
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={gt("New Yokai")}
                  onClick={() => goToYokais()}
                />
              }
            >
              <PlusIcon />
            </SharedTooltipTrigger>
          </div>
          {profiles.length > 0 ? (
            <div
              role="tablist"
              aria-label={gt("Filter Yokais")}
              className="flex gap-3 border-b border-sidebar-border/60 px-1 text-sm"
            >
              {(
                [
                  ["all", gt("All", { $context: "filter: every Yokai" })],
                  ["unread", gt("Unread")],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={shownFilter === id}
                  disabled={id === "unread" && unreadCount === 0}
                  onClick={() => setFilter(id)}
                  className={`-mb-px flex items-center gap-1.5 border-b-2 pb-1.5 transition-colors disabled:opacity-50 ${shownFilter === id ? "border-sidebar-foreground font-medium text-sidebar-foreground" : "border-transparent text-sidebar-muted-foreground hover:text-sidebar-foreground"}`}
                >
                  {label}
                  {id === "unread" && unreadCount > 0 ? (
                    <span className="rounded-full bg-sidebar-row-selected px-1.5 text-xs tabular-nums">
                      {unreadCount}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          {query && messageSearch.isPending ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              <T>Searching messages…</T>
            </p>
          ) : null}
          {query && messageSearch.failed ? (
            <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
              <T>Couldn't search thread messages</T>
            </p>
          ) : null}
          {query && searchScope.unavailable ? (
            <p role="status" className="px-2 py-1 text-xs text-muted-foreground">
              <T>Update the environment to search its Yokai messages.</T>
            </p>
          ) : null}
          {query &&
          !messageSearch.isPending &&
          !messageSearch.failed &&
          !searchScope.unavailable &&
          visibleProfiles.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              <T>No matching Yokais</T>
            </p>
          ) : null}
          {!query && profiles.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-sidebar-border px-3 py-4 text-xs text-sidebar-muted-foreground">
              <T>
                Yokais are always-on agents with their own memory, skills, tools, computer and
                schedule.
              </T>
              <Button size="xs" variant="outline" onClick={() => goToYokais()}>
                <PlusIcon />
                <T>Create your first Yokai</T>
              </Button>
            </div>
          ) : null}
          {conversation.error ? (
            <p role="alert" className="px-2 py-1 text-xs text-destructive">
              {conversation.error}
            </p>
          ) : null}
          <div className="flex flex-col gap-0.5">
            {listed.map(({ environmentId, profile }) => {
              const selected =
                active?.environmentId === environmentId && active.profile.id === profile.id;
              const messageMatch =
                profile.threadId && !matchesProfile({ environmentId, profile })
                  ? messageMatches.get(
                      threadSearchMatchKey({ environmentId, threadId: profile.threadId }),
                    )
                  : undefined;
              return (
                <YokaiRow
                  key={JSON.stringify([environmentId, profile.id])}
                  profile={profile}
                  shell={shellOf(environmentId, profile)}
                  selected={selected}
                  busy={conversation.busy}
                  environmentLabel={
                    showEnvironment
                      ? (environments.find((item) => item.environmentId === environmentId)?.label ??
                        environmentId)
                      : null
                  }
                  excerpt={
                    messageMatch?.snippet ? (
                      <YokaiSearchExcerpt text={messageMatch.snippet} query={messageSearch.query} />
                    ) : null
                  }
                  onOpen={() =>
                    void requestCloseYokaiSettings().then((allowed) => {
                      if (!allowed) return;
                      void conversation.open(environmentId, profile).then((opened) => {
                        if (opened) {
                          if (messageMatch && profile.threadId)
                            openThreadFindOnQuery(
                              scopedThreadKey(scopeThreadRef(environmentId, profile.threadId)),
                              findForMessageMatch(messageMatch, messageSearch.query),
                            );
                          closeMobile();
                        }
                      });
                    })
                  }
                  onEdit={() =>
                    void requestCloseYokaiSettings().then((allowed) => {
                      if (!allowed) return;
                      closeMobile();
                      openSettings({ environmentId, id: profile.id });
                      if (profile.threadId) {
                        void navigate({
                          to: "/$environmentId/$threadId",
                          params: { environmentId, threadId: profile.threadId },
                        });
                      } else {
                        void navigate({ to: "/yokais" });
                      }
                    })
                  }
                />
              );
            })}
          </div>
          {configs.size > 0 ? (
            <div className="mt-2 border-t border-sidebar-border/60 pt-2">
              <p className="px-2 pb-1 text-xs font-medium text-sidebar-muted-foreground">
                <T>Teams</T>
              </p>
              {teams.map(({ environmentId, team }) => {
                const selected = pathname === `/yokais/teams/${team.id}`;
                return (
                  <button
                    key={JSON.stringify([environmentId, team.id])}
                    type="button"
                    aria-current={selected ? "page" : undefined}
                    onClick={() =>
                      void requestCloseYokaiSettings().then((allowed) => {
                        if (!allowed) return;
                        closeMobile();
                        void navigate({
                          to: "/yokais/teams/$teamId",
                          params: { teamId: team.id },
                          search: { environmentId },
                        });
                      })
                    }
                    className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm ${selected ? "bg-sidebar-row-selected shadow-xs" : "hover:bg-sidebar-row-hover"}`}
                  >
                    <TeamAvatars
                      members={profiles
                        .filter(
                          (item) =>
                            item.environmentId === environmentId &&
                            team.memberIds.includes(item.profile.id),
                        )
                        .map((item) => ({
                          id: item.profile.id,
                          color: item.profile.chatColor ?? null,
                        }))}
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{team.name}</span>
                      <span className="block truncate text-xs text-sidebar-muted-foreground">
                        {team.purpose ||
                          gt("{count, plural, one {{count} member} other {{count} members}}", {
                            count: team.memberIds.length,
                          })}
                      </span>
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => goToYokais({ view: "teams" })}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-sidebar-row-hover"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-sidebar-row-selected">
                  <UsersIcon className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    <T>Manage teams</T>
                  </span>
                  <span className="block truncate text-xs text-sidebar-muted-foreground">
                    <T>Yokai teams and Oni teams</T>
                  </span>
                </span>
              </button>
            </div>
          ) : null}
        </div>
      </SidebarContent>
      <SidebarChromeFooter />
    </>
  );
}

/** A team's first members, overlapping, so a room reads as the Yokais in it. */
function TeamAvatars({
  members,
}: {
  members: ReadonlyArray<{ id: string; color: string | null }>;
}) {
  if (members.length === 0) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sidebar-row-selected">
        <MessagesSquareIcon className="size-4" />
      </span>
    );
  }
  const shown = members.slice(0, 3);
  return (
    <span aria-hidden="true" className="relative size-10 shrink-0">
      {shown.map(({ id, color }, index) => (
        <span
          key={id}
          className="absolute flex size-6 items-center justify-center rounded-full border-2 border-sidebar bg-muted"
          style={{
            left: shown.length === 1 ? 8 : index === 2 ? 8 : index * 14,
            top: shown.length === 1 ? 8 : index === 2 ? 15 : 2,
            ...(color
              ? { color, backgroundColor: `color-mix(in srgb, ${color} 28%, var(--sidebar))` }
              : {}),
          }}
        >
          <GhostIcon className="size-3" />
        </span>
      ))}
    </span>
  );
}

function YokaiRow({
  profile,
  shell,
  selected,
  busy,
  environmentLabel,
  excerpt,
  onOpen,
  onEdit,
}: {
  profile: YokaiProfile;
  shell: EnvironmentThreadShell | undefined;
  selected: boolean;
  busy: boolean;
  environmentLabel: string | null;
  excerpt: ReactNode;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const gt = useGT();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const latest = shell?.source.latestVisibleMessage ?? null;
  const attention = Boolean(shell && (shell.hasPendingApprovals || shell.hasPendingUserInput));
  const unread = !attention && shell !== undefined && hasUnseenCompletion(shell);
  const working = shell?.runtime?.status === "running";
  const preview = attention
    ? gt("Needs your attention")
    : working
      ? gt("Working…")
      : latest
        ? latest.text.replace(/\s+/g, " ").slice(0, 160)
        : profile.description || gt("No messages yet");
  return (
    <div
      className={`group relative flex items-center rounded-lg transition-colors duration-150 motion-reduce:transition-none ${selected ? "bg-sidebar-row-selected shadow-xs" : "hover:bg-sidebar-row-hover"}`}
    >
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        disabled={busy}
        className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
        onClick={onOpen}
      >
        <span className="relative">
          <YokaiAvatar color={profile.chatColor ?? null} size="list" />
          {attention || unread ? (
            <span
              aria-hidden="true"
              className={`absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-sidebar ${attention ? "bg-warning" : "bg-primary"}`}
            />
          ) : working ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-sidebar bg-success"
            />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className={`max-w-3/5 shrink-0 truncate text-sm ${unread || attention ? "font-semibold" : "font-medium"}`}
            >
              {profile.name}
            </span>
            {profile.role ? (
              <span className="min-w-0 truncate rounded border border-sidebar-border px-1 text-2xs leading-4 text-sidebar-muted-foreground">
                {profile.role}
              </span>
            ) : null}
            <span className="ms-auto shrink-0 text-2xs text-sidebar-muted-foreground tabular-nums group-hover:invisible pointer-coarse:invisible">
              {latest
                ? formatDayAwareTimestamp(DateTime.formatIso(latest.updatedAt), timestampFormat)
                : ""}
            </span>
          </span>
          {excerpt ?? (
            <span
              className={`block truncate text-xs ${attention ? "text-warning-foreground" : "text-sidebar-muted-foreground"}`}
            >
              {environmentLabel ? `${environmentLabel} · ` : ""}
              {preview}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        aria-label={`${gt("Edit Yokai")}: ${profile.name}`}
        className="absolute top-1.5 right-1.5 rounded-md p-1 text-sidebar-muted-foreground opacity-0 transition-opacity hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
        onClick={onEdit}
      >
        <SettingsIcon className="size-3.5" />
      </button>
    </div>
  );
}
