import type { ServerSettings, ThreadId } from "@hyakki/contracts";

export const allowedFolderPathsForThread = (
  settings: Pick<ServerSettings, "yokais">,
  threadId: ThreadId,
) => {
  const owners = settings.yokais.filter((profile) => profile.threadId === threadId);
  return owners.length > 1 ? [] : (owners[0]?.workspaceFolderPaths ?? undefined);
};
