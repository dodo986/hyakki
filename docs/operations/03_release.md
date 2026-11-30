# Release Runbook

## Version numbers

Every push to `main` (a merged pull request or a pushed commit) is a release. The **Build Linux release artifacts** workflow numbers it with `scripts/next-release-version.mjs`, tags the commit, builds the Linux x64 AppImage and standalone CLI archive on Ubuntu 24.04, and publishes them with `latest-linux.yml` and `SHA256SUMS`.

- The patch counts nightlies: `x.y.1` to `x.y.10`. Each is a GitHub prerelease titled "(nightly)".
- The push after `x.y.10` is the stable `x.(y+1).0`, published as the latest release. The installer, `hyakki update` and the desktop app's Stable updates offer only these.
- The minor runs to 100: the push after `x.100.10` is `(x+1).0.0`.

Pushes run one at a time in push order, so no two share a number. Pushing a `vX.Y.Z` tag yourself still builds and publishes that release as stable.

The desktop app's **Check for updates** reads `latest-linux.yml` from the newest stable release of `Ryoku-dev/hyakki`.

## Manual builds

Dispatching the workflow by hand with a stable version such as `0.1.0` builds that version for review and uploads the artifacts to the workflow run. It does not create a release unless `create_draft` is selected: create the matching `v<version>` tag at the commit to build first. The workflow checks the tag and refuses to replace an existing release.

## Mobile app

The Hyakki mobile app (`apps/mobile`) is paused. Its `test` and `typecheck` scripts are renamed `test:paused` and `typecheck:paused`, so workspace runs and CI skip them, and no workflow builds it. Rename them back to resume. Compatibility with the T3 mobile app stays in the server (`packages/contracts/src/auth.ts` accepts its pairing token type).

The workflow has not yet been verified on GitHub. It does not build or publish macOS, Windows, Linux ARM64, npm, mobile, or hosted web releases. Before enabling those targets, build and test them on their native platforms and configure their required signing and distribution credentials.

Windows desktop packaging requires a matching Linux CLI archive for its WSL runtime. Intel Macs support the desktop app but not a standalone CLI archive. Prowl's native engine requires a suitable Go toolchain and C compiler for each target.
