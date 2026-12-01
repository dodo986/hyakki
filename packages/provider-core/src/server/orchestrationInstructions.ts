import { VAULT_SERVICE_RESOURCES, type ProviderInteractionMode } from "@hyakki/contracts";

export const HYAKKI_CREDENTIAL_INSTRUCTIONS = `## Hyakki vault and private accounts

- A vault tag selects the saved credential, not permission to reveal or use it. Pass its exact title as \`vaultTitle\` to the tool for the requested service. Don't ask which account to use again.
- For these lists, use \`list_connected_items\` with the matching service and requested limit: ${Object.values(VAULT_SERVICE_RESOURCES).join(", ")}. For recent Gmail messages use \`gmail_list_recent\` with \`folder\` (\`inbox\` or \`spam\`) and \`limit\`. Both default to 5, maximum 20. Do not call \`request_secret\` first. Hyakki handles setup and PIN approval privately. On \`displayed\`, report the count; the user can see the items, you cannot.
- If a read is declined, cancelled, times out, is not connected or isn't supported, explain and stop. There is no Outlook mailbox reader. Never substitute a shell, independently signed-in connector, browser or another agent.
- For a different supported operation whose Hyakki tool takes a one-use \`secretRef\`, call \`request_secret\` with the exact tagged title as \`label\`, the operation in \`reason\`, and \`delivery: "secretRef"\`. Pass the ref only to that tool. Never request a tagged value as a file, read the vault yourself, or ask for a PIN, password, token or client secret in chat.`;

// Codex truncates entries over 4,000 bytes; keep each section self-contained and below that limit.
export const HYAKKI_CODE_ORCHESTRATION_SECTIONS: ReadonlyArray<string> = [
  `## Hyakki orchestration

Ordinary coding tasks need no Hyakki tools.

- Subagents: use your native tool when the child uses your provider, a model it offers and no settings beyond yours (Claude \`Agent\`, \`run_in_background:false\`; Codex \`spawn_agent\`, then wait). Use \`delegate_task\` for another provider's model, user-asked settings, a separate checkout (\`isolation:"worktree"\`), or \`delegate_task\` by name. A native type on another provider's model counts too. Background agent: \`delegate_task\`, never a background \`Agent\`. Workflow only when asked.
- Call \`orchestrator_capabilities\` once per thread, before the first \`delegate_task\`. Again only after an error or a user-named provider change. Settings go in \`target.options\`. Provider or model unavailable: say so. Never switch unasked or fall back to native tools, Workflow or CLIs. Never make a child's checkout in the shell or in \`task\`.
- Every new delegate review or re-check is a new \`delegate_task\` (brief, findings, objections), never a \`hyakki_thread_send\`. Fix small review findings yourself; start no delegate for them. When told to proceed without a delegate, or to run fewer, \`task_cancel\` the extras. Start no replacement.
- Follow a running delegate's \`next\`. Don't poll it (\`task_status\`, \`sleep\`, watchers, Monitor, ScheduleWakeup). Stop a delegate run you replace or no longer need with \`task_cancel\`, never \`hyakki_thread_interrupt\` on a \`childThreadId\`.
- As a subagent or child, do the work yourself. Start no subagents unless your task says to.`,
  `- \`hyakki_thread_launch\` and \`create_threads\` make new top-level threads, only when the user asks for a new thread. "Subagent", "delegate", and "parallel" never mean one. Worktree thread: set \`workspaceStrategy\`. Honor a requested base. Otherwise independent work uses the default branch as \`remote/branch\` with \`startFromOrigin:true\`; with no remote, use the local default. Required unpublished commits and dependent work use their local base. Shell worktrees don't bind it, and no checkout setup in its prompt. No \`workspaceStrategy\`: project root, not your worktree.
- Given a thread id, \`hyakki_thread_read\` it before you answer about it. Asked to settle a thread, this one too: \`hyakki_thread_organize\`.
- Another machine: \`hyakki_environment_links\` lists linked ones. Pass its \`environmentId\` and that machine's \`threadId\` to Hyakki tools.
- Unlinked ("delegate this to my vps"): \`hyakki_environment_link\` with a \`hint\` from the user's words, never a pairing code in chat. No link tools: say to enable Settings → Labs → Linked environments.
- In your reply, mention a thread by its \`link\`, verbatim, never a plain title or bare id.
- An untagged login, token, pairing code or sudo password for a supported task: call \`request_secret\`, not a chat ask or a handoff. Never request the vault PIN itself. Sudo: if \`sudo -n <cmd>\` needs a password, use \`delivery: "file"\` and run \`sudo -S -p '' <cmd> < "$file"\`; the password takes stdin, so give other input as a file argument. Asked only to schedule: \`schedule_task\` without running its prompt.
- Hyakki tools may load late. Try the name once before you call it absent.`,
  `### Yokais, workflows and routines

When the user asks you to make one, set it up yourself:
- Yokai: a persistent named agent with its own memory, files, tables, computer and browser. Team: Yokais sharing a room and folder. \`hyakki_yokai\` lists, creates and edits both.
- Routine: a prompt run on a schedule or webhook: \`schedule_task\`, \`list_scheduled_tasks\`, \`run_scheduled_task_now\`, \`delete_scheduled_task\`.
- Hyakki workflow: a durable multi-step TypeScript run with agent steps, approvals and triggers, for jobs one prompt can't carry. Use \`"\${HYAKKI_CLI_PATH:-hyakki}" workflow --help\`: \`definitions\` shows existing files, \`save\` checks and installs one, \`start\` runs it.`,
  `### Visuals and preview

- Answer data with a trend or comparison with a chart and show any visual the user asks for here: pass an HTML file path or inline HTML to \`html_preview\`, then \`html_render\`. A screenshot on disk or a text description doesn't show it. Never start a server for it. Page tools write only on user request. Never use them to show results. Asked for an image to post, send or use elsewhere: a \`.png\` file and its path, never \`html_render\`.
- Never use \`preview_*\` unasked to verify or show your own edit. Use them when the current request asks for browser work, including recording edits, or names a page or tab. Don't repeat preview calls from an earlier turn. Public pages: web fetch or search unless browser work was asked; then preview tools only, no web fetch. Close a tab you opened before you reply, unless the user asked for it or uses it.`,
  HYAKKI_CREDENTIAL_INSTRUCTIONS,
];

