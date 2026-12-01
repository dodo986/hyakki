"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  batchSize,
  classify,
  port,
  readCodeOwners,
  reviewReason,
  readSkip,
  skipped,
  readUpstreamProvenance,
} = require("./upstream-fixes.cjs");
const attribution = fs.readFileSync(path.join(__dirname, "../../NOTICE.md"), "utf8");
const upstream = JSON.parse(
  attribution.match(/<!-- upstream-provenance -->\s*```json\s*([\s\S]*?)```/)[1],
);

test("reads the upstream identity from attribution and rejects incomplete records", () => {
  assert.deepEqual(readUpstreamProvenance(attribution), upstream);
  assert.throws(() => readUpstreamProvenance("No provenance record"), /provenance/);
  assert.throws(
    () =>
      readUpstreamProvenance(
        attribution.replaceAll(upstream.repository, "https://example.test/one"),
      ),
    /repository/,
  );
});

test("prints the attributed upstream repository without touching the worktree", () => {
  assert.equal(
    execFileSync(process.execPath, [path.join(__dirname, "upstream-fixes.cjs"), "--repository"], {
      encoding: "utf8",
    }).trim(),
    `${upstream.repository}.git`,
  );
});

test("accepts only bounded batch sizes", () => {
  assert.equal(batchSize("1"), 1);
  assert.equal(batchSize("12"), 12);
  for (const invalid of ["0", "13", "400", "1.5", "NaN", ""]) {
    assert.throws(() => batchSize(invalid), /integer from 1 to 12/);
  }
});

const commit = (subject, files = ["apps/web/src/a.ts"], body = "") => ({
  sha: "a".repeat(40),
  subject,
  body,
  files,
});

test("takes plain fixes and performance work", () => {
  assert.equal(classify(commit("fix(web): keep the panel open (#1)")).take, true);
  assert.equal(classify(commit("perf(server): cache the lookup")).take, true);
  assert.equal(classify(commit("fix: no scope")).take, true);
});

test("leaves out features, chores and docs", () => {
  for (const subject of [
    "feat(web): new panel",
    "chore: bump",
    "docs(user): copy pass",
    "refactor(server): move",
  ]) {
    assert.equal(classify(commit(subject)).take, false, subject);
  }
});

test("leaves out anything marked breaking", () => {
  assert.equal(classify(commit("fix(server)!: drop the old route")).reason, "breaking");
  assert.equal(
    classify(commit("fix(server): x", undefined, "BREAKING CHANGE: the route moved")).reason,
    "breaking",
  );
});

test("leaves out areas the fork does not carry", () => {
  assert.equal(classify(commit("fix(mobile): side chats")).take, false);
  assert.equal(classify(commit("fix(relay,release): token")).take, false);
  assert.equal(classify(commit("fix(web,mobile): both")).take, true);
});

test("never brings upstream workflows back", () => {
  assert.equal(
    classify(commit("fix(server): x", [".github/workflows/release.yml", "apps/server/a.ts"]))
      .reason,
    "touches .github",
  );
});

test("leaves out fixes that only touch upstream-only paths", () => {
  assert.equal(
    classify(commit("fix(web): x", ["apps/mobile/a.ts", "infra/relay/b.ts"])).take,
    false,
  );
  assert.equal(classify(commit("fix(web): x", ["apps/mobile/a.ts", "apps/web/b.ts"])).take, true);
});

test("reads the skip list with comments and short shas", () => {
  const skip = readSkip("# picked by hand\nabc1234 # breaks our theme\n\nnot-a-sha\n");
  assert.deepEqual([...skip], ["abc1234"]);
  assert.equal(skipped(skip, "abc1234ffff"), true);
  assert.equal(skipped(skip, "def5678"), false);
});

const { addedLines, guard } = require("./upstream-fixes.cjs");

test("holds back a fix that touches a file only the fork writes", () => {
  assert.match(guard(["apps/server/src/telemetry/AnalyticsService.ts"], []), /only this fork/);
  assert.match(guard(["assets/prod/logo.svg"], []), /only this fork/);
  assert.equal(guard(["apps/web/src/a.ts"], []), "");
});

test("holds back a fix that brings upstream's name, hosts or telemetry back", () => {
  const added = (file, line) => [{ file, line }];
  assert.match(
    guard(["a.ts"], added("apps/web/src/a.ts", `title: "${upstream.product}"`)),
    /product name/,
  );
  assert.match(
    guard(["a.ts"], added("apps/web/src/a.ts", `https://app.${upstream.hosts[0]}/x`)),
    /host/,
  );
  assert.match(guard(["a.ts"], added("apps/web/src/a.ts", "https://api.axiom.co")), /telemetry/);
  assert.match(
    guard(["a.ts"], added("apps/web/src/a.ts", new URL(upstream.repository).pathname.slice(1))),
    /repository/,
  );
});

