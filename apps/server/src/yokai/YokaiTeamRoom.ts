import {
  CommandId,
  MessageId,
  type ServerSettings,
  type ThreadId,
  YOKAI_TEAM_ROOM_WINDOW,
  type YokaiProfile,
  type YokaiTeam,
  type YokaiTeamDocument,
  YokaiTeamRoomError,
  type YokaiTeamRoomEvent,
  YokaiTeamRoomMessage,
  type YokaiTeamRoomSnapshot,
  type YokaiTeamRoomToolResult,
} from "@hyakki/contracts";
import { randomUuidV4 } from "@hyakki/provider-core/server/randomUuid";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import { DispatchModeLimit } from "../orchestration-v2/DispatchModeLimit.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettingsService from "../serverSettings.ts";
import { yokaiTeamDirectory, yokaiTeamSharedFolder } from "./yokaiTeamFolders.ts";

/** Yokai posts in a row, without the person, after which the room stops waking members. */
export const YOKAI_TEAM_ROOM_PAUSE_AFTER = 6;
const MAX_DOCUMENTS = 200;
const DEFAULT_TOOL_READ = 30;

export class YokaiTeamRoom extends Context.Service<
  YokaiTeamRoom,
  {
    readonly snapshot: (
      teamId: YokaiTeam["id"],
    ) => Effect.Effect<YokaiTeamRoomSnapshot, YokaiTeamRoomError>;
    /** Posts as the person (`yokaiId` null) or a member, then wakes the members who should answer. */
    readonly post: (input: {
      readonly teamId: YokaiTeam["id"];
      readonly text: string;
      readonly yokaiId: string | null;
    }) => Effect.Effect<YokaiTeamRoomMessage, YokaiTeamRoomError>;
    readonly changes: (
      teamId: YokaiTeam["id"],
    ) => Stream.Stream<YokaiTeamRoomEvent, YokaiTeamRoomError>;
    /** `yokai_team_read` and `yokai_team_post` for the Yokai whose conversation `threadId` is. */
    readonly readAsYokai: (input: {
      readonly threadId: ThreadId;
      readonly team: string | undefined;
      readonly limit: number | undefined;
    }) => Effect.Effect<YokaiTeamRoomToolResult, YokaiTeamRoomError>;
    readonly postAsYokai: (input: {
      readonly threadId: ThreadId;
      readonly team: string | undefined;
      readonly text: string;
    }) => Effect.Effect<YokaiTeamRoomToolResult, YokaiTeamRoomError>;
  }
>()("hyakki/yokai/YokaiTeamRoom") {}

const MessageLine = Schema.fromJsonString(YokaiTeamRoomMessage);
const decodeMessage = Schema.decodeUnknownOption(MessageLine);
const encodeMessage = Schema.encodeEffect(MessageLine);

const isYokaiPost = (message: YokaiTeamRoomMessage) =>
  message.authorYokaiId !== null && message.notice !== true;

/** Yokai posts since the person last posted, counting back from the newest. */
const yokaiPostStreak = (messages: ReadonlyArray<YokaiTeamRoomMessage>) => {
  let streak = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.notice === true) continue;
    if (!isYokaiPost(message)) break;
    streak += 1;
  }
  return streak;
};

