import type { ModelSelection } from "@hyakki/contracts";

import type { ProviderInstanceEntry } from "../../providerInstances";

export interface ModelPreference {
  readonly provider?: string;
  readonly family: string;
}

const usable = (entry: ProviderInstanceEntry) =>
  entry.enabled && entry.isAvailable && entry.status !== "error";

/** The first usable model of the preferred family, trying the preferred provider first. */
export function pickPreferredModel(
  entries: ReadonlyArray<ProviderInstanceEntry>,
  preference: ModelPreference | undefined,
): ModelSelection | null {
  const family = preference?.family.trim().toLowerCase();
  if (!family) return null;
  const candidates = entries.filter(usable);
  const ordered = [
    ...candidates.filter((entry) => entry.driverKind === preference?.provider),
    ...candidates.filter((entry) => entry.driverKind !== preference?.provider),
  ];
  for (const entry of ordered) {
    const model = entry.models.find(
      (item) =>
        !item.isLegacy &&
        [item.slug, item.name, ...(item.aliases ?? [])].some((text) =>
          text.toLowerCase().includes(family),
        ),
    );
    if (model) return { instanceId: entry.instanceId, model: model.slug };
  }
  return null;
}
