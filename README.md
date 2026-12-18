# Craftar Graph

Craftar Graph is based on [Swarm Graph](https://github.com/purp1le/orca-swarm-graph) by purp1le (MIT).

What is ported: the Orca CLI runner and its allow list, the tree model, the masking of secrets and addresses, the token counts and cost, the plan reader, the price formatter, the direction reader, the account and limit reading, the cleanup scan, the Antigravity token counts, the stuck mark (no activity, permission waiting, going in circles), the Today section and its digest (in memory only), the dictionary (i18n.ts, strings.ts), English only.

What is left out: canvas, cards, feed of agent cards, bots, tasks, renaming, model summary, other machines, every write.

**Warning:** approving this plugin gives its worker the full rights of a Node process run as you (the `trusted-worker` profile), and its Orca CLI calls reach further than its capabilities. The worker runs only the read only Orca CLI commands and read only git commands listed below, plus two focus actions (`terminal switch` from the Open session button or Enter, `plugin open` of its own panel). Outside Orca it reads only the craftar run handles, Antigravity's token counts, the plan file or folder of `planPath` and the folder size walk of each Cleanup candidate.

## Install

```
orca-ide plugin install llima/craftar-graph
```

You need Orca 1.4.312 or later. On Windows and macOS the CLI is `orca`. Orca installs it as `llima.craftar-graph` and asks you to
approve its access first. It installs from the repository's `v<version>` tags; while the repository has none, it takes the default
branch.

## Releases

A `v<version>` tag is a release. `.github/workflows/release.yml` makes it after `ci` passes on `main` with a version not yet
tagged, and only once the repository's owner approves the run in the `orca-release` environment, which the owner sets up with
a required reviewer and `main` only; with no such environment, or one that requires no reviewer, it releases nothing. A tag by
hand or a catalog entry is the owner's decision.

## Capabilities

The manifest asks for exactly five capabilities:

- `workspace:read`: lists the workspaces and their paths.
- `agent:read`: reads the agent states in each workspace.
- `history:read`: reads the token counts of past sessions.
- `storage:own`: stores which sections are collapsed, nothing else.
- `settings:own`: reads its own settings.

Capabilities not asked for: `workspace:write`, `agent:launch`, `terminal:send`, `secrets:own`, any hook.

## Orca CLI commands

The plugin runs these commands through Orca's CLI (read only):

- `worktree ps`: lists workspaces and their agents.
- `terminal list`: lists open terminals.
- `orchestration worker-list`: lists orchestration workers.
- `account list`: reads account limits.
- `workspace cleanup preview`: previews workspaces to clean up.

Read-only git, for Cleanup only: `git status`, `git log`, `git rev-list`, `git rev-parse`, in each workspace's own folder; any other git command is refused.

Files it reads outside Orca, read only:

- `coordinator.handle` and `agent-<N>.handle` of each craftar run (setting `craftarRunsDir`).
- Antigravity's conversation files, `<id>.db` under `~/.gemini/antigravity/conversations` and `~/.gemini/antigravity-cli/conversations`: only the token counts and step times, never the conversation text; no link is followed and nothing is stored.
- The plan file or folder of `planPath` (the Direction section).
- The folder size walk of each Cleanup candidate (no content read, only sizes).

The actions it can take:

- `terminal switch`: brings a terminal forward from the Open session button or Enter.
- `plugin open <its own key> --panel tree`: opens the panel, run by the status bar item and the keybinding.

## Status

0.1.0 was installed from `main` in the owner's Orca on 2026-12-18; later versions were not measured there. No version is tagged yet.
Not yet run on a synthetic `acme` workspace in Orca.

Not measured: whether a Kiro run started without a terminal tab appears in Orca's `worktree ps`.

Measured on a live Orca (2026-12-18): a worker of a local `orchestration dispatch` is linked to the session that dispatched it by `parentPaneKey`, and `worker-list` leaves its `coordinatedFrom` empty (Orca fills that field only with a paired peer's label). The tree marks such an edge "Orca orchestration" and its parent as a coordinator. The mark assumes the session that opened the worker's pane is the one that dispatched it (the worker-list row names no dispatcher), it holds only while the worker's row is among the 100 rows `worker-list` returns (past that, the edge reads "Orca" again), and it stays after the dispatch has finished. Craftar runs are linked by their handle files, and subagents come from `worktree ps`.

## Canvas

Open the Canvas from Orca's `+` menu or the command palette ("Craftar Graph Canvas"). The untitled tab is never saved by the plugin; nothing is written to the workspace.

The header numbers show working and waiting agent counts, tokens today, and the busiest account window. The console lines on each card come from `agent read`, masked and kept in memory only, read only while a Canvas is open (8 sessions a pass, 3 at once, not again within 25 s).

Tasks shows each agent's progress when it has a `progress N%` mark in its last message. The Feed shows agents waiting for you and those marked stuck, the digest from Today's memory, and the Today entries; no option buttons.

Canvas reads while open:

- `repo list`: displayName, badgeColor and repoIcon only; path, hooks, remote and git user never leave.
- `bot list`: id, name, agent, paused and chats only.
- Each bot's `avatar.png` from `~/.orca/bots/<slug>/avatar.png` (at most 256 KB, a regular file, not a link); nothing else of a bot folder is opened.

### Network

The only network request the plugin makes is the worker's download of each project favicon Orca stored (the `repoIcon.source` is `favicon`), once per URL while the Canvas is open, https only, no cookie or extra header, at most one redirect to https, 5 s timeout, 64 KB limit, images only, kept in memory. It tells that service each project's domain and this machine's address.

## Logos

Engine logos shown on cards:

- Claude and Codex: from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT).
- Kiro and Antigravity: from images bundled with Orca, no license declared.
- Copilot: from the mockup's SVG.

Each is a mark of its owner (Anthropic, OpenAI, AWS, Google, GitHub), shown only to identify the engine.
