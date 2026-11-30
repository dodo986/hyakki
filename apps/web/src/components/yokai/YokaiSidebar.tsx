import { useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon, SettingsIcon } from "lucide-react";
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
import { useQuietThreadShell, useServerConfigs } from "../../state/entities";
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
  return { profiles, active, isYokaiWorkspace: pathname === "/yokais" || matches.length > 0 };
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

  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  return (
    <>
      <SidebarChromeHeader isElectron={isElectron} />
      <SidebarContent>
        <div className="flex flex-col gap-1 px-2 pt-2">
          <button
            type="button"
            className="group flex h-9 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground motion-reduce:transition-none"
            onClick={() =>
              void requestCloseYokaiSettings().then((allowed) => {
                if (!allowed) return;
                closeMobile();
                void navigate({ to: "/" });
              })
            }
          >
            <ArrowLeftIcon className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none" />{" "}
            <T>Threads</T>
          </button>
          <button
            type="button"
            className="flex h-10 items-center rounded-md px-2 text-left text-sm font-semibold hover:bg-accent"
            onClick={() =>
              void requestCloseYokaiSettings().then((allowed) => {
                if (!allowed) return;
                closeMobile();
                void navigate({ to: "/yokais" });
              })
            }
          >
            <T>My Yokais</T>
          </button>
          <Input
            size="sm"
            type="search"
            aria-label={gt("Search Yokais and messages")}
            placeholder={gt("Search Yokais and messages")}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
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
          {conversation.error ? (
            <p role="alert" className="px-2 py-1 text-xs text-destructive">
              {conversation.error}
            </p>
          ) : null}
          {visibleProfiles.map(({ environmentId, profile }) => {
            const selected =
              active?.environmentId === environmentId && active.profile.id === profile.id;
            const messageMatch =
              profile.threadId && !matchesProfile({ environmentId, profile })
                ? messageMatches.get(
                    threadSearchMatchKey({ environmentId, threadId: profile.threadId }),
                  )
                : undefined;
            return (
              <div
                key={JSON.stringify([environmentId, profile.id])}
                className={`group flex items-center rounded-lg transition-colors duration-150 motion-reduce:transition-none ${selected ? "bg-accent" : "hover:bg-accent/60"}`}
              >
                <button
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  disabled={conversation.busy}
                  className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
                  onClick={() =>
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
                >
                  <YokaiAvatar color={profile.chatColor ?? null} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{profile.name}</span>
                    <YokaiSubtitle
                      environmentId={environmentId}
                      profile={profile}
                      fallback={
                        environments.find((item) => item.environmentId === environmentId)?.label ??
                        environmentId
                      }
                      showEnvironment={showEnvironment}
                      messageMatch={Boolean(messageMatch)}
                    />
                    {messageMatch?.snippet ? (
                      <YokaiSearchExcerpt text={messageMatch.snippet} query={messageSearch.query} />
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`${gt("Edit Yokai")}: ${profile.name}`}
                  className="mr-1 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                  onClick={() =>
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
                >
                  <SettingsIcon className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
      </SidebarContent>
      <SidebarChromeFooter />
    </>
  );
}

function YokaiSubtitle({
  environmentId,
  profile,
  fallback,
  showEnvironment,
  messageMatch,
}: {
  environmentId: EnvironmentId;
  profile: YokaiProfile;
  fallback: string | undefined;
  showEnvironment: boolean;
  messageMatch: boolean;
}) {
  const gt = useGT();
  const shell = useQuietThreadShell(
    profile.threadId ? scopeThreadRef(environmentId, profile.threadId) : null,
  );
  const status =
    shell?.hasPendingApprovals || shell?.hasPendingUserInput
      ? gt("Needs your attention")
      : shell?.runtime?.status === "running"
        ? gt("Working")
        : null;
  return (
    <span className="block truncate text-xs text-muted-foreground">
      {[
        messageMatch ? gt("Message match") : (status ?? (profile.role || null)),
        showEnvironment ? fallback : null,
      ]
        .filter(Boolean)
        .join(" · ") || fallback}
    </span>
  );
}
