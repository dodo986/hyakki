import type { ServerSettings, ThreadId } from "@hyakki/contracts";
import type * as Path from "effect/Path";

/** A team's files live in the server's state directory, never inside a project. */
export const yokaiTeamDirectory = (path: Path.Path, stateDir: string, teamId: string) =>
  path.join(stateDir, "yokai-teams", teamId);

export const yokaiTeamSharedFolder = (path: Path.Path, stateDir: string, teamId: string) =>
  path.join(yokaiTeamDirectory(path, stateDir, teamId), "shared");

export const yokaiTeamsForThread = (
  settings: Pick<ServerSettings, "yokais" | "yokaiTeams">,
  threadId: ThreadId,
) => {
  const owners = settings.yokais.filter((profile) => profile.threadId === threadId);
  const owner = owners.length === 1 ? owners[0] : undefined;
  return owner === undefined
    ? []
    : settings.yokaiTeams.filter((team) => team.memberIds.includes(owner.id));
};
