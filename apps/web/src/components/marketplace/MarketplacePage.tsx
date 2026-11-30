import { Link, useSearch } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { BotIcon, PuzzleIcon, BookOpenIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../../env";
import { cn } from "../../lib/utils";
import type { EnvironmentId } from "@hyakki/contracts";
import {
  useConnectedEnvironmentIds,
  useEnvironments,
  usePrimaryEnvironmentId,
} from "../../state/environments";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Input } from "../ui/input";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { MarketplaceAgents } from "./MarketplaceAgents";
import { MarketplaceApps } from "./MarketplaceApps";
import { MarketplaceSkills } from "./MarketplaceSkills";
import type { MarketplaceTab } from "./marketplaceTabs";

const NAV: readonly { tab: MarketplaceTab; icon: LucideIcon }[] = [
  { tab: "apps", icon: PuzzleIcon },
  { tab: "agents", icon: BotIcon },
  { tab: "skills", icon: BookOpenIcon },
];

export function MarketplacePage() {
  const gt = useGT();
  const { tab } = useSearch({ from: "/_chat/marketplace" });
  const [query, setQuery] = useState("");
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const connected = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const [picked, setPicked] = useState<EnvironmentId | null>(null);
  // Apps, Yokais and skills all belong to one environment, so the page works on the one picked.
  const environmentId =
    connected.find((id) => id === picked) ??
    connected.find((id) => id === primary) ??
    connected[0] ??
    null;
  const environmentLabel = (id: EnvironmentId) =>
    environments.find((entry) => entry.environmentId === id)?.label ?? id;
  const q = query.trim().toLowerCase();
  const labels = { apps: gt("Apps"), agents: gt("Agents"), skills: gt("Skills") };
  const intro = {
    apps: gt("Connect the services your agents can read from."),
    agents: gt("Add a ready-made Yokai, or share one of yours."),
    skills: gt("Skills your agents can already use."),
  };
  return (
    <SidebarInset>
      <WorkspacePageHeader electron={isElectron}>
        <h1 className="flex-1 text-sm font-semibold">
          <T>Marketplace</T>
        </h1>
        {connected.length > 1 && environmentId !== null ? (
          <Select
            value={environmentId}
            onValueChange={(value) => setPicked(connected.find((id) => id === value) ?? null)}
          >
            <SelectTrigger
              size="sm"
              aria-label={gt("Environment", { $context: "a Hyakki server to pick" })}
            >
              <SelectValue>{environmentLabel(environmentId)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {connected.map((id) => (
                <SelectItem key={id} value={id}>
                  {environmentLabel(id)}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}
      </WorkspacePageHeader>
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label={gt("Marketplace")}
          className="hidden w-48 shrink-0 flex-col gap-0.5 border-r border-border p-3 sm:flex"
        >
          {NAV.map(({ tab: item, icon: Icon }) => (
            <Link
              key={item}
              to="/marketplace"
              search={{ tab: item }}
              replace
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground",
                tab === item && "bg-accent text-foreground",
              )}
            >
              <Icon className="size-4" />
              {labels[item]}
            </Link>
          ))}
        </nav>
        <main className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-6 pb-16 pt-8 sm:px-10">
          <div className="mx-auto max-w-[880px]">
            <div className="mb-4 flex gap-1 sm:hidden">
              {NAV.map(({ tab: item }) => (
                <Link
                  key={item}
                  to="/marketplace"
                  search={{ tab: item }}
                  replace
                  className={cn(
                    "rounded-md px-2.5 py-1 text-sm text-muted-foreground",
                    tab === item && "bg-accent text-foreground",
                  )}
                >
                  {labels[item]}
                </Link>
              ))}
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">{labels[tab]}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{intro[tab]}</p>
            <div className="mt-5 flex items-center gap-2">
              <Input
                className="flex-1"
                type="search"
                aria-label={gt("Search")}
                placeholder={gt("Search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {/* The open tab puts its own action (Add custom, Import agent) beside the search. */}
              <div ref={setActions} className="flex shrink-0 empty:hidden" />
            </div>
            {environmentId === null ? (
              <p className="mt-10 text-sm text-muted-foreground">
                <T>Connect an environment to use the marketplace.</T>
              </p>
            ) : tab === "apps" ? (
              <MarketplaceApps
                key={environmentId}
                environmentId={environmentId}
                query={q}
                actions={actions}
              />
            ) : tab === "agents" ? (
              <MarketplaceAgents
                key={environmentId}
                environmentId={environmentId}
                query={q}
                actions={actions}
              />
            ) : (
              <MarketplaceSkills key={environmentId} environmentId={environmentId} query={q} />
            )}
          </div>
        </main>
      </div>
    </SidebarInset>
  );
}
