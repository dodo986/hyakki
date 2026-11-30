import { compactHyakkiMcpToolOutput } from "@hyakki/shared/toolOutput";
import { describe, expect, it } from "vite-plus/test";

import {
  summarizeHyakkiToolCalls,
  hyakkiToolOutcomeLabel,
  type HyakkiToolSummaryCall,
} from "./hyakkiToolSummary.ts";

function completed(input: unknown, output?: unknown): HyakkiToolSummaryCall {
  return { input, output, outcome: "completed" };
}

describe("summarizeHyakkiToolCalls", () => {
  it("describes Yokai table activity without including table data", () => {
    expect(
      summarizeHyakkiToolCalls("yokai-table-read", [
        completed({ sql: "SELECT secret FROM tasks" }, { rows: [["private"]] }),
      ]).label,
    ).toBe("Read Yokai tables");
    expect(
      summarizeHyakkiToolCalls("yokai-memory-write", [completed({ content: "private" }, {})]).label,
    ).toBe("Updated Yokai memories");
  });
  it("counts only Gmail messages returned by completed reads, including an empty list", () => {
    const input = { vaultTitle: "Private account", limit: 5 };
    const messages = [{ from: "Private sender", subject: "Private subject", snippet: "Private" }];
    const read = completed(input, { structuredContent: { status: "read", messages } });
    const empty = completed(input, { status: "read", messages: [] });
    expect(hyakkiToolOutcomeLabel("gmail-list-recent", read)).toBe("Read 1 Gmail message");
    expect(hyakkiToolOutcomeLabel("gmail-list-recent", empty)).toBe("Found no Gmail messages");
    expect(
      hyakkiToolOutcomeLabel(
        "gmail-list-recent",
        completed(input, { status: "displayed", count: 5 }),
      ),
    ).toBe("Read 5 Gmail messages");
    expect(
      summarizeHyakkiToolCalls("gmail-list-recent", [
        read,
        completed(input, { status: "read", messageCount: 2 }),
        empty,
        completed(input, { status: "declined", note: "Private" }),
        completed(input, { isError: true, structuredContent: read.output }),
      ]),
    ).toEqual({ label: "Read 3 Gmail messages", failedCount: 1 });
  });

  it("never announces a Gmail read from approval inputs, non-read outcomes or failures", () => {
    const input = { vaultTitle: "Private", limit: 5, status: "read", messageCount: 5 };
    for (const [status, label] of [
      ["declined", "Gmail request declined"],
      ["cancelled", "Gmail request cancelled"],
      ["timed_out", "Gmail request timed out"],
    ] as const) {
      const call = completed(input, { status, note: "Private", messages: [] });
      expect(hyakkiToolOutcomeLabel("gmail-list-recent", call)).toBe(label);
      expect(summarizeHyakkiToolCalls("gmail-list-recent", [call])).toEqual({
        label,
        failedCount: 0,
      });
    }
    const read = { status: "read", messages: [] };
    for (const call of [
      completed(input),
      completed(input, { status: "read" }),
      completed(input, { isError: true, structuredContent: read }),
      { input, output: read, outcome: "failed" },
      { input, output: read, outcome: "unfinished" },
    ] satisfies HyakkiToolSummaryCall[]) {
      expect(hyakkiToolOutcomeLabel("gmail-list-recent", call)).toBe(
        "Tried to list recent Gmail messages",
      );
    }
  });

  it("counts only displayed service items, not requested items or private rows", () => {
    const input = { vaultTitle: "Private", service: "gitlab", limit: 20 };
    expect(
      hyakkiToolOutcomeLabel(
        "connected-items",
        completed(input, { status: "displayed", count: 2 }),
      ),
    ).toBe("Displayed 2 items privately");
    expect(
      hyakkiToolOutcomeLabel(
        "connected-items",
        completed(input, { status: "declined", note: "Private" }),
      ),
    ).toBe("Request declined");
    expect(
      hyakkiToolOutcomeLabel(
        "connected-items",
        completed(input, { items: [{ label: "Private" }] }),
      ),
    ).toBe("Requested a private list");
  });

  it("reads provider result envelopes without treating JSON in the message as result data", () => {
    const result = { messageId: "message-1", threadId: "actual-thread" };
    const json = JSON.stringify(result);
    const outputs = [
      result,
      { structuredContent: result },
      [{ type: "text", text: json }],
      { content: [{ text: { text: json } }], isError: false },
      json,
    ];
    const calls = outputs.map((output) =>
      completed(
        {
          toolName: "hyakki_thread_send",
          args: { threadId: "input-thread", message: '{"threadId":"fake"}' },
        },
        output,
      ),
    );
    expect(summarizeHyakkiToolCalls("thread-send", calls).label).toBe("Sent 1 message to 1 thread");
    expect(
      summarizeHyakkiToolCalls("thread-send", [
        completed({ toolName: "hyakki_thread_send", args: { threadId: "input-thread" } }),
        completed({ threadId: "input-thread" }),
      ]).label,
    ).toBe("Sent 2 messages to 1 thread");
  });

  it("counts the pull requests batch link and unlink calls changed", () => {
    const urls = ["https://github.com/o/r/pull/1", "https://github.com/o/r/pull/1", "not-a-pr"];
    const links = completed({ urls }, { linkedCount: 1 });
    expect(summarizeHyakkiToolCalls("link-pr", [links, completed({ number: 3 })]).label).toBe(
      "Linked 2 pull requests",
    );
    expect(summarizeHyakkiToolCalls("link-pr", [completed({ urls }, {})]).label).toBe(
      "Linked pull requests",
    );
    const batch = completed({ states: ["merged"] }, { unlinkedCount: 2 });
    expect(summarizeHyakkiToolCalls("unlink-pr", [batch, completed({ number: 3 })]).label).toBe(
      "Unlinked 3 pull requests",
    );
    const uncounted = completed({ states: ["merged"] }, { isError: false });
    expect(summarizeHyakkiToolCalls("unlink-pr", [uncounted]).label).toBe("Unlinked pull requests");
  });

  it("tells opened and merged pull requests from found ones and auto-merges", () => {
    const create = (created: boolean) => completed({ title: "t" }, { number: 1, created });
    expect(summarizeHyakkiToolCalls("create-pr", [create(true)]).label).toBe(
      "Opened 1 pull request",
    );
    expect(summarizeHyakkiToolCalls("create-pr", [create(false)]).label).toBe(
      "Found 1 open pull request",
    );
    expect(summarizeHyakkiToolCalls("create-pr", [create(true), create(false)]).label).toBe(
      "Opened 1 pull request, found 1 open",
    );
    const merge = (auto: boolean, state: string) => completed({ auto }, { number: 1, state });
    expect(summarizeHyakkiToolCalls("merge-pr", [merge(false, "merged")]).label).toBe(
      "Merged 1 pull request",
    );
    expect(summarizeHyakkiToolCalls("merge-pr", [merge(false, "open")]).label).toBe(
      "Queued 1 pull request to merge",
    );
    expect(summarizeHyakkiToolCalls("merge-pr", [merge(true, "open")]).label).toBe(
      "Queued 1 pull request to merge",
    );
    expect(
      summarizeHyakkiToolCalls("merge-pr", [merge(true, "merged"), merge(true, "open")]).label,
    ).toBe("Merged 1 pull request, queued 1");
    expect(
      summarizeHyakkiToolCalls("review-pr", [completed({ verdict: "approve" }, {})]).label,
    ).toBe("Reviewed 1 pull request");
  });

  it("counts the checks a CI rerun restarted, and the ones the host refused", () => {
    const rerun = (...outcomes: boolean[]) =>
      completed(
        {},
        { checks: outcomes.map((outcome, index) => ({ name: `c${index}`, rerun: outcome })) },
      );
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerun(true, true)])).toEqual({
      label: "Re-ran 2 checks",
      failedCount: 0,
    });
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerun(true, false)])).toEqual({
      label: "Re-ran 1 check, 1 refused",
      failedCount: 1,
    });
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerun(false)])).toEqual({
      label: "Could not re-run 1 check",
      failedCount: 1,
    });
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerun()]).label).toBe(
      "Found no failed checks to re-run",
    );
  });

  it("preserves pull request summary outcomes after MCP tool output compaction", () => {
    const createExisting = completed(
      { title: "t" },
      compactHyakkiMcpToolOutput("hyakki.pull_request_create", {
        number: 1,
        repository: "o/r",
        url: "https://github.com/o/r/pull/1",
        created: false,
      }),
    );
    expect(summarizeHyakkiToolCalls("create-pr", [createExisting]).label).toBe(
      "Found 1 open pull request",
    );

    const mergeQueued = completed(
      { auto: false },
      compactHyakkiMcpToolOutput("hyakki.pull_request_merge", { number: 1, state: "open" }),
    );
    const mergeLanded = completed(
      { auto: true },
      compactHyakkiMcpToolOutput("hyakki.pull_request_merge", { number: 2, state: "merged" }),
    );
    expect(summarizeHyakkiToolCalls("merge-pr", [mergeQueued]).label).toBe(
      "Queued 1 pull request to merge",
    );
    expect(summarizeHyakkiToolCalls("merge-pr", [mergeLanded]).label).toBe("Merged 1 pull request");

    const guidesMixed = completed(
      {},
      compactHyakkiMcpToolOutput("hyakki.write_pull_request_guides", {
        guides: [
          { number: 1, outcome: "started", detail: null },
          { number: 2, outcome: "failed", detail: "Guides disabled" },
        ],
      }),
    );
    expect(summarizeHyakkiToolCalls("write-pr-guides", [guidesMixed])).toEqual({
      label: "Started 1 review guide, 1 failed",
      failedCount: 1,
    });

    const rerunMixed = completed(
      {},
      compactHyakkiMcpToolOutput("hyakki.ci_rerun", {
        checks: [
          { name: "test", rerun: true, detail: null },
          { name: "external", rerun: false, detail: "Cannot rerun" },
        ],
      }),
    );
    const rerunEmpty = completed({}, compactHyakkiMcpToolOutput("hyakki.ci_rerun", { checks: [] }));
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerunMixed])).toEqual({
      label: "Re-ran 1 check, 1 refused",
      failedCount: 1,
    });
    expect(summarizeHyakkiToolCalls("ci-rerun", [rerunEmpty]).label).toBe(
      "Found no failed checks to re-run",
    );
  });

  it("excludes failed and unfinished sends even if the provider reports completed", () => {
    const calls: HyakkiToolSummaryCall[] = [
      completed({ threadId: "success" }, { messageId: "ok", threadId: "success" }),
      completed(
        { threadId: "failed" },
        { isError: true, structuredContent: { threadId: "failed" } },
      ),
      completed({ threadId: "failed" }, [
        { type: "text", text: JSON.stringify({ _tag: "OrchestratorMcpFailure" }) },
      ]),
      { input: { threadId: "cancelled" }, output: undefined, outcome: "unfinished" },
    ];
    expect(summarizeHyakkiToolCalls("thread-send", calls)).toEqual({
      label: "Sent 1 message to 1 thread",
      failedCount: 2,
    });
    expect(summarizeHyakkiToolCalls("thread-send", [calls[1]!])).toEqual({
      label: "Tried to send 1 message to 1 thread",
      failedCount: 1,
    });
  });

  it("does not confuse a child's failure or wait timeout with failure of the orchestration call", () => {
    const failedChild = { taskId: "task-1", status: "failed", summary: "command not found" };
    expect(
      summarizeHyakkiToolCalls("delegate", [
        completed({}, failedChild),
        completed({}, failedChild),
      ]),
    ).toEqual({
      label: "Delegated 1 task",
      failedCount: 0,
    });
    expect(
      summarizeHyakkiToolCalls(
        "task-status",
        Array.from({ length: 4 }, () => completed({ taskId: "task-1" }, failedChild)),
      ).label,
    ).toBe("Checked task status 4 times");
    expect(
      summarizeHyakkiToolCalls("thread-wait", [
        completed({ threadId: "thread-1" }, { threadId: "thread-1", timedOut: true }),
      ]),
    ).toEqual({
      label: "Waited on 1 thread",
      failedCount: 0,
    });
  });
});