test("holds back legacy runtime identifiers until the fix is ported", () => {
  for (const identifier of upstream.runtimeIdentifiers) {
    assert.match(
      guard(["apps/web/src/a.ts"], [{ file: "apps/web/src/a.ts", line: identifier }]),
      /manual port/,
      identifier,
    );
  }
  assert.match(
    guard(
      ["apps/web/src/a.test.ts"],
      [
        {
          file: "apps/web/src/a.test.ts",
          line: `import { value } from "${upstream.runtimeIdentifiers[0]}shared";`,
        },
      ],
    ),
    /manual port/,
  );
  assert.match(guard([`apps/web/src/${upstream.runtimeIdentifiers[7]}`], []), /manual port/);
});

test("keeps internal names and upstream test fixtures", () => {
  const added = (file, line) => [{ file, line }];
  assert.equal(guard(["a.ts"], added("apps/web/src/a.ts", 'from "@hyakki/shared"')), "");
  assert.equal(guard(["a.ts"], added("apps/web/src/a.ts", "HYAKKI_PORT hyakki://")), "");
  assert.equal(guard(["a.ts"], added("apps/web/src/a.ts", 'title: "Hyakki"')), "");
  assert.equal(
    guard(
      ["a.ts"],
      added("apps/web/src/a.test.ts", `repo: "${new URL(upstream.repository).pathname.slice(1)}"`),
    ),
    "",
  );
});

test("reads the added lines of a patch with their files", () => {
  const patch = [
    "diff --git a/x.ts b/x.ts",
    "--- a/x.ts",
    "+++ b/x.ts",
    "@@ -1 +1 @@",
    "-old",
    "+new",
  ].join("\n");
  assert.deepEqual(addedLines(patch), [{ file: "x.ts", line: "new" }]);
});

test("lets upstream's name stay in test fixtures", () => {
  const fixture = "apps/server/src/testkit/fixtures/run/transcript.ndjson";
  assert.equal(guard([fixture], [{ file: fixture, line: `"${upstream.product} session"` }]), "");
});

test("holds back upstream package.json version bumps", () => {
  const added = [{ file: "apps/desktop/package.json", line: '  "version": "0.1.13",' }];
  assert.match(guard(["apps/desktop/package.json"], added), /package version/);
});

test("holds back dedicated vault, PIN and private-read code for manual porting", () => {
  for (const file of [
    "apps/server/src/secrets/SecretRequests.ts",
    "apps/server/src/auth/ServerSecretStore.ts",
    "apps/server/src/auth/VaultCipher.ts",
    "packages/contracts/src/localVault.ts",
    "packages/contracts/src/secretRequest.ts",
    "packages/client-runtime/src/secretRequest.ts",
    "apps/web/src/components/settings/LocalVaultSettings.tsx",
    "apps/web/src/components/settings/VaultPinDialog.tsx",
    "apps/web/src/components/settings/GmailVaultDialog.tsx",
    "apps/web/src/components/settings/privateVaultRoute.ts",
    "apps/web/src/components/chat/PrivateReadRequestCard.tsx",
    "apps/web/src/components/chat/SecretRequestCard.tsx",
  ]) {
    assert.match(guard([file], []), /only this fork/, file);
  }
});

