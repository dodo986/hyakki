import { USAGE_CONTRACT_VERSION } from "@hyakki/contracts";
import { mergeUsage, type EnvironmentUsage, type MergedUsage } from "@hyakki/shared/usageMerge";
import type { EnvironmentUsageStatus } from "./usage";

export function mergeAnsweredUsage(environments: readonly EnvironmentUsageStatus[]): MergedUsage {
  const answered: EnvironmentUsage[] = environments.flatMap((environment) =>
    environment.summary === null
      ? []
      : [
          {
            environmentId: environment.environmentId,
            label: environment.label,
            summary: environment.summary,
          },
        ],
  );
  return mergeUsage(
    answered,
    USAGE_CONTRACT_VERSION,
    environments.some((environment) => environment.summary === null),
  );
}
