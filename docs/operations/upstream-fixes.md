# Upstream fixes

Upstream fixes reach `main` one batch at a time through the `upstream-fixes` branch, which is the only branch besides `main`. The workflow runs every six hours at 00:37, 06:37, 12:37 and 18:37 UTC, with a backup attempt one hour after each, whenever CI finishes on the batch, and when an owner approves it. GitHub schedules are best effort. A manual dispatch uses the same safeguards.

## How a batch moves

1. **Pick.** With no open batch, the picker scans up to 120 upstream commits after the cursor and cherry-picks at most 12 non-breaking `fix` and `perf` commits. After each pick it ports names this fork renamed (the `t3` scenario helper becomes `hyakki`), then holds back anything that would undo the fork: branding, telemetry no-ops, protected vault code, upstream names and hosts. It opens a pull request and starts CI.
2. **Sort.** Every pick is either _auto_ or _review_. A pick needs review when it changes a path in `.github/CODEOWNERS` (the vault, secrets, auth, MCP, settings and other security code), mentions the vault, or changes the UI: styles, the shared `components/ui` kit, a new component or route, or JSX layout in a `.tsx` file. Hyakki's layout has moved away from upstream's, so visual changes get a person's eye. A batch holds one kind only, so safe fixes never wait behind one that needs review.
3. **Check.** The land job ignores the batch's label and re-verifies every commit between `main` and the batch head: each must be the bot's state update or a bot cherry-pick that still passes the guard. Anything else, including commits pushed by hand, makes the batch a review batch.
4. **Land.** An auto batch lands once CI passes on its exact head. A review batch lands once CI passes and an owner has approved that head (an approval of an older head does not count). Landing rebases the batch onto `main`, which keeps history linear because the batch already sits on `main`, resets `upstream-fixes` to `main` so both branches match, starts the nightly release, and picks the next batch.

## When CI fails

A red batch is retried once in case of flakes. If it fails again, the batch is closed and its first half is proposed instead, halving until the failing fix is alone. A single fix that still fails is added to `.github/upstream-fixes/skip` and `.github/upstream-fixes/manual`, and picking continues. A batch carrying hand-made commits is never split; it waits for a fix.

## What needs a person

- **Review batches.** Read the reasons the land job posts, then approve the pull request.
- **`.github/upstream-fixes/manual`.** Fixes that did not apply, were held back, or failed CI alone. Port each by hand on `upstream-fixes` and delete its line, or delete the line to drop it.
- **`.github/upstream-fixes/skip`.** Upstream commits the picker must never take, one sha per line.

The cursor only advances when a batch reaches `main`. Running the picker locally requires a clean worktree and a cursor within the fetched upstream history; `node .github/scripts/upstream-fixes.cjs --verify origin/main HEAD` shows how the land job would judge the branch.

GitHub's upstream comparison counts ancestry, so cherry-picked fixes still appear as commits behind upstream. Use the cursor and batch summaries to judge progress rather than merging upstream wholesale.
