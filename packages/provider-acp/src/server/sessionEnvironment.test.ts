import { assert, it } from "@effect/vitest";

import { mergeAcpSessionEnvironment } from "./AcpSessionRuntime.ts";

it("uses only the active session's Hyakki routing and credentials", () => {
  const base = {
    PATH: "/bin",
    hyakki_thread_id: "stale",
    Hyakki_Home: "/stale",
    hyakki_acp_mcp_endpoint: "https://stale.invalid",
    hyakki_acp_mcp_authorization: "stale-token",
    hyakki_prowl_run_capability_file: "/stale-capability",
    hyakki_prowl_sandbox_required: "1",
    HYAKKI_PROWL_SANDBOX_WORKER: "/stale-worker",
    HYAKKI_PROWL_SANDBOX_WORKSPACE_FILE: "/stale-workspace",
  };
  const session = {
    HYAKKI_THREAD_ID: "thread:active",
    HYAKKI_HOME: "/active",
    HYAKKI_ACP_MCP_ENDPOINT: "https://active.invalid",
    HYAKKI_ACP_MCP_AUTHORIZATION: "active-token",
  };
  assert.deepEqual(mergeAcpSessionEnvironment(base, session), { PATH: "/bin", ...session });
  assert.deepEqual(mergeAcpSessionEnvironment(base, undefined), { PATH: "/bin" });
});
