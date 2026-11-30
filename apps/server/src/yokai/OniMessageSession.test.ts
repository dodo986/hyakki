import { expect, it, vi } from "vite-plus/test";
import { OniMessageSession } from "./OniMessageSession.ts";

const empty = { messages: [] };
function fixture() {
  const bridge = {
    authorize: vi.fn().mockResolvedValue(empty),
    messages: vi.fn().mockResolvedValue(empty),
    teams: vi.fn().mockResolvedValue({ teams: [] }),
    close: vi.fn(),
  };
  return { bridge, create: vi.fn().mockResolvedValue(bridge) };
}

it("owns one team-scoped connection and closes it on disconnect", async () => {
  const { bridge, create } = fixture();
  const session = new OniMessageSession(create);
  await session.connect("team", "code");
  await session.messages({ limit: 10 });
  expect(bridge.authorize).toHaveBeenCalledWith("team", "code");
  expect(bridge.messages).toHaveBeenCalledWith({ limit: 10 });
  session.close();
  expect(bridge.close).toHaveBeenCalledOnce();
  await expect(session.messages({})).rejects.toThrow("not connected");
});

it("closes an in-flight connection if the session ends", async () => {
  const { bridge } = fixture();
  let resolve!: (value: typeof bridge) => void;
  const session = new OniMessageSession(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const connection = session.connect("team", "code");
  session.close();
  resolve(bridge);
  await expect(connection).rejects.toThrow("connection closed");
  expect(bridge.authorize).not.toHaveBeenCalled();
  expect(bridge.close).toHaveBeenCalledOnce();
});

it("does not retain a failed grant or expose its code", async () => {
  const { bridge, create } = fixture();
  bridge.authorize.mockRejectedValue(new Error("private-code"));
  const session = new OniMessageSession(create);
  await expect(session.connect("team", "private-code")).rejects.toThrow("Unable to connect to Oni");
  expect(bridge.close).toHaveBeenCalledOnce();
  await expect(session.messages({})).rejects.toThrow("not connected");
});

it("rejects simultaneous connection attempts", async () => {
  const { bridge } = fixture();
  let resolve!: (value: typeof bridge) => void;
  const session = new OniMessageSession(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const first = session.connect("team", "code");
  await expect(session.connect("team", "another")).rejects.toThrow("already connecting");
  resolve(bridge);
  await first;
  session.close();
});

it("closes a team lookup when its owning connection closes", async () => {
  const { bridge, create } = fixture();
  let finish!: (value: { teams: [] }) => void;
  bridge.teams.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const session = new OniMessageSession(create);
  const request = session.teams();
  await Promise.resolve();
  session.close();
  finish({ teams: [] });
  await expect(request).rejects.toThrow("Unable to list Oni teams");
  expect(bridge.close).toHaveBeenCalledOnce();
});

it("bounds concurrent team lookups to one helper per connection", async () => {
  const { bridge } = fixture();
  let finish!: (value: { teams: [] }) => void;
  bridge.teams.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const create = vi.fn().mockResolvedValue(bridge);
  const session = new OniMessageSession(create);
  const first = session.teams();
  await Promise.resolve();
  await expect(session.teams()).rejects.toThrow("already in progress");
  expect(create).toHaveBeenCalledOnce();
  finish({ teams: [] });
  await first;
  session.close();
});
