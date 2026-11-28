import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { HyakkiProjectFile } from "@hyakki/contracts";

import { fromLenientJson } from "./schemaJson.ts";

export const HyakkiProjectFileFromJson = fromLenientJson(HyakkiProjectFile);

const decodeHyakkiProjectFile = Schema.decodeExit(HyakkiProjectFileFromJson);

export function parseHyakkiProjectFile(contents: string): HyakkiProjectFile | null {
  const decoded = decodeHyakkiProjectFile(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
}
