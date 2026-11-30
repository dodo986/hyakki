import { describe, expect, it } from "vite-plus/test";

import { nextReleaseVersion } from "./next-release-version.mjs";

describe("nextReleaseVersion", () => {
  it("counts nightlies up to .10, then cuts the next minor as stable", () => {
    expect(nextReleaseVersion(["v0.1.0"])).toEqual({ version: "0.1.1", channel: "nightly" });
    expect(nextReleaseVersion(["v0.1.9"])).toEqual({ version: "0.1.10", channel: "nightly" });
    expect(nextReleaseVersion(["v0.1.10"])).toEqual({ version: "0.2.0", channel: "stable" });
  });

  it("runs the minor to 100 before the next major", () => {
    expect(nextReleaseVersion(["v0.99.10"])).toEqual({ version: "0.100.0", channel: "stable" });
    expect(nextReleaseVersion(["v0.100.10"])).toEqual({ version: "1.0.0", channel: "stable" });
  });

  it("counts nightly tags by their number and ignores other tags", () => {
    expect(
      nextReleaseVersion([
        "v0.1.10-nightly.20261130.9",
        "v0.2.0",
        "v0.2.3-nightly.20261201.14",
        "v9.0.0-preview.20260101.1",
        "update-feed",
      ]),
    ).toEqual({ version: "0.2.4", channel: "nightly" });
    expect(nextReleaseVersion(["v0.1.0", "v0.1.10-nightly.20261130.9"])).toEqual({
      version: "0.2.0",
      channel: "stable",
    });
    expect(nextReleaseVersion([])).toEqual({ version: "0.1.0", channel: "stable" });
  });
});
