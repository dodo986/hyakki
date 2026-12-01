export type AppSection =
  | "dashboard"
  | "code"
  | "yokais"
  | "workflows"
  | "schedule"
  | "library"
  | "marketplace";

/** Sections that fill the window: the sidebar narrows to the rail beside them. */
export const FULL_PAGE_SECTIONS: ReadonlySet<AppSection> = new Set([
  "dashboard",
  "workflows",
  "schedule",
  "library",
  "marketplace",
]);

const SECTION_PATHS: ReadonlyArray<readonly [string, AppSection]> = [
  ["/dashboard", "dashboard"],
  ["/yokais", "yokais"],
  ["/workflows", "workflows"],
  ["/schedule", "schedule"],
  ["/library", "library"],
  ["/marketplace", "marketplace"],
];

export function appSectionForPath(pathname: string, isYokaiThread = false): AppSection {
  if (isYokaiThread) return "yokais";
  for (const [path, section] of SECTION_PATHS) {
    if (pathname === path || pathname.startsWith(`${path}/`)) return section;
  }
  return "code";
}
