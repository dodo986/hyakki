import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { OniTeamMessagesResult, OniTeamsResult } from "./oniTeams.ts";
const decodeTeams = Schema.decodeUnknownSync(OniTeamsResult);
const decodeMessages = Schema.decodeUnknownSync(OniTeamMessagesResult);

it("retains the daemon's reporting identities without treating them as profile conversations", () => {
  const result = decodeTeams({
    teams: [
      {
        id: "team-a",
        name: "Research",
        purpose: "Investigate",
        folder: "/work",
        created: "2026-11-29T00:00:00Z",
        updated: "2026-11-29T00:00:00Z",
        members: [
          { id: "lead", name: "Kappa", title: "Lead", lead: true },
          { id: "reviewer", name: "Tengu", title: "Reviewer", reportsTo: "lead" },
        ],
      },
    ],
  });
  expect(result.teams?.[0]?.members?.[1]?.reportsTo).toBe("lead");
  expect(decodeTeams({ teams: null }).teams).toBeNull();
});

it("preserves message routing, delivery, retirement and pagination", () => {
  const result = decodeMessages({
    messages: [
      {
        id: "m1",
        team: "team-a",
        task: "task-a",
        from: "reviewer",
        to: "lead",
        member: "peer",
        kind: "help",
        title: "Review",
        body: "Please help",
        created: "2026-11-29T00:00:00Z",
        delivered: true,
        sourceSession: "session-origin",
        retired: true,
      },
    ],
    next: "cursor",
  });
  expect(result.messages?.[0]).toMatchObject({
    from: "reviewer",
    to: "lead",
    member: "peer",
    delivered: true,
    sourceSession: "session-origin",
    retired: true,
  });
  expect(result.next).toBe("cursor");
  expect(decodeMessages({ messages: null }).messages).toBeNull();
});
