<h1 align="center">Hyakki</h1>

<p align="center">A control plane for coding agents, built for the Ryoku desktop.</p>

Hyakki runs the coding agents on your machine and gives them one fast interface. Start a thread at your desk, then approve the next step from another device.

The navigation rail separates the two ways you work with agents: **Code** threads for one task each, and **Yokais** for agents that stay on, remember, and work on a schedule.

It works with Claude Code, Codex, Cursor, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent. If an agent is set up on your computer, Hyakki can control it.

## What you get

- **Your subscriptions.** Hyakki drives the agents you are already signed in to.
- **Every agent in one place.** Change models in the middle of a thread. Let Claude hand a task to Codex.
- **Desktop, web, and phone.** One server, and every client shows the same threads.
- **Remote ready.** Run agents on any machine and connect over your local network or Tailscale.
- **Git built in.** Each thread can work in its own worktree. Review the diff, then commit, push, and open a pull request with one button.
- **Yokais.** Always-on agents with a role, memory, skills, tools, and their own computer and browser. Each keeps one ongoing conversation with you, runs routines on a schedule, and only sees its own conversations. Oni teams group Yokais under a lead.
- **Yokai teams.** Put Yokais in a team and they share a room and a folder of documents. Give the team a goal and its members discuss a plan with each other there, not as hidden subagents.
- **Workflows.** Chain agents, approvals, conditions, and parallel steps on a canvas, start from a template, and run them by hand, on a schedule, or from a webhook. Steps share one conversation, so later steps see earlier work. Runs survive restarts.
- **Schedule.** See every scheduled task's and workflow's upcoming runs on a day, week, or month calendar.
- **Dashboard.** Every Yokai and what it is doing, what is running and what needs you, recent threads, what runs next, and two weeks of tokens by provider with what Prowl saved. Ask Hyakki from there to set up a Yokai, a team, a workflow or a daily job.
- **Library.** Upload docs, rules and images into a public or a private collection. Agents search them and cite the line they used; each Yokai and workflow chooses which collection it may read.
- **Agents that build agents.** Ask any thread for a Yokai, a team, a workflow or a scheduled job and it makes one with Hyakki's own tools.
- **Prowl.** Hyakki's built-in code index. Every agent searches code through it first, so it reads less and spends fewer tokens.
- **Marketplace.** Connect apps your agents can read, add fully configured Yokais after reviewing their instructions and model, or share your own as templates, and browse the skills your agents already have.
- **Open.** The source code is MIT licensed.

## Install on Linux

Install the CLI on x64 Linux (built on Ubuntu 24.04; distributions with an equal or newer glibc work):

```sh
curl -fsSL https://raw.githubusercontent.com/Ryoku-dev/hyakki/main/scripts/install.sh | sh
```

Run `hyakki` to start the server and open the web app. To pin a version, set `HYAKKI_VERSION=0.1.0` before `sh`.

For the desktop app, download the AppImage from [GitHub Releases](https://github.com/Ryoku-dev/hyakki/releases), make it executable with `chmod +x Hyakki-*.AppImage`, and run it.

Maintainers publish a release by pushing a version tag (`git tag v0.1.0 && git push origin v0.1.0`); the **Build Linux release artifacts** workflow builds, verifies, and publishes it. macOS and Windows builds are not published yet; build from source with the [development runbook](./docs/operations/00_development.md#first-checkout).

Hyakki needs one agent that is installed and signed in. For example, install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`, or install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`. [Provider setup](./docs/user/install.md#providers) has the steps for each agent.

## Documentation

- [Install and first run](./docs/user/install.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Threads, Yokais, and the navigation rail](./docs/user/thread-sidebar.md)
- [Workflows](./docs/user/workflows.md)
- [Library](./docs/user/library.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[All docs](./docs/README.md) has the full list.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Report bugs and ideas in [issues](https://github.com/Ryoku-dev/hyakki/issues).

## Credits

Upstream authorship and third-party notices are recorded in [NOTICE.md](./NOTICE.md).

## License

The source code is licensed under the [MIT License](./LICENSE.md).
