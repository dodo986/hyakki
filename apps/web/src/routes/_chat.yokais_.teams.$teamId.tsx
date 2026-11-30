import type { EnvironmentId } from "@hyakki/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { YokaiTeamRoomPage } from "../components/yokai/YokaiTeamRoom";
import { useServerConfigs } from "../state/entities";
import { useConnectedEnvironmentIds } from "../state/environments";

interface YokaiTeamRoomSearch {
  readonly environmentId?: EnvironmentId;
}

export const Route = createFileRoute("/_chat/yokais_/teams/$teamId")({
  validateSearch: (raw: Record<string, unknown>): YokaiTeamRoomSearch =>
    typeof raw.environmentId === "string"
      ? { environmentId: raw.environmentId as EnvironmentId }
      : {},
  component: YokaiTeamRoomRoute,
});

function YokaiTeamRoomRoute() {
  const { teamId } = Route.useParams();
  const search = Route.useSearch();
  const configs = useServerConfigs();
  const connected = useConnectedEnvironmentIds();
  const holding = [...configs].flatMap(([environmentId, config]) =>
    config.settings.yokaiTeams.some((team) => team.id === teamId) ? [environmentId] : [],
  );
  const environmentId: EnvironmentId | null =
    holding.find((id) => id === search.environmentId) ?? holding[0] ?? connected[0] ?? null;
  const settings = environmentId === null ? undefined : configs.get(environmentId)?.settings;
  return (
    <YokaiTeamRoomPage
      environmentId={environmentId}
      team={settings?.yokaiTeams.find((team) => team.id === teamId)}
      yokais={settings?.yokais ?? []}
      connected={environmentId !== null && connected.includes(environmentId)}
    />
  );
}
