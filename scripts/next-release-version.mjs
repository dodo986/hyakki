#!/usr/bin/env node
// Each push to main: x.y.1 to x.y.10 are nightlies, then the stable x.(y+1).0; after x.100.10 comes (x+1).0.0.
// Nightly tags also carry the -nightly.<date>.<run> suffix the release workflow appends. Usage: node scripts/next-release-version.mjs v0.1.0 v0.1.1-nightly.20261130.7  ->  "0.1.2 nightly"
import * as NodeURL from "node:url";

const PATCH_LIMIT = 10;
const MINOR_LIMIT = 100;

const parse = (tag) => {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-nightly\.\d{8}\.\d+)?$/.exec(
    tag.trim(),
  );
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : undefined;
};

export function nextReleaseVersion(tags) {
  let newest = [0, 0, PATCH_LIMIT];
  for (const tag of tags) {
    const v = parse(tag);
    if (v && (v[0] - newest[0] || v[1] - newest[1] || v[2] - newest[2]) > 0) newest = v;
  }
  const [major, minor, patch] = newest;
  const next =
    patch < PATCH_LIMIT
      ? [major, minor, patch + 1]
      : minor < MINOR_LIMIT
        ? [major, minor + 1, 0]
        : [major + 1, 0, 0];
  return { version: next.join("."), channel: next[2] === 0 ? "stable" : "nightly" };
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) {
  const { version, channel } = nextReleaseVersion(process.argv.slice(2));
  console.log(`${version} ${channel}`);
}
