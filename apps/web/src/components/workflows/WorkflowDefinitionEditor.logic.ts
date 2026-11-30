/**
 * What a new version of the file on disk means for an editor holding `baseline`. A change that
 * lands while a save is out is never the save's own unless it is the saved text itself.
 */
export function diskChange(input: {
  readonly source: string;
  readonly baseline: string;
  readonly dirty: boolean;
  readonly saving: string | null;
}): "follow" | "stale" | "ignore" {
  if (input.saving !== null) return input.source === input.saving ? "ignore" : "stale";
  if (input.source === input.baseline) return "ignore";
  return input.dirty ? "stale" : "follow";
}

export interface DiskChange {
  readonly source: string;
}

export function expectedDefinitionSource(input: {
  readonly baseline: string;
  readonly stale: DiskChange | null;
  readonly newFile: boolean;
  readonly savedOnce: boolean;
}) {
  return input.stale?.source ?? (input.newFile && !input.savedOnce ? null : input.baseline);
}

export const staleAfterSave = (now: DiskChange | null, overwrote: DiskChange | null) =>
  now === overwrote ? null : now;
