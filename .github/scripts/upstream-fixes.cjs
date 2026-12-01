// Cherry-picks upstream's non-breaking fix and perf commits after the cursor, ports the fork's
// renames, takes back out any that would undo this fork, and advances the cursor. A batch is all
// "auto" picks, which land once CI passes, or all "review" picks, which wait for an owner.
// Usage: node .github/scripts/upstream-fixes.cjs <upstream-ref> [--max N] [--summary FILE] [--result FILE]
//        node .github/scripts/upstream-fixes.cjs --verify <base> <head>

"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function readUpstreamProvenance(notice) {
  const record = notice.match(/<!-- upstream-provenance -->\s*```json\s*([\s\S]*?)```/);
  if (!record) throw new Error("NOTICE.md is missing its upstream provenance record.");
  const provenance = JSON.parse(record[1]);
  let repository;
  try {
    repository = new URL(provenance.repository);
  } catch {
    throw new Error("The attributed upstream repository must be a GitHub HTTPS URL.");
  }
  if (
    repository.protocol !== "https:" ||
    repository.hostname !== "github.com" ||
    repository.username ||
    repository.password ||
    repository.search ||
    repository.hash ||
    !/^\/[\w.-]+\/[\w.-]+$/.test(repository.pathname)
  )
    throw new Error("The attributed upstream repository must be a GitHub HTTPS URL.");
  if (
    typeof provenance.product !== "string" ||
    !provenance.product.trim() ||
    ![provenance.hosts, provenance.runtimeIdentifiers].every(
      (items) =>
        Array.isArray(items) &&
        items.length > 0 &&
        items.every((item) => typeof item === "string" && item.trim().length > 0),
    )
  )
    throw new Error(
      "The upstream provenance must name its product, hosts and runtime identifiers.",
    );
  return provenance;
}

const provenance = readUpstreamProvenance(
  fs.readFileSync(path.join(__dirname, "../../NOTICE.md"), "utf8"),
);
const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const runtimePattern = new RegExp(provenance.runtimeIdentifiers.map(escaped).join("|"));

const STATE_DIR = ".github/upstream-fixes";
const CURSOR_FILE = path.join(STATE_DIR, "cursor");
const SKIP_FILE = path.join(STATE_DIR, "skip");
const MANUAL_FILE = path.join(STATE_DIR, "manual");
const CURSOR_SUBJECT = "chore(upstream): look at upstream fixes up to ";

// Areas the fork does not carry; a fix scoped only to them is not ours to take.
const EXCLUDED_SCOPES = new Set(["mobile", "marketing", "relay", "release", "ci", "infra"]);
// Paths that only matter to upstream's own infrastructure and release process.
const EXCLUDED_PATHS = [".github/", "apps/mobile/", "apps/marketing/", "infra/"];

const SUBJECT = /^(fix|perf)(?:\(([^)]*)\))?(!)?:\s/;

// Files only this fork writes: its privacy promise, its telemetry no-ops and its branding.
const PROTECTED_FILES = new Set([
  "PRIVACY.md",
  "NOTICE",
  "NOTICE.md",
  "LICENSE",
  "LICENSE.md",
  "apps/server/src/cloud/publicConfig.ts",
  "apps/web/src/cloud/publicConfig.ts",
  "apps/server/src/telemetry/AnalyticsService.ts",
  "apps/server/src/telemetry/Identify.ts",
  "packages/shared/src/relayTracing.ts",
  "apps/mobile/src/features/observability/observe.ts",
  "apps/web/src/branding.ts",
  "apps/web/src/legalLinks.ts",
  "apps/server/src/auth/ServerSecretStore.ts",
  "apps/server/src/auth/VaultCipher.ts",
  "packages/contracts/src/localVault.ts",
  "packages/contracts/src/secretRequest.ts",
  "packages/client-runtime/src/secretRequest.ts",
  "apps/web/src/components/settings/LocalVaultSettings.tsx",
  "apps/web/src/components/settings/GmailVaultDialog.tsx",
  "apps/web/src/components/settings/GmailVaultRoute.ts",
  "apps/web/src/components/settings/privateVaultRoute.ts",
  "apps/web/src/components/chat/PrivateReadRequestCard.tsx",
  "apps/web/src/components/chat/SecretRequestCard.tsx",
  "apps/web/src/components/chat/composerVaultMentions.ts",
  "apps/web/src/components/chat/useVaultApprovalToast.ts",
]);
const PROTECTED_PREFIXES = [
  "assets/",
  "apps/desktop/resources/startup/",
  "apps/server/src/secrets/",
  "apps/web/src/components/settings/Vault",
  "apps/web/src/components/chat/Vault",
];

