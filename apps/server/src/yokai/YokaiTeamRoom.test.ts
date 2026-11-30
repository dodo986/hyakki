import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProjectId, ThreadId, type YokaiProfile, type YokaiTeamRoomEvent } from "@hyakki/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import type { ThreadManagementSendInput } from "../orchestration-v2/ThreadManagementService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettings from "../serverSettings.ts";
import { liveThreadShell } from "../mcp/McpToolAccess.testkit.ts";
import * as YokaiTeamRoom from "./YokaiTeamRoom.ts";

const yokai = (id: string, name: string, threadId: string | null): YokaiProfile => ({
  id,
  name,
  role: "",
  description: "",
  instructions: "",
  projectId: ProjectId.make("project"),
  threadId: threadId === null ? null : ThreadId.make(threadId),
  modelSelection: null,
});
const settings = {
  yokais: [
    yokai("kappa", "Kappa", "thread:kappa"),
    yokai("tengu", "Tengu", "thread:tengu"),
    yokai("oni", "Oni", "thread:oni"),
  ],
  yokaiTeams: [
    { id: "night", name: "Night", purpose: "Ship the release", memberIds: ["kappa", "tengu"] },
  ],
};

const roomLayer = (sent: Array<ThreadManagementSendInput>) =>
  YokaiTeamRoom.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        ServerSettings.layerTest(settings),
        Layer.mock(ThreadManagement.ThreadManagementService)({
          getThreadShell: (threadId) => Effect.succeed(liveThreadShell(threadId)),
          sendToThread: (input) => Effect.sync(() => sent.push(input)).pipe(Effect.as({} as never)),
        }),
      ),
    ),
  );

const withRoom = <A, E>(
  use: (
    sent: Array<ThreadManagementSendInput>,
  ) => Effect.Effect<A, E, YokaiTeamRoom.YokaiTeamRoom | FileSystem.FileSystem | Path.Path>,
) => {
  const sent: Array<ThreadManagementSendInput> = [];
  return use(sent).pipe(
    Effect.provide(
      roomLayer(sent).pipe(
        Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "hyakki-yokai-team-" })),
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
  );
};

it.effect("a person's post wakes every member in its own conversation", () =>
  withRoom((sent) =>
    Effect.gen(function* () {
      const room = yield* YokaiTeamRoom.YokaiTeamRoom;
      yield* room.post({ teamId: "night", text: "Plan the release.", yokaiId: null });
      expect(sent.map((input) => input.threadId).toSorted()).toEqual([
        "thread:kappa",
        "thread:tengu",
      ]);
      expect(sent[0]!.text).toContain("The user wrote:\n\nPlan the release.");
      expect(sent[0]!.text).toContain("yokai_team_post");
      expect(sent.every((input) => input.mode === "queue")).toBe(true);
    }),
  ),
);

it.effect("a Yokai's post wakes the other members, not itself", () =>
  withRoom((sent) =>
    Effect.gen(function* () {
      const room = yield* YokaiTeamRoom.YokaiTeamRoom;
      const result = yield* room.postAsYokai({
        threadId: ThreadId.make("thread:kappa"),
        team: undefined,
        text: "I take the changelog.",
      });
      expect(sent.map((input) => input.threadId)).toEqual(["thread:tengu"]);
      expect(sent[0]!.senderThreadId).toBe("thread:kappa");
      expect(result.messages.at(-1)).toMatchObject({ author: "Kappa" });
    }),
  ),
);

it.effect("only members post, and only from a Yokai's conversation", () =>
  withRoom(() =>
    Effect.gen(function* () {
      const room = yield* YokaiTeamRoom.YokaiTeamRoom;
      const outsider = yield* room
        .post({ teamId: "night", text: "Hi", yokaiId: "oni" })
        .pipe(Effect.flip);
      expect(outsider.reason).toBe("not-member");
      const noTeam = yield* room
        .postAsYokai({ threadId: ThreadId.make("thread:oni"), team: undefined, text: "Hi" })
        .pipe(Effect.flip);
      expect(noTeam.reason).toBe("not-found");
      const coding = yield* room
        .readAsYokai({ threadId: ThreadId.make("thread:coding"), team: undefined, limit: 5 })
        .pipe(Effect.flip);
      expect(coding.reason).toBe("not-yokai");
    }),
  ),
);

it.effect(
  "the room stops waking members after six Yokai posts in a row, until the person posts",
  () =>
    withRoom((sent) =>
      Effect.gen(function* () {
        const room = yield* YokaiTeamRoom.YokaiTeamRoom;
        for (let round = 0; round < YokaiTeamRoom.YOKAI_TEAM_ROOM_PAUSE_AFTER + 2; round += 1)
          yield* room.post({
            teamId: "night",
            text: `Round ${round}`,
            yokaiId: round % 2 === 0 ? "kappa" : "tengu",
          });
        expect(sent).toHaveLength(YokaiTeamRoom.YOKAI_TEAM_ROOM_PAUSE_AFTER - 1);
        const { messages } = yield* room.snapshot("night");
        expect(messages.filter((message) => message.notice === true)).toHaveLength(1);
        sent.length = 0;
        yield* room.post({ teamId: "night", text: "Keep going.", yokaiId: null });
        yield* room.post({ teamId: "night", text: "On it.", yokaiId: "kappa" });
        expect(sent.map((input) => input.threadId)).toEqual([
          "thread:kappa",
          "thread:tengu",
          "thread:tengu",
        ]);
      }),
    ),
);

it.effect("subscribers get the room, then each post, and the log survives a restart", () => {
  const sent: Array<ThreadManagementSendInput> = [];
  const config = ServerConfig.layerTest(process.cwd(), { prefix: "hyakki-yokai-team-" });
  return Effect.gen(function* () {
    const events = yield* Effect.gen(function* () {
      const room = yield* YokaiTeamRoom.YokaiTeamRoom;
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const first = yield* room.snapshot("night");
      yield* fileSystem.writeFileString(path.join(first.folder, "plan.md"), "# Plan\n");
      const subscribed = yield* Deferred.make<void>();
      const collected = yield* room.changes("night").pipe(
        Stream.tap(() => Deferred.succeed(subscribed, undefined)),
        Stream.take(2),
        Stream.runCollect,
        Effect.forkChild,
      );
      yield* Deferred.await(subscribed);
      yield* room.post({ teamId: "night", text: "Read plan.md", yokaiId: null });
      return yield* Fiber.join(collected);
    }).pipe(Effect.provide(roomLayer(sent)));
    expect(events.map((event: YokaiTeamRoomEvent) => event._tag)).toEqual(["snapshot", "message"]);
    expect(events[1]).toMatchObject({ documents: [{ path: "plan.md", sizeBytes: 7 }] });
    const reloaded = yield* Effect.gen(function* () {
      const room = yield* YokaiTeamRoom.YokaiTeamRoom;
      return yield* room.snapshot("night");
    }).pipe(Effect.provide(roomLayer(sent)));
    expect(reloaded.messages.map((message) => message.text)).toEqual(["Read plan.md"]);
  }).pipe(Effect.provide(config.pipe(Layer.provideMerge(NodeServices.layer))));
});
