# Release Runbook

The **Build Linux release artifacts** GitHub Actions workflow is manually dispatched with a stable version such as `0.1.0`. It builds the Linux x64 AppImage and standalone CLI archive on Ubuntu 24.04, checks the CLI and bundled Prowl executable, and uploads the artifacts with `SHA256SUMS` to the workflow run.

By default the workflow does not create a release. To prepare a draft, create the matching `v<version>` tag at the commit to build, dispatch the workflow for that commit, and select `create_draft`. The workflow checks the tag and refuses to replace an existing release. Review and test the draft artifacts before publishing. The standalone installer requires the CLI archive and `SHA256SUMS` on the published release.

The workflow has not yet been verified on GitHub. It does not build or publish macOS, Windows, Linux ARM64, npm, mobile, or hosted web releases. Before enabling those targets, build and test them on their native platforms and configure their required signing and distribution credentials.

Windows desktop packaging requires a matching Linux CLI archive for its WSL runtime. Intel Macs support the desktop app but not a standalone CLI archive. Prowl's native engine requires a suitable Go toolchain and C compiler for each target.
