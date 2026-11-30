import type { YokaiProfile } from "@hyakki/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const SECRET = /(sk-|ghp_|xox[bp]-|AKIA)[A-Za-z0-9]/;

export const AgentTemplate = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  role: Schema.String.check(Schema.isMaxLength(160)),
  description: Schema.String.check(Schema.isMaxLength(2000)),
  instructions: Schema.String.check(Schema.isMaxLength(2000)),
  systemPrompt: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(8000))),
  modelPreference: Schema.optionalKey(
    Schema.Struct({
      provider: Schema.optionalKey(
        Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
      ),
      family: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
    }),
  ),
  memoryEnabled: Schema.optionalKey(Schema.Boolean),
  browserAccess: Schema.optionalKey(Schema.Boolean),
  computerAccess: Schema.optionalKey(Schema.Boolean),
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
  const {
    name,
    role,
    description,
    instructions,
    systemPrompt,
    memoryEnabled,
    browserAccess,
    computerAccess,
    modelSelection,
    chatColor,
    skills,
  } = profile;
  return JSON.stringify(
    {
      name,
      role,
      description,
      instructions,
      ...(systemPrompt ? { systemPrompt } : {}),
      ...(modelSelection ? { modelPreference: { family: modelSelection.model } } : {}),
      ...(memoryEnabled === undefined ? {} : { memoryEnabled }),
      ...(browserAccess === undefined ? {} : { browserAccess }),
      ...(computerAccess === undefined ? {} : { computerAccess }),
      ...(chatColor ? { chatColor } : {}),
      ...(skills?.length ? { skills: skills.map((skill) => skill.name) } : {}),
    },
    null,
    2,
  );
}

export { MARKETPLACE_AGENTS } from "./marketplaceAgentData";
