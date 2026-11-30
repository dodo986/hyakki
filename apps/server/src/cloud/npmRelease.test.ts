import { expect, it } from "vite-plus/test";

import { releaseForSpec } from "./npmRelease.ts";

const releases = [
  { tag_name: "v0.1.2-nightly.20261130.7", prerelease: true },
  { tag_name: "v0.1.1-nightly.20261130.6", prerelease: true },
  { tag_name: "v0.1.0" },
  { tag_name: "v0.0.9", draft: true },
];
const head = () => 42;

it("finds each track's newest release and vouches for this database on newer ones", () => {
  expect(releaseForSpec("nightly", releases, "0.1.0", head)).toEqual({
    version: "0.1.2-nightly.20261130.7",
    databaseMigration: 42,
  });
  expect(releaseForSpec("latest", releases, "0.1.0", head)).toEqual({
    version: "0.1.0",
    databaseMigration: 42,
  });
});

it("does not vouch for a release older than this server", () => {
  expect(releaseForSpec("latest", releases, "0.1.2-nightly.20261130.7", head)).toEqual({
    version: "0.1.0",
  });
});

it("looks up an exact version and skips drafts", () => {
  expect(releaseForSpec("0.1.1-nightly.20261130.6", releases, "0.1.0", head)?.version).toBe(
    "0.1.1-nightly.20261130.6",
  );
  expect(releaseForSpec("0.0.9", releases, "0.1.0", head)).toBeNull();
  expect(releaseForSpec("nightly", [{ tag_name: "v0.1.0" }], "0.1.0", head)).toBeNull();
});
