import type { ChatAttachment, YokaiFileMessage } from "@hyakki/contracts";

export function uniqueYokaiFiles(
  messages: ReadonlyArray<YokaiFileMessage>,
  previouslySeen: ReadonlySet<string>,
) {
  const seen = new Set(previouslySeen);
  const files: Array<{ readonly itemId: string; readonly attachment: ChatAttachment }> = [];
  for (const message of messages) {
    for (const attachment of message.attachments) {
      if (seen.has(attachment.id)) continue;
      seen.add(attachment.id);
      files.push({ itemId: message.itemId, attachment });
    }
  }
  return { files, seen };
}
