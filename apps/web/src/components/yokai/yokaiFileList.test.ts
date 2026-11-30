import { TurnItemId, type YokaiFileMessage } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";
import { uniqueYokaiFiles } from "./yokaiFileList";

it("shows each attachment once, including across older pages", () => {
  const file = (id: string) => ({
    type: "file" as const,
    id,
    name: `${id}.txt`,
    mimeType: "text/plain",
    sizeBytes: 12,
  });
  const page: YokaiFileMessage[] = [
    { itemId: TurnItemId.make("new"), ordinal: 2, attachments: [file("one"), file("two")] },
    { itemId: TurnItemId.make("old"), ordinal: 1, attachments: [file("one")] },
  ];
  const first = uniqueYokaiFiles(page, new Set());
  expect(first.files.map(({ attachment }) => attachment.id)).toEqual(["one", "two"]);
  const next = uniqueYokaiFiles(
    [{ ...page[1]!, attachments: [file("two"), file("three")] }],
    first.seen,
  );
  expect(next.files.map(({ attachment }) => attachment.id)).toEqual(["three"]);
  expect([...first.seen]).toEqual(["one", "two"]);
});