function repository(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hyakki-upstream-fixes-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const directory = path.join(root, "repo");
  fs.mkdirSync(directory);
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
    fs.writeFileSync(path.join(directory, file), value);
  };
  const commit = (subject) => {
    git("add", ".");
    git("commit", "--allow-empty", "-m", subject);
    return git("rev-parse", "HEAD");
  };
  git("init", "-b", "main");
  git("config", "user.name", "Upstream fixture");
  git("config", "user.email", "upstream@example.test");
  git("config", "commit.gpgsign", "false");
  git("config", "core.hooksPath", path.join(root, "no-hooks"));
  write("apps/web/src/a.ts", "base\n");
  const base = commit("chore: baseline");
  git("branch", "upstream");
  write(".github/upstream-fixes/cursor", `${base}\n`);
  write(".github/upstream-fixes/skip", "abcdef123 # intentionally skipped\n");
  commit("chore: fork checkpoint");
  const run = () =>
    execFileSync(
      process.execPath,
      [
        path.join(__dirname, "upstream-fixes.cjs"),
        "upstream",
        "--summary",
        path.join(root, "summary.md"),
      ],
      { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  const read = (file) => fs.readFileSync(path.join(directory, file), "utf8");
  const exec = { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  return { base, git, write, commit, run, read, exec };
}

test("refuses a dirty worktree before touching local changes or the cursor", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  repo.write("apps/web/src/branding.ts", "upstream branding\n");
  repo.commit("fix(web): change branding");
  repo.git("switch", "main");
  repo.write("apps/web/src/a.ts", "uncommitted fork work\n");
  const before = repo.git("rev-parse", "HEAD");
  assert.throws(repo.run, /clean worktree/);
  assert.equal(repo.read("apps/web/src/a.ts"), "uncommitted fork work\n");
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${repo.base}\n`);
  assert.equal(repo.git("rev-parse", "HEAD"), before);
});

test("refuses a cursor outside upstream ancestry without changing history", (t) => {
  const repo = repository(t);
  repo.write(".github/upstream-fixes/cursor", `${repo.git("rev-parse", "HEAD")}\n`);
  const before = repo.commit("chore: invalid cursor");
  assert.throws(repo.run, /ancestor/);
  assert.equal(repo.git("rev-parse", "HEAD"), before);
  assert.equal(repo.git("status", "--porcelain"), "");
});

test("aborts a genuine conflict, keeps the fork version and applies the next safe fix", (t) => {
  const repo = repository(t);
  repo.write("apps/web/src/a.ts", "fork version\n");
  repo.commit("feat: fork behavior");
  repo.git("switch", "upstream");
  repo.write("apps/web/src/a.ts", "upstream version\n");
  repo.commit("fix(web): conflicting change");
  repo.write("apps/web/src/safe.ts", "safe fix\n");
  const last = repo.commit("fix(web): independent safe change");
  repo.git("switch", "main");
  const summary = repo.run();
  assert.match(summary, /Picked 1, did not apply 1/);
  assert.equal(repo.read("apps/web/src/a.ts"), "fork version\n");
  assert.equal(repo.read("apps/web/src/safe.ts"), "safe fix\n");
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${last}\n`);
  assert.equal(repo.read(".github/upstream-fixes/skip"), "abcdef123 # intentionally skipped\n");
  assert.equal(repo.git("status", "--porcelain"), "");
});

test("holds back a clean vault pick and keeps the following safe fix", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  repo.write("apps/server/src/secrets/LocalVault.ts", "upstream vault change\n");
  repo.commit("fix(server): replace vault behavior");
  repo.write("apps/web/src/safe.ts", "safe fix\n");
  const last = repo.commit("fix(web): independent safe change");
  repo.git("switch", "main");
  const summary = repo.run();
  assert.match(summary, /Picked 1, did not apply 0, held back 1/);
  assert.throws(() => repo.read("apps/server/src/secrets/LocalVault.ts"), { code: "ENOENT" });
  assert.equal(repo.read("apps/web/src/safe.ts"), "safe fix\n");
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${last}\n`);
  assert.equal(repo.git("status", "--porcelain"), "");
});

test("stops scanning at 120 commits and resumes the remaining fix on the next run", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  let checkpoint;
  for (let index = 0; index < 120; index++) checkpoint = repo.commit(`chore: checkpoint ${index}`);
  repo.write("apps/web/src/safe.ts", "later fix\n");
  const last = repo.commit("fix(web): after the scan budget");
  repo.git("switch", "main");
  assert.match(repo.run(), /1 upstream commits are left/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${checkpoint}\n`);
  assert.throws(() => repo.read("apps/web/src/safe.ts"), { code: "ENOENT" });
  assert.match(repo.run(), /Picked 1/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${last}\n`);
  assert.equal(repo.read(".github/upstream-fixes/skip"), "abcdef123 # intentionally skipped\n");
});

test("fails on a fatal cherry-pick error without advancing the cursor", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  repo.write("apps/web/src/a.ts", "upstream fix\n");
  repo.commit("fix(web): ordinary fix");
  repo.git("switch", "main");
  const before = repo.git("rev-parse", "HEAD");
  repo.git("config", "user.name", "");
  assert.throws(repo.run, /Could not cherry-pick/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${repo.base}\n`);
  assert.equal(repo.git("rev-parse", "HEAD"), before);
});

test("ports the scenario helper upstream still calls t3", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hyakki-port-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = "scripts/scenarios/keeps-prompt.e2e.ts";
  fs.mkdirSync(path.join(root, "scripts/scenarios"), { recursive: true });
  fs.writeFileSync(
    path.join(root, file),
    'import { test } from "./t3.ts";\ntest("x", async ({ t3, app }) => {\n  await t3.project("demo");\n  open("https://t3.codes");\n});\n',
  );
  assert.deepEqual(port([file, "apps/web/src/a.ts"], root), [file]);
  assert.equal(
    fs.readFileSync(path.join(root, file), "utf8"),
    'import { test } from "./hyakki.ts";\ntest("x", async ({ hyakki, app }) => {\n  await hyakki.project("demo");\n  open("https://t3.codes");\n});\n',
  );
  assert.deepEqual(port([file], root), []);
});

