import { describe, expect, it } from "vite-plus/test";

import { appSectionForPath, FULL_PAGE_SECTIONS } from "./appSection";

describe("appSectionForPath", () => {
  it("maps each area's paths and leaves everything else to Code", () => {
    expect(appSectionForPath("/")).toBe("code");
    expect(appSectionForPath("/env/thread")).toBe("code");
    expect(appSectionForPath("/pull-requests")).toBe("code");
    expect(appSectionForPath("/dashboard")).toBe("dashboard");
    expect(appSectionForPath("/yokais")).toBe("yokais");
    expect(appSectionForPath("/workflows")).toBe("workflows");
    expect(appSectionForPath("/schedule")).toBe("schedule");
    expect(appSectionForPath("/library")).toBe("library");
    expect(appSectionForPath("/marketplace")).toBe("marketplace");
    expect(appSectionForPath("/workflowsx")).toBe("code");
  });

  it("treats a Yokai's own thread as the Yokai area", () => {
    expect(appSectionForPath("/env/thread", true)).toBe("yokais");
  });

  it("fills the window only for full pages", () => {
    expect(FULL_PAGE_SECTIONS.has("code")).toBe(false);
    expect(FULL_PAGE_SECTIONS.has("yokais")).toBe(false);
    expect(FULL_PAGE_SECTIONS.has("schedule")).toBe(true);
    expect(FULL_PAGE_SECTIONS.has("dashboard")).toBe(true);
  });
});