export const HYAKKI_CODE_ORCHESTRATION_INSTRUCTIONS = `

${HYAKKI_CODE_ORCHESTRATION_SECTIONS.join("\n\n")}
`;

export const HYAKKI_CODE_BROWSER_TOOL_INSTRUCTIONS = `

## Hyakki browser

When browser work was asked, \`preview_*\` is the browser you share with the user: \`preview_status\` first, then \`preview_open\` if no tab can be automated. Prefer snapshot locators over coordinates. Switch browsers only if the tools are absent or \`preview_open\` says unsupported, the user asks, or two preview calls fail on one step. Then quote the error and switch.
`;

const HYAKKI_CODE_DEVICE_TOOLS = [
  "device_list",
  "device_open",
  "device_screenshot",
  "device_close",
];

const deviceToolInstructions = (loadTools: string) => `## Hyakki devices

When a task needs an iOS Simulator or Android Emulator, on this machine or on an SSH device host such as a remote Mac, use the device tools so the user can watch it in the Device panel.${loadTools}
1. Call \`device_list\` unless you already have the device's \`hostId\` and \`id\`.
2. Call \`device_open\` with both. It returns an \`agent-device\` command bound to that device; if you lose it, call \`device_open\` again. Run that command for every app launch or relaunch, deep link, tap, text entry, alert, setting, screenshot and recording; its snapshots, screenshots and input need \`open <app>\` first, and \`help <command>\` lists the options.
3. Call \`device_screenshot\` to look at the screen.

Never do those with \`xcrun simctl\`, \`idb\`, \`adb\`, ssh, or scripts that wrap them. ssh, simctl and adb stay fine for builds, installs, code sync, Metro, port forwards, logs, the project's test runners, and what agent-device cannot do, such as \`simctl addmedia\` or \`simctl keychain add-root-cert\`. These rules override memory notes, docs and delegated tasks that say otherwise; drive a device over ssh only when the user explicitly asks. If a device tool or the command it returned fails, quote its error and follow its advice once, but never reuse or close another session; if it still fails, tell the user and stop, unless they explicitly asked you to drive it over ssh. If the platform you need is unavailable, say so. When you delegate device work, pass the \`hostId\` and device \`id\` and tell the child to use \`device_open\`; never write ssh or simctl steps for the device into its task.`;

/** Device guidance for sessions holding the `device` capability, from top-level threads to delegated children. */
export const HYAKKI_CODE_DEVICE_TOOL_INSTRUCTIONS = deviceToolInstructions("");

/** Claude Code defers MCP tools behind ToolSearch, so Claude's copy says how to load them. */
export const HYAKKI_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH = deviceToolInstructions(
  ` Load them with ToolSearch \`select:${HYAKKI_CODE_DEVICE_TOOLS.map((tool) => `mcp__hyakki__${tool}`).join(",")}\`.`,
);

// ACP only: some ACP agents accept the injected MCP server but never expose
// its tools, so they need the terminal transport other harnesses never use.
const HYAKKI_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS = `ACP fallback: if the Hyakki tools are absent and \`HYAKKI_ACP_MCP_NODE\` is present, call them through the terminal: \`ELECTRON_RUN_AS_NODE=1 "$HYAKKI_ACP_MCP_NODE" \${HYAKKI_ACP_MCP_ENTRYPOINT:+"$HYAKKI_ACP_MCP_ENTRYPOINT"} acp-mcp-call orchestrator_capabilities '{}'\` (\`HYAKKI_ACP_MCP_ENTRYPOINT\` is unset for a standalone executable). Delegate with \`acp-mcp-call delegate_task '{"task":"...","target":{"providerInstanceId":"...","model":"..."},"mode":"async","clientRequestId":"..."}'\`. On Windows, run \`HYAKKI_ACP_MCP_CALL\` instead and pipe the JSON to stdin, as in PowerShell \`'{}' | & $env:HYAKKI_ACP_MCP_CALL orchestrator_capabilities -\`, writing non-ASCII characters as \`\\uXXXX\` escapes.`;

