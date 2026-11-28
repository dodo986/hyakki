import type { PullRequestChangeBreakdown } from "@hyakki/contracts";
import { summarizeChangedFiles } from "@hyakki/shared/changedFileKind";
import type { ProviderFileStats } from "@hyakki/source-control-core/server/PullRequestProvider";

export function toChangeBreakdown(stats: ProviderFileStats): PullRequestChangeBreakdown {
  if (stats.truncated) return null;
  return summarizeChangedFiles(stats.files);
}