test("sends vault, owned paths and new or restyled UI to review, and lets logic fixes land", () => {
  const owners = readCodeOwners(
    "/apps/server/src/auth/ @owner\n**/*Vault* @owner\n/PRIVACY.md @owner\n",
  );
  const review = (files, lines = [], added = []) => reviewReason(files, lines, added, owners);
  assert.match(review(["apps/server/src/auth/session.ts"]), /owner's review/);
  assert.match(review(["apps/web/src/components/settings/VaultPin.tsx"]), /owner's review/);
  assert.match(
    review(["apps/web/src/a.ts"], [{ file: "apps/web/src/a.ts", line: "const vault = open();" }]),
    /touches the vault/,
  );
  assert.match(review(["apps/web/src/index.css"]), /styles/);
  assert.match(review(["apps/web/src/components/ui/button.tsx"]), /UI kit/);
  assert.match(
    review(["apps/web/src/components/NewPanel.tsx"], [], ["apps/web/src/components/NewPanel.tsx"]),
    /adds UI/,
  );
  assert.match(
    review(
      ["apps/web/src/components/Chat.tsx"],
      [{ file: "apps/web/src/components/Chat.tsx", line: '      <span className="truncate">' }],
    ),
    /layout/,
  );
  assert.equal(
    review(
      ["apps/web/src/components/Chat.tsx", "apps/web/src/lib/sort.ts"],
      [
        { file: "apps/web/src/components/Chat.tsx", line: "  const rows = useState<Row[]>([]);" },
        { file: "apps/web/src/lib/sort.ts", line: "return a < b ? -1 : 1;" },
      ],
    ),
    "",
  );
  assert.equal(
    review(
      ["apps/web/src/components/Chat.browser.test.tsx"],
      [{ file: "apps/web/src/components/Chat.browser.test.tsx", line: "<div className='x' />" }],
    ),
    "",
  );
});

test("keeps each batch to one kind and leaves the next kind for the following run", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  repo.write("apps/web/src/safe.ts", "safe fix\n");
  const safe = repo.commit("fix(web): safe logic");
  repo.write("apps/web/src/index.css", "body {}\n");
  const styled = repo.commit("fix(web): restyle");
  repo.write("apps/web/src/later.ts", "later\n");
  const later = repo.commit("fix(web): later logic");
  repo.git("switch", "main");
  const first = repo.run();
  assert.match(first, /Picked 1/);
  assert.match(first, /lands on `main` once CI passes/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${safe}\n`);
  assert.throws(() => repo.read("apps/web/src/index.css"), { code: "ENOENT" });
  const second = repo.run();
  assert.match(second, /Picked 1/);
  assert.match(second, /need an owner's review/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${styled}\n`);
  assert.match(repo.run(), /Picked 1/);
  assert.equal(repo.read(".github/upstream-fixes/cursor"), `${later}\n`);
  assert.equal(repo.git("status", "--porcelain"), "");
});

test("lists passed-over fixes in the manual ledger", (t) => {
  const repo = repository(t);
  repo.git("switch", "upstream");
  repo.write("apps/server/src/secrets/LocalVault.ts", "upstream vault change\n");
  repo.commit("fix(server): replace vault behavior");
  repo.git("switch", "main");
  repo.run();
  assert.match(
    repo.read(".github/upstream-fixes/manual"),
    /^# .*\n[0-9a-f]{12} # fix\(server\): replace vault behavior: changes apps\/server\/src\/secrets\/LocalVault\.ts/,
  );
});

test("verifies a batch from its commits, not its label", (t) => {
  const repo = repository(t);
  repo.git("config", "user.name", "github-actions[bot]");
  repo.git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
  repo.git("switch", "upstream");
  repo.write("apps/web/src/safe.ts", "safe fix\n");
  const fix = repo.commit("fix(web): safe logic");
  repo.git("switch", "main");
  const base = repo.git("rev-parse", "HEAD");
  repo.run();
  const verify = () =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [path.join(__dirname, "upstream-fixes.cjs"), "--verify", base, "HEAD"],
        repo.exec,
      ),
    );
  assert.deepEqual(verify(), { tier: "auto", reasons: [], picks: [fix] });
  repo.git("config", "user.email", "someone@example.test");
  repo.write("apps/web/src/other.ts", "by hand\n");
  repo.commit("feat(web): by hand");
  const checked = verify();
  assert.equal(checked.tier, "review");
  assert.match(checked.reasons[0], /is not an upstream pick/);
});