const deliveryText = (input: {
  readonly team: YokaiTeam;
  readonly author: string;
  readonly text: string;
  readonly others: ReadonlyArray<string>;
  readonly folder: string;
}) =>
  [
    `[Team room · ${input.team.name}] ${input.author} wrote:`,
    "",
    input.text,
    "",
    "---",
    `You are in the Yokai team "${input.team.name}"${input.team.purpose ? ` (${input.team.purpose})` : ""}${input.others.length > 0 ? ` with ${input.others.join(", ")}` : ""}. This was posted in the team's room; what you answer here is not seen there.`,
    "Talk with the team by posting with yokai_team_post, and read earlier messages with yokai_team_read. Post only when you add something: agree on a plan together, say who does what, and report what you finished.",
    `Keep shared notes, plans and documents in the team's folder: ${input.folder}`,
  ].join("\n");

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const settings = yield* ServerSettingsService.ServerSettingsService;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const changes = yield* PubSub.unbounded<{
    readonly teamId: string;
    readonly message: YokaiTeamRoomMessage;
    readonly documents: ReadonlyArray<YokaiTeamDocument>;
  }>();
  const lock = yield* Semaphore.make(1);
  const loaded = new Map<string, Array<YokaiTeamRoomMessage>>();

  const storage = (cause: unknown) => new YokaiTeamRoomError({ reason: "storage", cause });
  const roomFile = (teamId: string) =>
    path.join(yokaiTeamDirectory(path, config.stateDir, teamId), "room.jsonl");
  const folderOf = (teamId: string) => yokaiTeamSharedFolder(path, config.stateDir, teamId);

  const readSettings = settings.getSettings.pipe(Effect.mapError(storage));
  const teamOf = Effect.fn("YokaiTeamRoom.teamOf")(function* (teamId: string) {
    const current = yield* readSettings;
    const team = current.yokaiTeams.find((candidate) => candidate.id === teamId);
    if (team === undefined) return yield* new YokaiTeamRoomError({ reason: "not-found" });
    return { settings: current, team };
  });

  const ensureFolder = (teamId: string) =>
    fileSystem.makeDirectory(folderOf(teamId), { recursive: true }).pipe(Effect.mapError(storage));

  const messagesOf = Effect.fn("YokaiTeamRoom.messagesOf")(function* (teamId: string) {
    const cached = loaded.get(teamId);
    if (cached !== undefined) return cached;
    const file = roomFile(teamId);
    const text = (yield* fileSystem.exists(file)) ? yield* fileSystem.readFileString(file) : "";
    const messages = text
      .split("\n")
      .flatMap((line) => Option.toArray(decodeMessage(line)))
      .slice(-YOKAI_TEAM_ROOM_WINDOW);
    loaded.set(teamId, messages);
    return messages;
  }, Effect.mapError(storage));

  const documentsOf = Effect.fn("YokaiTeamRoom.documentsOf")(function* (teamId: string) {
    const folder = folderOf(teamId);
    if (!(yield* fileSystem.exists(folder).pipe(Effect.orElseSucceed(() => false)))) return [];
    const names = yield* fileSystem
      .readDirectory(folder, { recursive: true })
      .pipe(Effect.orElseSucceed((): Array<string> => []));
    const documents = yield* Effect.forEach(
      names.toSorted().slice(0, MAX_DOCUMENTS * 2),
      (name) =>
        fileSystem.stat(path.join(folder, name)).pipe(
          Effect.map((info) =>
            info.type === "File"
              ? [
                  {
                    path: name,
                    sizeBytes: Number(info.size),
                    modifiedAt: Option.match(info.mtime, {
                      onNone: () => null,
                      onSome: (date) => date.toISOString(),
                    }),
                  } satisfies YokaiTeamDocument,
                ]
              : [],
          ),
          Effect.orElseSucceed((): Array<YokaiTeamDocument> => []),
        ),
      { concurrency: 8 },
    );
    return documents.flat().slice(0, MAX_DOCUMENTS);
  });

  const snapshot = Effect.fn("YokaiTeamRoom.snapshot")(function* (teamId: YokaiTeam["id"]) {
    yield* teamOf(teamId);
    yield* ensureFolder(teamId);
    return {
      teamId,
      folder: folderOf(teamId),
      messages: yield* messagesOf(teamId),
      documents: yield* documentsOf(teamId),
    } satisfies YokaiTeamRoomSnapshot;
  });

  const append = Effect.fn("YokaiTeamRoom.append")(function* (
    teamId: string,
    message: Omit<YokaiTeamRoomMessage, "id" | "createdAt">,
  ) {
    const messages = yield* messagesOf(teamId);
    const posted: YokaiTeamRoomMessage = {
      ...message,
      id: yield* randomUuidV4,
      createdAt: DateTime.formatIso(yield* DateTime.now),
    };
    yield* fileSystem
      .makeDirectory(yokaiTeamDirectory(path, config.stateDir, teamId), { recursive: true })
      .pipe(Effect.mapError(storage));
    const line = yield* encodeMessage(posted).pipe(Effect.mapError(storage));
    yield* fileSystem
      .writeFileString(roomFile(teamId), `${line}\n`, { flag: "a" })
      .pipe(Effect.mapError(storage));
    messages.push(posted);
    if (messages.length > YOKAI_TEAM_ROOM_WINDOW)
      messages.splice(0, messages.length - YOKAI_TEAM_ROOM_WINDOW);
    yield* PubSub.publish(changes, {
      teamId,
      message: posted,
      documents: yield* documentsOf(teamId),
    });
    return posted;
  });

  // A member that cannot be woken still sees the post when it reads the room.
  const wake = Effect.fn("YokaiTeamRoom.wake")(function* (input: {
    readonly current: ServerSettings;
    readonly team: YokaiTeam;
    readonly message: YokaiTeamRoomMessage;
    readonly author: YokaiProfile | undefined;
  }) {
    const members = input.current.yokais.filter((profile) =>
      input.team.memberIds.includes(profile.id),
    );
    const sender =
      input.author?.threadId == null
        ? null
        : yield* threads
            .getThreadShell(input.author.threadId)
            .pipe(Effect.orElseSucceed(() => null));
    const folder = folderOf(input.team.id);
    yield* Effect.forEach(
      members.filter((member) => member.id !== input.author?.id && member.threadId !== null),
      (member) =>
        Effect.gen(function* () {
          const threadId = member.threadId!;
          const target = yield* threads.getThreadShell(threadId);
          if (target === null || target.deletedAt !== null) return;
          const send = threads.sendToThread({
            projectId: target.projectId,
            commandId: CommandId.make(`yokai-team:${input.message.id}:${member.id}`),
            messageId: MessageId.make(`yokai-team:${input.message.id}:${member.id}`),
            threadId,
            ...(sender === null ? {} : { senderThreadId: sender.id }),
            text: deliveryText({
              team: input.team,
              author: input.author === undefined ? "The user" : input.author.name,
              text: input.message.text,
              others: members.filter((other) => other.id !== member.id).map((other) => other.name),
              folder,
            }),
            attachments: [],
            mode: "queue",
            createdBy: input.author === undefined ? "user" : "agent",
            creationSource: input.author === undefined ? "server" : "mcp",
          });
          // A Yokai never drives a teammate above its own modes, as yokai_message_teammate does.
          yield* sender === null
            ? send
            : send.pipe(
                Effect.provideService(DispatchModeLimit, {
                  runtimeMode: sender.runtimeMode,
                  interactionMode: sender.interactionMode,
                }),
              );
        }).pipe(
          Effect.catch((error) =>
            Effect.logWarning("Could not wake a Yokai team member", {
              teamId: input.team.id,
              yokaiId: member.id,
              reason: error._tag,
            }),
          ),
        ),
      { concurrency: 4, discard: true },
    );
  });

  const post = Effect.fn("YokaiTeamRoom.post")(function* (input: {
    readonly teamId: YokaiTeam["id"];
    readonly text: string;
    readonly yokaiId: string | null;
  }) {
    const { settings: current, team } = yield* teamOf(input.teamId);
    const author =
      input.yokaiId === null
        ? undefined
        : current.yokais.find((profile) => profile.id === input.yokaiId);
    if (input.yokaiId !== null && (author === undefined || !team.memberIds.includes(author.id)))
      return yield* new YokaiTeamRoomError({ reason: "not-member" });
    const { message, wakes } = yield* lock.withPermits(1)(
      Effect.gen(function* () {
        const message = yield* append(team.id, {
          authorYokaiId: author?.id ?? null,
          authorName: author?.name ?? "User",
          text: input.text,
        });
        if (author === undefined) return { message, wakes: true };
        const streak = yokaiPostStreak(yield* messagesOf(team.id));
        if (streak === YOKAI_TEAM_ROOM_PAUSE_AFTER)
          yield* append(team.id, {
            authorYokaiId: null,
            authorName: "Hyakki",
            notice: true,
            text: `The team posted ${YOKAI_TEAM_ROOM_PAUSE_AFTER} messages in a row without you, so Hyakki stopped waking members. Post here to let them continue.`,
          });
        return { message, wakes: streak < YOKAI_TEAM_ROOM_PAUSE_AFTER };
      }),
    );
    if (wakes) yield* wake({ current, team, message, author });
    return message;
  });

  const roomChanges = (teamId: YokaiTeam["id"]) =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before the snapshot, so nothing posted in between is lost.
        const subscription = yield* PubSub.subscribe(changes);
        const room = yield* snapshot(teamId);
        const first: YokaiTeamRoomEvent = { _tag: "snapshot", room };
        return Stream.concat(
          Stream.make(first),
          Stream.fromSubscription(subscription).pipe(
            Stream.filter((change) => change.teamId === teamId),
            Stream.map((change): YokaiTeamRoomEvent => ({
              _tag: "message",
              message: change.message,
              documents: change.documents,
            })),
          ),
        );
      }),
    );

  const callingYokai = Effect.fn("YokaiTeamRoom.callingYokai")(function* (
    threadId: ThreadId,
    requested: string | undefined,
  ) {
    const current = yield* readSettings;
    const owners = current.yokais.filter((profile) => profile.threadId === threadId);
    const self = owners.length === 1 ? owners[0]! : undefined;
    if (self === undefined) return yield* new YokaiTeamRoomError({ reason: "not-yokai" });
    const teams = current.yokaiTeams.filter((team) => team.memberIds.includes(self.id));
    const names = teams.map((team) => team.name);
    const wanted = requested?.toLowerCase();
    const matches =
      wanted === undefined
        ? teams
        : teams.filter((team) => team.id === requested || team.name.toLowerCase() === wanted);
    if (matches.length === 1) return { current, self, team: matches[0]! };
    return yield* new YokaiTeamRoomError({
      reason: matches.length > 1 ? "choose-team" : "not-found",
      teams: names,
    });
  });

  const toolResult = Effect.fn("YokaiTeamRoom.toolResult")(function* (
    current: ServerSettings,
    team: YokaiTeam,
    limit: number,
  ) {
    const messages = yield* messagesOf(team.id);
    yield* ensureFolder(team.id);
    return {
      team: team.name,
      purpose: team.purpose,
      members: current.yokais
        .filter((profile) => team.memberIds.includes(profile.id))
        .map((profile) => profile.name),
      folder: folderOf(team.id),
      messages: messages.slice(-limit).map((message) => ({
        author: message.authorName,
        text: message.text,
        createdAt: message.createdAt,
      })),
      ...(yokaiPostStreak(messages) >= YOKAI_TEAM_ROOM_PAUSE_AFTER ? { paused: true } : {}),
    } satisfies YokaiTeamRoomToolResult;
  });

  return YokaiTeamRoom.of({
    snapshot,
    post,
    changes: roomChanges,
    readAsYokai: Effect.fn("YokaiTeamRoom.readAsYokai")(function* (input) {
      const { current, team } = yield* callingYokai(input.threadId, input.team);
      return yield* toolResult(current, team, input.limit ?? DEFAULT_TOOL_READ);
    }),
    postAsYokai: Effect.fn("YokaiTeamRoom.postAsYokai")(function* (input) {
      const { self, team } = yield* callingYokai(input.threadId, input.team);
      yield* post({ teamId: team.id, text: input.text, yokaiId: self.id });
      const { settings: current } = yield* teamOf(team.id);
      return yield* toolResult(current, team, 5);
    }),
  });
});

export const layer = Layer.effect(YokaiTeamRoom, make);
