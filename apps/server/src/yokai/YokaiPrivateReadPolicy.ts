import type { ServerSettings, ThreadId, VaultCredentialService } from "@hyakki/contracts";

export function permitsYokaiPrivateRead(
  profiles: ServerSettings["yokais"],
  threadId: ThreadId,
  service: VaultCredentialService,
) {
  const owners = profiles.filter((profile) => profile.threadId === threadId);
  return (
    owners.length === 0 ||
    (owners.length === 1 && !owners[0]?.disabledPrivateReadServices?.includes(service))
  );
}
