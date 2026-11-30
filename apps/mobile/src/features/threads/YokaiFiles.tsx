import type { ChatAttachment, EnvironmentId, ThreadId, YokaiFileCursor } from "@hyakki/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { FilePreviewModal, type FilePreviewSource } from "../../components/ui/FilePreviewModal";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";

type Target = { environmentId: EnvironmentId; yokaiId: string; threadId: ThreadId };

export function YokaiFiles({ target }: { target: Target }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<FilePreviewSource | null>(null);
  const show = (file: ChatAttachment) =>
    setPreview({
      kind: file.mimeType.toLowerCase().startsWith("image/")
        ? "image"
        : file.mimeType.toLowerCase() === "application/pdf"
          ? "pdf"
          : "document",
      name: file.name,
      mimeType: file.mimeType,
      environmentId: target.environmentId,
      resource: {
        _tag: "attachment",
        attachmentId: file.id,
        fileName: file.name,
        mimeType: file.mimeType,
      },
    });
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="min-h-11 justify-center"
      >
        <Text className="text-base font-hyakki-medium text-foreground">{gt("Files")}</Text>
      </Pressable>
      {open ? <FilePage target={target} onPreview={show} /> : null}
      <FilePreviewModal source={preview} onRequestClose={() => setPreview(null)} />
    </View>
  );
}

function FilePage({
  target,
  before,
  onPreview,
}: {
  target: Target;
  before?: YokaiFileCursor;
  onPreview: (file: ChatAttachment) => void;
}) {
  const gt = useGT();
  const [more, setMore] = useState(false);
  const query = useEnvironmentQuery(
    serverEnvironment.yokaiFiles({
      environmentId: target.environmentId,
      input: { yokaiId: target.yokaiId, threadId: target.threadId, ...(before ? { before } : {}) },
    }),
  );
  return (
    <View className="gap-2">
      {query.isPending && !query.data ? (
        <Text className="text-sm text-foreground-muted">{gt("Loading files…")}</Text>
      ) : null}
      {query.error ? <Text className="text-sm text-foreground-muted">{query.error}</Text> : null}
      {query.isSuccess && !before && !query.data?.messages.length && !query.data?.nextCursor ? (
        <Text className="text-sm text-foreground-muted">{gt("No conversation files yet.")}</Text>
      ) : null}
      {query.data?.messages.flatMap((message) =>
        message.attachments.map((file) => (
          <Pressable
            key={`${message.itemId}:${file.id}`}
            accessibilityRole="button"
            accessibilityLabel={gt("Open {name}", { name: file.name })}
            onPress={() => onPreview(file)}
            className="min-h-11 justify-center rounded-xl bg-card px-3 py-2"
          >
            <Text className="text-sm text-foreground">{file.name}</Text>
          </Pressable>
        )),
      )}
      {query.data?.nextCursor ? (
        more ? (
          <FilePage target={target} before={query.data.nextCursor} onPreview={onPreview} />
        ) : (
          <Button label={gt("Show more")} tone="secondary" onPress={() => setMore(true)} />
        )
      ) : null}
      {!before ? (
        <Button
          label={gt("Refresh")}
          tone="secondary"
          disabled={query.isPending}
          onPress={() => {
            setMore(false);
            query.refresh();
          }}
        />
      ) : null}
    </View>
  );
}
