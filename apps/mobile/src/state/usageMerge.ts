import { USAGE_CONTRACT_VERSION, type EnvironmentId, type UsageSummary } from "@hyakki/contracts";
import { mergeUsage, type EnvironmentUsage, type MergedUsage } from "@hyakki/shared/usageMerge";

export function mergeAnsweredUsage(
  environments: readonly {
    readonly environmentId: EnvironmentId;
    readonly label: string;
    readonly summary: UsageSummary | null;
  }[],
): MergedUsage {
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
