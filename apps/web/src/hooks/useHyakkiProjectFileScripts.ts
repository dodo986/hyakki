import {
  HYAKKI_PROJECT_FILE_NAME,
  type EnvironmentId,
  type HyakkiProjectFile,
  type HyakkiProjectFileScript,
} from "@hyakki/contracts";
import { parseHyakkiProjectFile } from "@hyakki/shared/hyakkiProjectFile";

import { useProjectFileQuery } from "~/components/files/projectFilesQueryState";

const NO_SCRIPTS: ReadonlyArray<HyakkiProjectFileScript> = [];

export interface HyakkiProjectFileState {
  status: "loading" | "missing" | "invalid" | "valid";
  file: HyakkiProjectFile | null;
  scripts: ReadonlyArray<HyakkiProjectFileScript>;
  refresh: () => void;
}

export function useHyakkiProjectFileState(
  environmentId: EnvironmentId,
  cwd: string | null,
): HyakkiProjectFileState {
  const query = useProjectFileQuery(
    environmentId,
    cwd ?? "",
    HYAKKI_PROJECT_FILE_NAME,
    cwd !== null,
  );
  const contents = query.data && !query.data.truncated ? query.data.contents : null;
  const isPending = query.isPending;
  const refresh = query.refresh;
  if (contents === null) {
    return {
      status: isPending ? "loading" : "missing",
      file: null,
      scripts: NO_SCRIPTS,
      refresh,
    } as const;
  }
  const file = parseHyakkiProjectFile(contents);
  if (file === null) {
    return { status: "invalid", file: null, scripts: NO_SCRIPTS, refresh } as const;
  }
  return { status: "valid", file, scripts: file.scripts ?? NO_SCRIPTS, refresh } as const;
}
