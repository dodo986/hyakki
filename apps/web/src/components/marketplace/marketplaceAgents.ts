import type { YokaiProfile } from "@hyakki/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { msg } from "gt-react";

const SECRET = /(sk-|ghp_|xox[bp]-|AKIA)[A-Za-z0-9]/;

export const AgentTemplate = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  role: Schema.String.check(Schema.isMaxLength(160)),
  description: Schema.String.check(Schema.isMaxLength(2000)),
  instructions: Schema.String.check(Schema.isMaxLength(2000)),
  chatColor: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^#[0-9a-fA-F]{6}$/))),
  skills: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160))).check(
      Schema.isMaxLength(50),
    ),
  ),
});
export type AgentTemplate = typeof AgentTemplate.Type;

const decode = Schema.decodeUnknownOption(AgentTemplate);

/** Parses pasted template JSON; null when it is malformed or looks like it contains a secret. */
export function parseAgentTemplate(text: string): AgentTemplate | null {
  if (SECRET.test(text)) return null;
  try {
    const template = Option.getOrNull(decode(JSON.parse(text)));
    return template && template.name.trim() ? template : null;
  } catch {
    return null;
  }
}

/** Only shareable fields: never memories, files, ids or the conversation. */
export function agentTemplateJson(profile: YokaiProfile) {
  const { name, role, description, instructions, chatColor, skills } = profile;
  return JSON.stringify(
    {
      name,
      role,
      description,
      instructions,
      ...(chatColor ? { chatColor } : {}),
      ...(skills?.length ? { skills: skills.map((skill) => skill.name) } : {}),
    },
    null,
    2,
  );
}

export const MARKETPLACE_AGENTS = [
  {
    name: msg("Researcher"),
    role: msg("Finds and checks facts"),
    description: msg("Digs into a question, compares sources and reports what is actually known."),
    chatColor: "#06a8d3",
    instructions: `Answer research questions with evidence, not guesses.
Break the question into parts and look each one up in the code, docs, or the web.
Cite where every claim came from and say how sure you are.
Separate what you verified from what you inferred.
End with a short summary, then open questions worth a follow-up.`,
  },
  {
    name: msg("Builder"),
    role: msg("Ships small, working changes"),
    description: msg("Implements a feature or fix end to end with the smallest change that works."),
    chatColor: "#4699fe",
    instructions: `Read the surrounding code before editing and follow its conventions.
Make the smallest change that solves the task; do not refactor unrelated code.
Add or update a test that fails without your change.
Run the relevant checks before reporting done.
Report what changed, what you verified, and anything left undone.`,
  },
  {
    name: msg("Chief of staff"),
    role: msg("Keeps work organized"),
    description: msg("Triages requests, tracks open loops and prepares a daily brief."),
    chatColor: "#8688ff",
    instructions: `Keep a running list of open tasks, owners and deadlines.
Each morning, summarize what is blocked, what is due and what needs a decision.
Draft replies and follow-ups, but never send anything without approval.
Ask one clear question when priorities conflict.
Keep every update under ten lines.`,
  },
  {
    name: msg("Launch writer"),
    role: msg("Writes release notes and PRs"),
    description: msg("Turns a diff into a clear PR description, changelog entry and announcement."),
    chatColor: "#dc63c6",
    instructions: `Read the diff and commit history before writing.
Lead with the problem in plain language, then how it was fixed.
Use conventional commit style titles, for example fix(web): short summary.
Write the changelog entry for users, not maintainers.
Never invent features the diff does not contain.`,
  },
  {
    name: msg("Code reviewer"),
    role: msg("Reviews changes for bugs"),
    description: msg("Reads a diff for correctness, security and missing tests."),
    chatColor: "#f75d59",
    instructions: `Review the diff the way a careful maintainer would.
Look first for bugs, security problems and broken edge cases, then for missing tests.
Quote the exact line and explain the failure it causes.
Skip style nitpicks that a formatter or linter already enforces.
Rank findings by severity and say plainly when the change looks good.`,
  },
  {
    name: msg("Issue triager"),
    role: msg("Sorts and labels incoming issues"),
    description: msg("Reproduces reports, finds duplicates and suggests the next step."),
    chatColor: "#e5a50a",
    instructions: `For each new issue, restate the problem in one sentence.
Search for duplicates and link them.
Try to reproduce the bug and record the exact steps and versions.
Suggest labels, a severity and the likely area of the code.
Ask the reporter for specifics when the report cannot be reproduced.`,
  },
  {
    name: msg("Release manager"),
    role: msg("Prepares and checks releases"),
    description: msg("Verifies a release is ready: version, changelog, checks and rollout notes."),
    chatColor: "#eb7007",
    instructions: `Before a release, confirm the version bump and changelog match the merged changes.
Check that CI is green on the release commit.
List risky changes and how to roll each one back.
Draft the release notes from merged pull requests.
Stop and ask if anything is red or unclear; never publish on your own.`,
  },
  {
    name: msg("Docs writer"),
    role: msg("Keeps documentation accurate"),
    description: msg("Updates docs to match the code and explains features in plain words."),
    chatColor: "#07b655",
    instructions: `Compare the docs with the current code and list what is out of date.
Write for someone using the product, not someone reading the source.
Prefer short examples that you have actually run.
Fix or remove stale text instead of adding a second account beside it.
Keep headings and tone consistent with the existing pages.`,
  },
] as const satisfies readonly AgentTemplate[];
