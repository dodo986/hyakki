import { ProjectId, ThreadId } from "@hyakki/contracts";
import { expect, it } from "vite-plus/test";
import { permitsYokaiPrivateRead } from "./YokaiPrivateReadPolicy.ts";

it("narrows private reads only for the owning Yokai and fails closed for ambiguous owners", () => {
  const threadId = ThreadId.make("kappa-thread");
  const profile = {
    id: "kappa",
    name: "Kappa",
    role: "",
    description: "",
    instructions: "",
    projectId: ProjectId.make("project"),
    threadId,
    modelSelection: null,
    disabledPrivateReadServices: ["gmail" as const],
  };
  expect(permitsYokaiPrivateRead([profile], threadId, "gmail")).toBe(false);
  expect(permitsYokaiPrivateRead([profile], threadId, "github")).toBe(true);
  expect(permitsYokaiPrivateRead([profile], ThreadId.make("other"), "gmail")).toBe(true);
  expect(permitsYokaiPrivateRead([profile, { ...profile, id: "tengu" }], threadId, "github")).toBe(
    false,
  );
});
