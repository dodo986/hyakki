import type { YokaiProfile } from "@hyakki/contracts";

export function yokaiSettingsPatch(
  original: YokaiProfile,
  draft: Pick<YokaiProfile, "name" | "role" | "description" | "instructions"> & {
    systemPrompt: string;
    chatColor: string | null;
    browserAccess: boolean;
    deviceAccess: boolean;
    memoryEnabled: boolean;
    skills: NonNullable<YokaiProfile["skills"]>;
  },
) {
  const name = draft.name.trim();
  const role = draft.role.trim();
  return {
    id: original.id,
    ...(name === original.name ? {} : { name }),
    ...(role === original.role ? {} : { role }),
    ...(draft.description === original.description ? {} : { description: draft.description }),
    ...(draft.instructions === original.instructions ? {} : { instructions: draft.instructions }),
    ...(draft.systemPrompt === (original.systemPrompt ?? "")
      ? {}
      : { systemPrompt: draft.systemPrompt }),
    ...(draft.chatColor === (original.chatColor ?? null) ? {} : { chatColor: draft.chatColor }),
    ...(draft.browserAccess === (original.browserAccess !== false)
      ? {}
      : { browserAccess: draft.browserAccess }),
    ...(draft.deviceAccess === (original.deviceAccess !== false)
      ? {}
      : { deviceAccess: draft.deviceAccess }),
    ...(draft.memoryEnabled === (original.memoryEnabled !== false)
      ? {}
      : { memoryEnabled: draft.memoryEnabled }),
    ...(JSON.stringify(draft.skills) === JSON.stringify(original.skills ?? [])
      ? {}
      : { skills: draft.skills }),
  };
}
