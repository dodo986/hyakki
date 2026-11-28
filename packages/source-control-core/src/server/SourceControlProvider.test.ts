import { assert, it } from "@effect/vitest";

import {
  repositoryPathFromRemoteUrl,
  transportSafeSourceControlErrorValue,
} from "./SourceControlProvider.ts";

it("removes URL credentials, query parameters, and fragments from error transport values", () => {
  assert.strictEqual(
    transportSafeSourceControlErrorValue(
      "https://user:secret@example.test/org/repo/pull/42?token=secret#discussion",
    ),
    "https://example.test/org/repo/pull/42",
  );
});

it.each([
  ["git@github.com:HyakkiTools/hyakki.git", "HyakkiTools/hyakki"],
  ["github.com:HyakkiTools/hyakki.git", "HyakkiTools/hyakki"],
  ["gitlab.com:HyakkiTools/platform/hyakki", "HyakkiTools/platform/hyakki"],
  ["https://github.com/Ryoku-dev/hyakki.git", "Ryoku-dev/hyakki"],
  ["https://github.com/Ryoku-dev/hyakki.git?view=compact", "Ryoku-dev/hyakki"],
  ["https://github.com/Ryoku-dev/hyakki.git#section", "Ryoku-dev/hyakki"],
  ["C:/repos/hyakki", null],
])("reads the repository path of %s", (remoteUrl, expected) => {
  assert.strictEqual(repositoryPathFromRemoteUrl(remoteUrl), expected);
});