// Text a fix must not add: upstream's name and hosts, and analytics or tracing services.
const FORBIDDEN = [
  {
    pattern: new RegExp(`\\b${escaped(provenance.product)}\\b`),
    reason: "upstream's product name",
    outsideTests: true,
  },
  { pattern: new RegExp(provenance.hosts.map(escaped).join("|"), "i"), reason: "an upstream host" },
  {
    pattern: /api\.axiom\.co|posthog|sentry\.io|segment\.io|mixpanel/i,
    reason: "a telemetry service",
  },
  {
    pattern: new RegExp(escaped(new URL(provenance.repository).pathname.slice(1))),
    reason: "upstream's repository",
    outsideTests: true,
  },
  {
    pattern: runtimePattern,
    reason: "an upstream runtime identifier; manual port needed",
    outsideTests: true,
  },
];

const TEST_FILE = /(^|\/)(test|tests|__tests__|fixtures?)\/|\.test\.[cm]?[jt]sx?$/;

/** Why a picked change would undo this fork, or "" when it is fine. */
function guard(files, addedLines) {
  for (const file of files) {
    if (runtimePattern.test(file)) return `changes legacy path ${file}; manual port needed`;
    if (PROTECTED_FILES.has(file) || PROTECTED_PREFIXES.some((prefix) => file.startsWith(prefix))) {
      return `changes ${file}, which only this fork writes`;
    }
  }
  for (const { file, line } of addedLines) {
    if (
      (file === "package.json" || file.endsWith("/package.json")) &&
      /^\s*"version"\s*:/.test(line)
    ) {
      return `changes package version in ${file}, which only this fork sets`;
    }
    for (const rule of FORBIDDEN) {
      if (
        rule.outsideTests &&
        TEST_FILE.test(file) &&
        !/\b(?:from|import|require)\s*(?:\(\s*)?["']/.test(line)
      )
        continue;
      if (rule.pattern.test(line)) return `adds ${rule.reason} to ${file}`;
    }
  }
  return "";
}

/** Lines a commit adds, with the file each lands in, from `git show -U0` output. */
function addedLines(patch) {
  const lines = [];
  let file = "";
  for (const line of patch.split("\n")) {
    if (line.startsWith("+++ ")) file = line.replace(/^\+\+\+ (b\/)?/, "");
    else if (line.startsWith("+") && file && file !== "/dev/null")
      lines.push({ file, line: line.slice(1) });
  }
  return lines;
}

// Names upstream still uses for helpers this fork renamed; applied to the files a pick changes.
const PORTS = [
  {
    files: /^scripts\/scenarios\/[^/]+\.ts$/,
    from: /(["'])\.\/t3(-mobile)?\.ts\1/g,
    to: "$1./hyakki$2.ts$1",
  },
  {
    files: /^scripts\/scenarios\/[^/]+\.e2e\.ts$/,
    from: /\bt3(?=\.[a-z]\w*\(|\s*[,}])/g,
    to: "hyakki",
  },
];

/** Rewrites upstream names in place; returns the files it changed. */
function port(files, root = ".") {
  const changed = [];
  for (const file of files) {
    const rules = PORTS.filter((rule) => rule.files.test(file));
    const target = path.join(root, file);
    if (rules.length === 0 || !fs.existsSync(target)) continue;
    const before = fs.readFileSync(target, "utf8");
    const after = rules.reduce((text, rule) => text.replace(rule.from, rule.to), before);
    if (after !== before) {
      fs.writeFileSync(target, after);
      changed.push(file);
    }
  }
  return changed;
}

/** CODEOWNERS entries as path tests; an owned path needs an owner's review. */
function readCodeOwners(text) {
  const patterns = [];
  for (const line of text.split("\n")) {
    const pattern = line.replace(/#.*/, "").trim().split(/\s+/)[0];
    if (!pattern) continue;
    const anchored = pattern.startsWith("/") || pattern.slice(0, -1).includes("/");
    const body = pattern
      .replace(/^\//, "")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\?/g, "[^/]")
      .replace(/\*\*\//g, "\u0000")
      .replace(/\*/g, "[^/]*")
      .replace(/\u0000/g, "(?:.*/)?");
    const tail = pattern.endsWith("/") ? ".*" : "(?:/.*)?";
    patterns.push(new RegExp(`^${anchored ? "" : "(?:.*/)?"}${body}${tail}$`));
  }
  return patterns;
}

const CODE_OWNERS = fs.existsSync(path.join(__dirname, "../CODEOWNERS"))
  ? readCodeOwners(fs.readFileSync(path.join(__dirname, "../CODEOWNERS"), "utf8"))
  : [];
const VAULT_TEXT = /\bvault\b|\bsecretRef\b/i;
const UI_SOURCE = /^apps\/(?:web|desktop)\/src\/.*\.tsx$/;
const JSX = /(?:^|[\s({[>=?:,&|])<[A-Za-z][\w.]*(?:[\s/>]|$)|\bclass(?:Name)?=/;

/** Why a pick needs an owner's review before it lands, or "" when CI is enough. */
function reviewReason(files, addedLines, addedFiles = [], owners = CODE_OWNERS) {
  for (const file of files) {
    if (owners.some((owner) => owner.test(file)))
      return `changes ${file}, which needs an owner's review`;
  }
  for (const { file, line } of addedLines) {
    if (!TEST_FILE.test(file) && VAULT_TEXT.test(line)) return `touches the vault in ${file}`;
  }
  for (const file of files) {
    if (TEST_FILE.test(file)) continue;
    if (file.endsWith(".css")) return `changes styles in ${file}`;
    if (file.startsWith("apps/web/src/components/ui/"))
      return `changes the shared UI kit in ${file}`;
    if (addedFiles.includes(file) && UI_SOURCE.test(file)) return `adds UI in ${file}`;
  }
  for (const { file, line } of addedLines) {
    if (UI_SOURCE.test(file) && !TEST_FILE.test(file) && JSX.test(line))
      return `changes the layout of ${file}`;
  }
  return "";
}

function classify(commit) {
  const match = SUBJECT.exec(commit.subject);
  if (!match) return { take: false, reason: "not a fix" };
  if (match[3] || /^BREAKING[ -]CHANGE:/m.test(commit.body))
    return { take: false, reason: "breaking" };
  const scopes = (match[2] || "")
    .split(/[,/]/)
    .map((scope) => scope.trim())
    .filter(Boolean);
  if (scopes.length > 0 && scopes.every((scope) => EXCLUDED_SCOPES.has(scope))) {
    return { take: false, reason: `scope ${scopes.join(",")}` };
  }
  if (commit.files.some((file) => file.startsWith(".github/"))) {
    return { take: false, reason: "touches .github" };
  }
  if (
    commit.files.length > 0 &&
    commit.files.every((file) => EXCLUDED_PATHS.some((prefix) => file.startsWith(prefix)))
  ) {
    return { take: false, reason: "only upstream-only paths" };
  }
  return { take: true, reason: "" };
}

function readSkip(text) {
  const skip = new Set();
  for (const line of text.split("\n")) {
    const sha = line.replace(/#.*/, "").trim();
    if (/^[0-9a-f]{7,40}$/.test(sha)) skip.add(sha);
  }
  return skip;
}

function skipped(skip, sha) {
  for (const prefix of skip) if (sha.startsWith(prefix)) return true;
  return false;
}

function git(args, options = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  }).trim();
}

function readCommit(sha) {
  const [subject, ...body] = git(["show", "-s", "--format=%s%n%b", sha]).split("\n");
  const files = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "-m", "--root", sha])
    .split("\n")
    .filter(Boolean);
  return { sha, subject, body: body.join("\n"), files };
}

const MAX_PICKS = 12;
const MAX_SCANNED = 120;

function batchSize(value) {
  if (!/^(?:[1-9]|1[0-2])$/.test(value)) {
    throw new Error(`--max must be an integer from 1 to ${MAX_PICKS}`);
  }
  return Number(value);
}

function main(argv) {
  const upstream = argv[0];
  if (!upstream)
    throw new Error("usage: upstream-fixes.cjs <upstream-ref> [--max N] [--summary FILE]");
  const option = (name, fallback) => {
    const at = argv.indexOf(name);
    return at >= 0 && argv[at + 1] ? argv[at + 1] : fallback;
  };
  const max = batchSize(option("--max", String(MAX_PICKS)));
  const summaryFile = option("--summary", "");
  if (git(["status", "--porcelain", "--untracked-files=normal"])) {
    throw new Error("Upstream fixes require a clean worktree; commit or stash local work first.");
  }
  const cursor = fs.readFileSync(CURSOR_FILE, "utf8").trim();
  try {
    git(["merge-base", "--is-ancestor", cursor, upstream]);
  } catch (cause) {
    throw new Error(
      `The upstream cursor must be an ancestor of ${upstream}. Check the fetched ref.`,
      {
        cause,
      },
    );
  }
  const skip = fs.existsSync(SKIP_FILE) ? readSkip(fs.readFileSync(SKIP_FILE, "utf8")) : new Set();
  const range = git([
    "rev-list",
    "--reverse",
    "--no-merges",
    "--first-parent",
    `${cursor}..${upstream}`,
  ])
    .split("\n")
    .filter(Boolean);

  const picked = [];
  const conflicted = [];
  const guarded = [];
  const filtered = {};
  let tier = "";
  let last = cursor;
  for (const sha of range.slice(0, MAX_SCANNED)) {
    if (picked.length >= max) break;
    const commit = readCommit(sha);
    if (skipped(skip, sha)) {
      filtered.listed = (filtered.listed || 0) + 1;
      last = sha;
      continue;
    }
    const verdict = classify(commit);
    if (!verdict.take) {
      filtered[verdict.reason] = (filtered[verdict.reason] || 0) + 1;
      last = sha;
      continue;
    }
    const before = git(["rev-parse", "HEAD"]);
    try {
      git(["cherry-pick", "-x", "--empty=drop", sha]);
    } catch (cause) {
      if (!git(["diff", "--name-only", "--diff-filter=U"])) {
        throw new Error(`Could not cherry-pick ${sha}; the upstream cursor has not advanced.`, {
          cause,
        });
      }
      git(["cherry-pick", "--abort"]);
      conflicted.push(commit);
      last = sha;
      continue;
    }
    if (git(["rev-parse", "HEAD"]) === before) {
      last = sha;
      continue;
    }
    const files = git(["diff", "--name-only", before, "HEAD"]).split("\n").filter(Boolean);
    const ported = port(files);
    if (ported.length) {
      git(["add", "--", ...ported]);
      git(["commit", "--amend", "--no-edit", "--no-verify"]);
    }
    const lines = addedLines(git(["diff", "-U0", before, "HEAD"]));
    const why = guard(files, lines);
    if (why) {
      git(["reset", "--hard", before]);
      guarded.push({ ...commit, why });
      last = sha;
      continue;
    }
    const added = git(["diff", "--name-only", "--diff-filter=A", before, "HEAD"]).split("\n");
    const review = reviewReason(files, lines, added);
    const kind = review ? "review" : "auto";
    // A batch is one kind, so safe fixes never wait behind one that needs a person.
    if (tier && kind !== tier) {
      git(["reset", "--hard", before]);
      break;
    }
    tier = kind;
    picked.push({ ...commit, review, ported });
    last = sha;
  }

  const manual = [
    ...conflicted.map((commit) => `${commit.sha.slice(0, 12)} # ${commit.subject}: did not apply`),
    ...guarded.map((commit) => `${commit.sha.slice(0, 12)} # ${commit.subject}: ${commit.why}`),
  ];
  if (manual.length) {
    const header = fs.existsSync(MANUAL_FILE)
      ? ""
      : "# Upstream fixes the picker passed over; port each by hand or delete its line.\n";
    fs.appendFileSync(MANUAL_FILE, header + manual.join("\n") + "\n");
  }
  if (last !== cursor) fs.writeFileSync(CURSOR_FILE, `${last}\n`);
  git(["add", CURSOR_FILE, ...[SKIP_FILE, MANUAL_FILE].filter((file) => fs.existsSync(file))]);
  if (git(["diff", "--cached", "--name-only"])) {
    git(["commit", "--no-verify", "-m", `${CURSOR_SUBJECT}${last.slice(0, 12)}`]);
  }

  const remaining = range.length - range.indexOf(last) - 1;
  const lines = [
    `Upstream fixes from \`${cursor.slice(0, 12)}\` to \`${last.slice(0, 12)}\`.`,
    "",
    `Picked ${picked.length}, did not apply ${conflicted.length}, held back ${guarded.length}, left out ${Object.values(filtered).reduce((a, b) => a + b, 0)}.`,
  ];
  if (tier === "auto")
    lines.push("", "These picks need no owner review: the batch lands on `main` once CI passes.");
  if (tier === "review")
    lines.push(
      "",
      "These picks need an owner's review. Approve the pull request and it lands on `main` once CI passes.",
    );
  if (remaining > 0) lines.push("", `${remaining} upstream commits are left for the next run.`);
  if (picked.length) {
    lines.push("", "### Picked", "");
    for (const commit of picked) {
      const notes = [
        commit.review,
        commit.ported.length ? `ported ${commit.ported.join(", ")}` : "",
      ];
      const note = notes.filter(Boolean).join("; ");
      lines.push(`- ${commit.sha.slice(0, 12)} ${commit.subject}${note ? `: ${note}` : ""}`);
    }
  }
  if (conflicted.length) {
    lines.push("", "### Did not apply (listed in `.github/upstream-fixes/manual`)", "");
    for (const commit of conflicted) lines.push(`- ${commit.sha.slice(0, 12)} ${commit.subject}`);
  }
  if (guarded.length) {
    lines.push(
      "",
      "### Held back (would undo this fork; listed in `.github/upstream-fixes/manual`)",
      "",
    );
    for (const commit of guarded)
      lines.push(`- ${commit.sha.slice(0, 12)} ${commit.subject}: ${commit.why}`);
  }
  if (Object.keys(filtered).length) {
    lines.push("", "### Left out", "");
    for (const [reason, count] of Object.entries(filtered)) lines.push(`- ${reason}: ${count}`);
  }
  const summary = lines.join("\n") + "\n";
  if (summaryFile) fs.writeFileSync(summaryFile, summary);
  const resultFile = option("--result", "");
  if (resultFile) fs.writeFileSync(resultFile, JSON.stringify({ tier, picked: picked.length }));
  process.stdout.write(summary);
  return { picked: picked.length, advanced: last !== cursor, tier };
}

/**
 * Rechecks every commit between base and head without trusting how the batch was labelled:
 * "auto" only when each is the bot's cursor update or a cherry-pick that still passes the guard
 * and needs no review. Lists the upstream commits picked, in order.
 */
function verify(base, head) {
  const reasons = [];
  const picks = [];
  const commits = git(["rev-list", "--reverse", `${base}..${head}`])
    .split("\n")
    .filter(Boolean);
  if (commits.length === 0) reasons.push("the batch has no commits");
  for (const sha of commits) {
    const [subject, committer, ...body] = git(["show", "-s", "--format=%s%n%ce%n%b", sha]).split(
      "\n",
    );
    const parents = git(["show", "-s", "--format=%P", sha]).split(" ").filter(Boolean);
    const files = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha])
      .split("\n")
      .filter(Boolean);
    const short = `${sha.slice(0, 12)} ${subject}`;
    const byBot = committer === BOT_EMAIL;
    if (parents.length !== 1) {
      reasons.push(`${short} is a merge commit`);
      continue;
    }
    if (byBot && subject.startsWith("chore(upstream): ")) {
      if (files.some((file) => !file.startsWith(`${STATE_DIR}/`)))
        reasons.push(`${short} changes more than the picker's state`);
      continue;
    }
    const origin = /\(cherry picked from commit ([0-9a-f]{40})\)/.exec(body.join("\n"));
    if (!byBot || !origin) {
      reasons.push(`${short} is not an upstream pick`);
      continue;
    }
    const lines = addedLines(git(["show", "-U0", "--format=", sha]));
    const added = git([
      "diff-tree",
      "--no-commit-id",
      "--name-only",
      "--diff-filter=A",
      "-r",
      sha,
    ]).split("\n");
    const why = guard(files, lines) || reviewReason(files, lines, added);
    if (why) reasons.push(`${short}: ${why}`);
    picks.push(origin[1]);
  }
  return { tier: reasons.length ? "review" : "auto", reasons, picks };
}

const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";

module.exports = {
  addedLines,
  batchSize,
  classify,
  guard,
  port,
  readCodeOwners,
  reviewReason,
  verify,
  readSkip,
  skipped,
  readUpstreamProvenance,
};

if (require.main === module) {
  if (process.argv.length === 3 && process.argv[2] === "--repository") {
    process.stdout.write(`${provenance.repository}.git\n`);
  } else if (process.argv[2] === "--verify") {
    process.stdout.write(`${JSON.stringify(verify(process.argv[3], process.argv[4]))}\n`);
  } else {
    main(process.argv.slice(2));
  }
}
