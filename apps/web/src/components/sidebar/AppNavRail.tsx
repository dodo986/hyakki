import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
import {
  CalendarClockIcon,
  ChartNoAxesColumnIcon,
  GhostIcon,
  LayoutDashboardIcon,
  LibraryBigIcon,
  SettingsIcon,
  SquareTerminalIcon,
  StoreIcon,
  WorkflowIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { useIssuesSupported, usePullRequestsSupported } from "../../state/environments";
import { IssueGlyph } from "../issue/issuePresentation";
import { readIssueListPreferences } from "../issue/issueListPreferences";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { readPullRequestListPreferences } from "../pullRequest/pullRequestListPreferences";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenu, useSidebar } from "../ui/sidebar";
import { appSectionForPath, type AppSection } from "./appSection";
import { isAppModalPage, isSidebarUtilityPage } from "./mainAppLocation";
import { SidebarUpdatePill } from "./SidebarUpdatePill";

const SECTION_HOME: Record<AppSection, string> = {
  dashboard: "/dashboard",
  code: "/",
  yokais: "/yokais",
  workflows: "/workflows",
  schedule: "/schedule",
  library: "/library",
  marketplace: "/marketplace",
};

// ponytail: per-tab memory of where each section was left; lost on reload, which is fine.
const lastSectionHref = new Map<AppSection, string>();

function RailButton({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <SharedTooltipTrigger
      side="right"
      label={label}
      render={
        <button
          type="button"
          aria-label={label}
          aria-current={active ? "page" : undefined}
          onClick={onClick}
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg text-sidebar-muted-foreground outline-hidden transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none [&_svg]:size-[18px]",
            active
              ? "bg-sidebar-row-selected text-sidebar-foreground shadow-xs"
              : "hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
          )}
        />
      }
    >
      {children}
    </SharedTooltipTrigger>
  );
}

/** The always-visible column that switches between Dashboard, Code, Yokais, Workflows and more. */
export function AppNavRail({ section }: { section: AppSection }) {
  const gt = useGT();
  const navigate = useNavigate();
  const router = useRouter();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();
  const pullRequestsSupported = usePullRequestsSupported();
  const issuesSupported = useIssuesSupported();

  // Pull requests, issues, Settings and Usage sit beside every section, so they are not remembered
  // as where one was left, and they don't light up Code.
  const onUtilityPage =
    isAppModalPage(pathname) ||
    (isSidebarUtilityPage(pathname) && appSectionForPath(pathname) === "code");
  const leave = () => {
    if (!onUtilityPage) lastSectionHref.set(section, router.state.location.href);
    if (isMobile) setOpenMobile(false);
  };
  const openSection = (target: AppSection) => {
    // A second click on the current section returns to its home.
    const href =
      target === section
        ? SECTION_HOME[target]
        : (lastSectionHref.get(target) ?? SECTION_HOME[target]);
    leave();
    void navigate({ href });
  };

  const sections: ReadonlyArray<{ id: AppSection; label: string; icon: ReactNode }> = [
    { id: "dashboard", label: gt("Dashboard"), icon: <LayoutDashboardIcon /> },
    {
      id: "code",
      label: gt("Code", { $context: "navigation: coding threads" }),
      icon: <SquareTerminalIcon />,
    },
    { id: "yokais", label: gt("Yokais"), icon: <GhostIcon /> },
    { id: "workflows", label: gt("Workflows"), icon: <WorkflowIcon /> },
    {
      id: "schedule",
      label: gt("Schedule", { $context: "navigation: calendar of runs" }),
      icon: <CalendarClockIcon />,
    },
    { id: "library", label: gt("Library"), icon: <LibraryBigIcon /> },
    { id: "marketplace", label: gt("Marketplace"), icon: <StoreIcon /> },
  ];

  return (
    <nav
      aria-label={gt("Main navigation")}
      className="flex w-(--app-nav-rail-width) shrink-0 flex-col items-center gap-1 border-r border-sidebar-border/60 pb-3 pt-(--workspace-topbar-height)"
    >
      {sections.map((item) => (
        <RailButton
          key={item.id}
          label={item.label}
          active={section === item.id && !onUtilityPage}
          onClick={() => openSection(item.id)}
        >
          {item.icon}
        </RailButton>
      ))}
      <div className="flex-1" />
      <SidebarMenu className="w-auto empty:hidden">
        <SidebarUpdatePill />
      </SidebarMenu>
      {pullRequestsSupported ? (
        <RailButton
          label={gt("Pull requests")}
          active={pathname === "/pull-requests"}
          onClick={() => {
            leave();
            void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() });
          }}
        >
          <PullRequestGlyph.pullRequest />
        </RailButton>
      ) : null}
      {issuesSupported ? (
        <RailButton
          label={gt("Issues", { $context: "sidebar link to the list of issues" })}
          active={pathname === "/issues"}
          onClick={() => {
            leave();
            void navigate({ to: "/issues", search: readIssueListPreferences() });
          }}
        >
          <IssueGlyph.issue />
        </RailButton>
      ) : null}
      <RailButton
        label={gt("Usage")}
        active={pathname === "/usage"}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          void navigate({ to: "/usage" });
        }}
      >
        <ChartNoAxesColumnIcon />
      </RailButton>
      <RailButton
        label={gt("Settings")}
        active={pathname === "/settings" || pathname.startsWith("/settings/")}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          void navigate({ to: "/settings" });
        }}
      >
        <SettingsIcon />
      </RailButton>
    </nav>
  );
}
