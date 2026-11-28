import * as NodeAssert from "node:assert/strict";
import * as NodeTest from "node:test";
import { addedLineIssues, commentDensityIssue, messageIssues } from "./policy.mjs";

NodeTest.test("unchanged inherited comments survive a mechanical identifier rename", () => {
  const before = "// Why this invariant exists.\nexport const oldName = 1;\n";
  const after = "// Why this invariant exists.\nexport const newName = 1;\n";
  NodeAssert.equal(commentDensityIssue("existing.ts", after, before), undefined);
});

NodeTest.test("an inherited violation does not permit new comment-heavy code", () => {
  const before = "// An existing invariant.\nexport const value = 1;\n";
  const after = before + "// Another comment.\nexport const next = 2;\n";
  NodeAssert.match(commentDensityIssue("existing.ts", after, before), /maximum is 10%/);
});

NodeTest.test("replacing inherited comments does not grandfather new text", () => {
  const before = "// An inherited invariant.\nexport const value = 1;\n";
  const after = "// A newly written explanation.\nexport const value = 1;\n";
  NodeAssert.match(commentDensityIssue("existing.ts", after, before), /maximum is 10%/);
});

NodeTest.test("unchanged inline comments survive code edits", () => {
  const before = "export const oldName = 1; // An invariant.\n";
  const after = "export const newName = 2; // An invariant.\n";
  NodeAssert.equal(commentDensityIssue("existing.ts", after, before), undefined);
});

NodeTest.test("duplicating an inherited comment counts as new commentary", () => {
  const before = "// An invariant.\nexport const value = 1;\n";
  NodeAssert.match(commentDensityIssue("existing.ts", before + before, before), /maximum is 10%/);
});

NodeTest.test("new files and previously compliant files keep the comment limit", () => {
  const after = "// A comment.\nexport const value = 1;\n";
  NodeAssert.match(commentDensityIssue("new.ts", after), /maximum is 10%/);
  NodeAssert.match(
    commentDensityIssue("existing.ts", after, "export const value = 1;\n"),
    /maximum is 10%/,
  );
});

NodeTest.test("commit message attribution checks remain active", () => {
  NodeAssert.equal(messageIssues("fix: use the selected repository").length, 0);
  NodeAssert.equal(
    messageIssues("fix: use the selected repository\n\nCo-authored-by: someone").length,
    1,
  );
});

NodeTest.test("deleting code never requires deleting an inherited comment", () => {
  const before = "// An invariant.\n" + "run();\n".repeat(9);
  const after = "// An invariant.\n" + "run();\n".repeat(8);
  NodeAssert.equal(commentDensityIssue("existing.ts", after, before), undefined);
});

NodeTest.test(
  "mechanical edits do not introduce unchanged inherited punctuation or fixture text",
  () => {
    const dash = String.fromCodePoint(0x2014);
    const diff = `diff --git a/old b/new\n--- a/old\n+++ b/new\n@@ -1 +1 @@\n-old name ${dash} existing text\n+new name ${dash} existing text\n`;
    NodeAssert.deepEqual(addedLineIssues(diff), []);
  },
);

NodeTest.test("new punctuation and attribution are still rejected in added lines", () => {
  const dash = String.fromCodePoint(0x2014);
  const diff = `diff --git a/file b/file\n--- a/file\n+++ b/file\n@@ -0,0 +1,2 @@\n+New text ${dash} more text\n+Co-authored-by: someone\n`;
  NodeAssert.equal(addedLineIssues(diff).length, 2);
});