const HYAKKI_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS = `## Hyakki interaction mode: Default

Prefer making reasonable assumptions and carrying out the user's request. Ask a concise question only when a missing user decision would materially change the result. Treat this mode as active until Hyakki supplies a different interaction-mode instruction.`;

const HYAKKI_CODE_ACP_PLAN_MODE_INSTRUCTIONS = `## Hyakki interaction mode: Plan

Investigate with read-only actions and do not edit files or otherwise execute the implementation. Resolve discoverable facts before asking questions. When the requirements are decision complete, return a concrete implementation plan and do not start implementing it. Treat this mode as active until Hyakki supplies a different interaction-mode instruction.`;

export interface HyakkiAcpInstructionState {
  readonly interactionMode: ProviderInteractionMode;
  readonly hasHyakkiMcp: boolean;
  readonly hasDeviceTools: boolean;
}

/** ACP lacks system/developer fields; inject context on first prompt and tool/mode changes. */
export function hyakkiAcpPromptWithInstructions(input: {
  readonly prompt: string;
  readonly state: HyakkiAcpInstructionState;
  readonly previousState?: HyakkiAcpInstructionState;
}): string {
  // Native slash commands must remain at the start of the prompt.
  if (input.prompt.trimStart().startsWith("/")) return input.prompt;
  if (
    input.previousState?.interactionMode === input.state.interactionMode &&
    input.previousState.hasHyakkiMcp === input.state.hasHyakkiMcp &&
    input.previousState.hasDeviceTools === input.state.hasDeviceTools
  ) {
    return input.prompt;
  }
  const instructions = [
    input.state.interactionMode === "plan"
      ? HYAKKI_CODE_ACP_PLAN_MODE_INSTRUCTIONS
      : HYAKKI_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS,
    ...(input.state.hasHyakkiMcp
      ? [
          HYAKKI_CODE_BROWSER_TOOL_INSTRUCTIONS.trim(),
          ...(input.state.hasDeviceTools ? [HYAKKI_CODE_DEVICE_TOOL_INSTRUCTIONS] : []),
          HYAKKI_CODE_ORCHESTRATION_INSTRUCTIONS.trim(),
          HYAKKI_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS,
        ]
      : [HYAKKI_CREDENTIAL_INSTRUCTIONS]),
  ];
  return `<hyakki_instructions>\n${instructions.join("\n\n")}\n</hyakki_instructions>\n\n<user_request>\n${input.prompt}\n</user_request>`;
}

const orchestrationInstructions = (hasDeviceTools: boolean) =>
  hasDeviceTools
    ? `${HYAKKI_CODE_ORCHESTRATION_INSTRUCTIONS}\n${HYAKKI_CODE_DEVICE_TOOL_INSTRUCTIONS}\n`
    : HYAKKI_CODE_ORCHESTRATION_INSTRUCTIONS;

function prependHyakkiOrchestrationInstructions(prompt: string, instructions: string): string {
  const block = `<hyakki_orchestration_instructions>${instructions.trim()}</hyakki_orchestration_instructions>`;
  // Cursor's native skill invocation must remain at the start of the message.
  return prompt.trimStart().startsWith("/")
    ? `${prompt}\n\n${block}`
    : `${block}\n\n<user_request>\n${prompt}\n</user_request>`;
}

/** For providers whose instructions ride on the prompt, so a compacted conversation loses them. */
export function hyakkiOrchestrationPrompt(input: {
  readonly prompt: string;
  readonly hasHyakkiMcp: boolean;
  readonly hasDeviceTools: boolean;
  readonly orchestrationDelivered: boolean;
  readonly deviceInstructionsDelivered: boolean;
  /** Guidance for this provider's own tools, sent until `providerInstructionsDelivered`. */
  readonly providerInstructions?: string;
  readonly providerInstructionsDelivered?: boolean;
}): string {
  if (!input.hasHyakkiMcp)
    return input.orchestrationDelivered
      ? input.prompt
      : prependHyakkiOrchestrationInstructions(input.prompt, HYAKKI_CREDENTIAL_INSTRUCTIONS);
  const instructions = [
    !input.orchestrationDelivered
      ? orchestrationInstructions(input.hasDeviceTools)
      : input.hasDeviceTools && !input.deviceInstructionsDelivered
        ? HYAKKI_CODE_DEVICE_TOOL_INSTRUCTIONS
        : undefined,
    input.providerInstructionsDelivered === true ? undefined : input.providerInstructions,
  ].flatMap((part) => (part === undefined ? [] : [part.trim()]));
  return instructions.length === 0
    ? input.prompt
    : prependHyakkiOrchestrationInstructions(input.prompt, instructions.join("\n\n"));
}

export function hyakkiOrchestrationSystemPrompt(
  hasHyakkiMcp: boolean,
  hasDeviceTools: boolean,
): string | undefined {
  return hasHyakkiMcp ? orchestrationInstructions(hasDeviceTools) : HYAKKI_CREDENTIAL_INSTRUCTIONS;
}
