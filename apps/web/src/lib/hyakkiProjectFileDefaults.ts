import {
  HYAKKI_PROJECT_FILE_NAME,
  type EnvironmentId,
  type ProjectReadFileResult,
  type HyakkiProjectFile,
} from "@hyakki/contracts";
import { parseHyakkiProjectFile } from "@hyakki/shared/hyakkiProjectFile";
import { executeAtomQuery } from "@hyakki/client-runtime/state/runtime";
import { AsyncResult } from "effect/reactivity";

import {
  getProjectFileQueryAtom,
  resolveProjectFileQueryData,
} from "~/components/files/projectFilesQueryState";
import { appAtomRegistry } from "~/rpc/atomRegistry";

function toHyakkiProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  result: ProjectReadFileResult | null,
): HyakkiProjectFile | null {
  const data = resolveProjectFileQueryData(
    environmentId,
    workspaceRoot,
    HYAKKI_PROJECT_FILE_NAME,
    result,
  );
  if (data === null || data.exists === false || data.truncated) return null;
  return parseHyakkiProjectFile(data.contents);
}

export async function readHyakkiProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  signal?: AbortSignal,
): Promise<HyakkiProjectFile | null> {
  const result = await executeAtomQuery(
    appAtomRegistry,
    getProjectFileQueryAtom(environmentId, workspaceRoot, HYAKKI_PROJECT_FILE_NAME),
    { reportDefect: false, reportFailure: false, signal },
  );
  return toHyakkiProjectFile(
    environmentId,
    workspaceRoot,
    result._tag === "Success" ? result.value : null,
  );
}

/** The project's hyakki.json from an earlier read, or `undefined` when none has loaded yet. */
export function peekHyakkiProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): HyakkiProjectFile | null | undefined {
  const result = appAtomRegistry.get(
    getProjectFileQueryAtom(environmentId, workspaceRoot, HYAKKI_PROJECT_FILE_NAME),
  );
  return AsyncResult.isSuccess(result)
    ? toHyakkiProjectFile(environmentId, workspaceRoot, result.value)
    : undefined;
}
