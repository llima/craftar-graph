# Craftar Graph

Craftar Graph is based on [Swarm Graph](https://github.com/purp1le/orca-swarm-graph) by purp1le (MIT).

What is ported: the Orca CLI runner and its allow list, the tree model, the masking of secrets and addresses, the token counts and cost, the price formatter, the account and limit reading, the Antigravity token counts, the stuck mark (no activity, permission waiting, going in circles), the Today section and its digest (kept on disk since 0.9.4, see Capabilities), the dictionary (i18n.ts, strings.ts), the Canvas, its left dock and its console lines, English only.

What is left out: Swarm Graph's group editor, cards inbox, bot asks, option buttons, pins, renaming, the model summary, other machines, and every write but four: what the drawer sends on your click, the terminal Close terminal closes on your second press, the one empty Canvas file that Open Canvas may create on yours, and Today, kept in the plugin's own storage.

**Warning:** approving this plugin gives its worker the full rights of a Node process run as you (the `trusted-worker` profile), and its Orca CLI calls reach further than its capabilities. The worker runs only the read only Orca CLI commands listed below, plus the actions that only change what Orca shows (`terminal switch` from the Open session button or a drawer's Open in Orca, `plugin open` of its own panel, and of a Canvas file from the panel's Open Canvas button), the one empty file that button creates when the workspace has no Canvas file, and what the person sends from a terminal agent's Canvas drawer, to that agent's own terminal (`terminal send`): the text they typed, or, to answer a question of Claude Code, one Esc that closes the question and then one message with the answer. From that drawer, or a chosen card's chip, Close terminal closes that agent's terminal and its tab (`terminal close`), only on a second press after it asks. It also reads that terminal's screen while its drawer shows a question, and when you answer it. A chat's drawer is read only for now. For the panel's Worktrees tab it runs git, read only, and sums each worktree's size on disk from file metadata (see Git below). Outside Orca it reads only the craftar run handles, Antigravity's token counts, each bot's `avatar.png`, and the numbers of four of Orca's own statistics files. The only network request the plugin makes is the favicon download (see Canvas below).

## Install

From Orca's plugin store: search for Craftar Graph there and install it. The store lists it since 2026-12-19; if you
do not find it, install it from the repository:

```
orca-ide plugin install llima/craftar-graph
```

You need Orca 1.4.312 or later. On Windows and macOS the CLI is `orca`. Orca installs it as `llima.craftar-graph` and asks you to
approve its access first. It installs from the newest of the repository's `v<version>` tags. An install that names the
branch, `llima/craftar-graph@main`, follows `main` when you update it. One that named no version before there was a tag stays on
its commit until you install again.

## Releases

A `v<version>` tag is a release. `.github/workflows/release.yml` makes it after `ci` passes on `main` with a version not yet
tagged, and only once the repository's owner approves the run in the `orca-release` environment, which the owner sets up with
a required reviewer and `main` only; with no such environment, or one that requires no reviewer, it releases nothing. A tag by
hand or a catalog entry is the owner's decision.

## Capabilities

The manifest asks for exactly six capabilities:

- `workspace:read`: lists the workspaces and their paths.
- `agent:read`: reads the agent states in each workspace.
- `history:read`: reads the token counts of past sessions.
- `settings:own`: reads its own settings.
- `storage:own`: since 0.9.4, keeps Today on disk, under one key of the plugin's own storage, so that it survives an update or a restart of Orca: each Today entry as the panel shows it (its kind, time, title and line, already masked, and the agent's id), at most 20 from the last 24 hours, and the time the day's digest counts from. Nothing else: no conversation, no question, no path, no token count beyond what an entry's line says. It is written when Today changes, at most once in five seconds. Because 0.9.4 asks for it again, Orca asks you to approve the plugin again when you update.
- `terminal:send`: declared so that Orca's approval screen says the plugin types into terminals; what the drawer sends goes through the Orca CLI (`terminal send`), which no capability gates, never through `terminal.sendText`.

Capabilities not asked for: `workspace:write`, `agent:launch`, `secrets:own`, and any hook. From 0.9.1 to 0.9.3 the plugin stored nothing and did not ask for `storage:own`. Earlier versions stored which sections of the panel were collapsed; that small record is left where it was, and nothing reads it. Orca has no capability for writing a file, so its approval screen does not mention the one file the plugin can write: on your click on Open Canvas, an empty `untitled.cgcanvas` in the workspace in focus, when its root holds no plain `.cgcanvas` file.

## Orca CLI commands

The plugin runs these read only commands through Orca's CLI (what the drawer sends is below):

- `worktree ps`: lists workspaces and their agents.
- `terminal list`: lists open terminals.
- `orchestration worker-list`: lists orchestration workers.
- `account list`: reads account limits.
- `agent read`: reads an agent's console (Canvas only).
- `repo list`: lists repositories (Canvas only).
- `bot list`: lists bots (Canvas only).
- `terminal read --terminal <handle> --screen`: reads what one terminal shows, only for a Claude Code agent with an open question, while its drawer is open and when you press Send answer, then again after the Esc, for about five seconds at most, until the prompt is empty. Kept in memory only, masked before the drawer shows it.

The drawer sends in two ways, each only on the person's action. The first, on Send (or Enter) in a terminal agent's drawer: `terminal send --terminal <handle> --text <text> --enter`. Replying in a chat is not available yet: `agent send` is not on the allow list until its `--id` form is measured in Orca, and a chat's drawer is read only, with a line that says so. Just before a terminal send it reads `worktree ps` again and sends only while the same recognized agent is still in that terminal, so typed text does not reach a shell the agent left before that read (the moment between that read and the send stays); otherwise it sends nothing and says so (a terminal agent's card, but not a bot's, still has Open in Orca). Never `--now`, `--interrupt`, `--environment` or an automatic retry: when Orca does not confirm a send, the text may have arrived, so Send and Enter hold until you press Send again, which sends what the box then holds (the same text a second time, if you did not edit it), or empty the box (closing the drawer also drops the text and the hold). The text is at most 4000 characters, has no control characters but newline and tab, does not start with "-", and is never stored or logged.

The second, on Send answer in the form of a Claude Code question: `terminal send --terminal <handle> --text <Esc>`, which closes the question in the terminal, and then a message like the one above. It holds each question and your answer between two lines of the plugin's own, in your name: that you answered outside the terminal and did not decline, and that the agent should go on and may ask this way again. Esc is the only key the plugin sends by itself (Enter goes only with a message); it never picks an option in the terminal. Just before the Esc it reads `worktree ps` and the terminal's screen again, and sends nothing when the agent left, another question or a permission request stands there, the screen cannot be read whole, or an answer is being typed there. After the Esc it waits up to five seconds for the agent to be back at an empty prompt. If that does not come, or Orca refuses the message, it sends nothing more and never tries again: the drawer says what happened and keeps your answer.

Orca refuses a message of either kind when another prompt stands in the terminal. It checks before it types the text and again before the Enter, and says the same both times, so after a refusal the text may stand typed in the terminal. The drawer says so and holds Send and Enter, as after any send it could not confirm; the plugin clears nothing there. Look at the terminal before you press Send again.

Two things to know: the terminal shows the question as declined, and if you answer in the terminal at the same moment, the Esc can reach what the agent does next. There it stops the work it has begun, or declines a permission request; it approves nothing. When that work ends at once with an empty prompt, the answer's message can follow it, and the agent then reads two answers.

Files it reads outside Orca, read only:

- `coordinator.handle` and `agent-<N>.handle` of each Craftar run, in `~/.local/share/*/orchestration/runs`: the runs of **every** workspace on this computer, a client's included. It lists those folders and opens no other file in them, and nothing read there leaves the machine. A link in place of a workspace's folder, a run or a handle file is not followed; only a `craftarRunsDir` you set that is itself a link is read where it points. `craftarRunsDir` set to another folder makes it read only that one; `craftarRuns` off, none. The default of earlier versions, `~/.local/share/craftar/orchestration/runs`, may still be saved in your settings and means every workspace too: to read only that folder, write its absolute path.
- Antigravity's conversation files, `<id>.db` under `~/.gemini/antigravity/conversations` and `~/.gemini/antigravity-cli/conversations`: only the token counts and step times, never the conversation text; no link is followed and nothing is stored.
- `~/.orca/bots/<slug>/avatar.png`: each bot's avatar image (Canvas only).
- `orca-stats.json`, `orca-claude-usage.json`, `orca-codex-usage.json` and `orca-opencode-usage.json` in Orca's own data folder (Canvas only). These are Orca's internal files, not an interface it promises, so a new Orca may change them. Kept, in memory only: from the first, the number of agents started, the time they worked, the number of pull requests created and the date Orca counts from; from the other three, each day's token counts. Dropped while reading: project names, folders, branches, models, session ids and pull requests, which those files also hold. No other file of that folder is opened and no link is followed. A file that is missing, cut, over 64 MB or in a form this version does not know shows no numbers, and the rest goes on.

The actions it can take:

- `terminal switch`: brings a terminal forward from the panel's Open session button, or from a Canvas drawer's Open in Orca.
- `plugin open <its own key> --panel tree`: opens the panel, run by the status bar item and the keybinding.
- `plugin open <its own key> --editor <file>`: opens a `.cgcanvas` file in the Canvas, run by the panel's Open Canvas button.
- `terminal close --terminal <handle> --tab`: closes one terminal agent's terminal and its tab, from Close terminal in its Canvas drawer or on its chosen card. The first press only asks, naming what follows: the process ends; Claude Code keeps its session on disk and you can resume it (for another agent, its session stays on disk as its program keeps it); a working agent and a coordinator of agents are named as such. Only the second press closes, and only within 30 seconds; Cancel, another card or a closed drawer drop the question. Just before, it reads `worktree ps` and `terminal list` again, and closes nothing when that agent is no longer in that terminal, its worktree is on another host or a bot's, or Orca no longer lists the terminal (Orca answers that it closed a terminal already closed). One call, never retried, never `--all`, never a kill or a signal: if Orca refuses, the drawer says so in Orca's words and points to Open in Orca; if Orca gives no answer, it says the close is not confirmed. It needs no new capability: Orca's approval of `terminal:send` already lets a plugin close the terminals it opened or that are in your focused workspace. Which ones Orca lets it close in practice was not measured in a real Orca.

## Git (Worktrees tab)

Orca lists only the worktrees it created; agents also make their own with git, and those pile up unseen. So the panel's Worktrees tab runs git, read only, and only when you open the tab or press Read again there, never on a timer. It runs git first in each local folder Orca lists, then in the folders that git lists for it, and in no other. These reads, exactly, and nothing else:

- `worktree list --porcelain -z`: the repository's worktrees, the ones Orca does not list too.
- `remote`, `symbolic-ref --quiet refs/remotes/origin/HEAD`, and `rev-parse --verify --quiet refs/heads/main` (or `master`): whether there is a remote, and the default branch.
- `status --porcelain=v2 --branch --untracked-files=normal --ignore-submodules=all -z`: files changed and untracked, and whether the branch's upstream is gone; submodules are not looked into.
- `rev-list --count HEAD --not --remotes`: commits on no remote branch.
- `merge-base --is-ancestor HEAD <origin's or the local default branch>`: whether its work is already in the default branch.
- `log -1 --format=%ct`: when its last commit was made.

Each one runs as an argument array with no shell, with `core.fsmonitor` off, every transport refused (`protocol.allow=never`), no signature check (`log.showSignature=false`, so `log` starts no gpg), none of the worker's own `GIT_` variables, no optional lock (`GIT_OPTIONAL_LOCKS=0`, so `status` writes no index), no prompt, no lazy fetch, and an 8 second limit; at most four run at a time. Each worktree, up to 500, gets its `status` read first; at most 200 are shown and read further, those with files not committed or a folder gone first, then each main checkout, and the rest are counted. It never fetches, pulls, pushes, prunes or removes anything, so what it says of the remote is as of your last fetch, and the tab says so. A repository's own configuration still applies to these reads: a clean filter it names, such as Git LFS's, can run during `status`, and Git LFS's may then write to its own store under `.git/lfs`. The answer is kept in the panel's page only.

The tab also says how much disk each worktree takes, and each group in all, so that you see what removing frees. Once the rows show, the worker sums each shown worktree's folder, two at a time: it lists the folders and reads each entry's metadata (`lstat`) for its size in blocks, as `du` counts; it follows no link, opens no file and reads no content, and counts a hard linked file once. `node_modules` is counted, and the row says so: it is what removing frees. Left out: a main checkout's `.git`, and any listed worktree inside another (agents keep theirs under `.worktrees`), so no byte is counted twice. Past 200,000 entries or 10 seconds in one worktree it stops and says "at least"; a folder that is gone counts 0 and says so. It runs only after a read of the tab, for that read's rows, and is kept in the panel's page only, never stored. A row carries no path beyond the one shown with `~`.

The one file it writes, only when you press Open Canvas in the panel: an empty `untitled.cgcanvas` at the root of the workspace in focus, and only when that folder holds no plain `.cgcanvas` file (a link or a folder with that ending does not count). It never writes over or into a file, and never to `.gitignore` or `.git/info/exclude`.

## Status

0.1.0 was installed from `main` in the owner's Orca on 2026-12-18. The 0.2.1 fix's worker, loaded without its shortcut, answered six requests of the kind the panel and the Canvas send, there on 2026-12-18, with no Canvas on screen; 0.2.1 itself was not run in Orca. 0.3.0 is the Canvas drawer. 0.4.0 is the Canvas's left dock, its No activity row and the neutral mark; it ran only in a headless browser with made-up `acme` data, never inside Orca. 0.4.1 gives every agent its card, also one started by a child agent; it too ran only in that browser. 0.4.2 cuts Windows paths at both separators, so a plan shows its file name and not its folders; it was tested with Windows paths on Linux, never run on Windows nor inside Orca. The tagged versions are on the [releases page](https://github.com/llima/craftar-graph/releases).

**The Canvas of 0.2.0 to 0.4.2 drew nothing in Orca: its tab was blank.** Orca only imports an editor's entry, and the Canvas's entry exported a function that nothing called. The browser those versions were checked in called it by itself, which hid the fault. The panel was not affected. 0.4.3 starts the Canvas when its entry is imported, and fits it to the tab only once the tab has a size; it was seen drawn in the owner's Orca on 2026-12-19, its Canvas view only: Feed, Tasks, the dock and the drawer ran only in a headless browser that loads the entry as Orca does, with made-up `acme` data.

0.4.4 fixes what real data showed in that view: a long project name ran out of its frame, a branch showed as `refs/heads/main`, one of a thing was counted as "1 worktrees", the top console line of a card could be cut in half, and a card or its drawer could show the tag a program puts around pasted text. It ran only in that browser, with `acme` data of the same shape, until its Canvas view was seen in the owner's Orca on 2026-12-19, by the coordinator of its work and by the owner, who opened a terminal agent's drawer there.

0.5.0 gives each subagent a small card of its own, marks every state as Orca's sidebar does, shows a new state as soon as the worker has read it, and downloads the favicon of every project on the Canvas. Its state marks, favicons and a subagent's card were seen by the owner in the Canvas view of their Orca on 2026-12-19; Feed, Tasks, the dock and the drawer ran only in a headless browser with made-up `acme` data.

0.6.0 finds the coordinator of a Craftar run of any workspace on this computer, also of a run that left no `coordinator.handle` (see "How a Craftar run is linked"). In one worktree the Canvas draws each agent below the one that started it: before, an agent that had dispatched workers could stand above its own coordinator. Events start fewer reads, above all with the Canvas and the panel closed. It also fixes the panel's Today list: an agent that had finished in the last day and waited again gave it two rows with one key, and Orca refuses to draw a panel with a repeated key, so in a test the panel stayed as it was before that. The owner installed 0.6.0 in their Orca on 2026-12-19, at about 14:34, and saw subagent cards, the frames of projects with no agent and the Groups pane in its Canvas. They reported nothing else of it: the rest of 0.6.0 ran only in tests and a headless browser, with made-up `acme` data.

0.7.0 draws the line from an agent to its subagent as the same curve as between agents, in violet, and leaves no line with a sharp corner. A project with no live agent has no frame on the Canvas any more: Groups lists it, disabled. The drawer's Send no longer stands where Orca draws its floating button by default. It was installed in the owner's Orca on 2026-12-19, at about 15:27, and Orca asked for no new approval; its Canvas header and the side panel were seen there. Nothing else of it was reported: the rest ran only in tests and a headless browser, with made-up `acme` data.

0.7.1 adds what the store shows: an icon, a cover, three screenshots and a new description. It changes one thing in the Canvas: the drawer's reply box spans the drawer again, and the room for Orca's floating button is below it. Its Canvas view was seen in the owner's Orca on 2026-12-19, at 16:27, by the coordinator of its work; the drawer and its box were not, and were checked in a headless browser only.

0.8.0 adds the question form to the drawer. Measured on 2026-12-19 with Orca 1.4.314 and Claude Code 2.1.353 on Linux: the code that reads the question and sends the answer, run outside the plugin against a throwaway Claude terminal 64 columns wide with `acme` questions, answered four calls in a row (one choice, several, two questions at once, one choice), each in a little over a second, and the agent understood every answer and went on to its next question each time (it had been told of the four beforehand). It refused to send while an answer was being typed in the terminal. Those runs came before some corrections: after the first of them one question was answered again the same way, and the later ones, for an Esc that closes nothing and a prompt that comes late, ran in tests only. An Esc on a permission request declined it, and the command did not run. The form itself ran only in tests and a headless browser, with made-up data. Not measured: other versions of Claude Code, text that Claude Code itself may suggest at the prompt (the answer then stays in the drawer), macOS and Windows.

0.8.1 holds the drawer's Send after a message Orca refused, whose text may stand typed in the terminal; 0.8.0 held it after a refused reply, but not after a refused answer to a question. That Orca can refuse after it typed the text was read in the code of 1.4.314, not seen happen; the fix ran in tests only.

0.9.0 gives the side panel its Feed and Tasks tabs and its Open Canvas button, and the Canvas its second bar; the Canvas no longer has Direction and Cleanup, which the panel of that version shows. They ran in tests, and the bar also in a headless browser at 1600, 1100 and 800 px with made-up data. The four files were read on Linux with Orca 1.4.314. Its Canvas was seen in the owner's Orca on 2026-12-19, at 18:18. Not measured: the tabs and the button in a real Orca, with the `plugin open --editor` it runs.

0.9.1 keeps five of Orca's numbers in the Canvas's second bar and drops the others. The five icons of the Canvas's top bar stand together at the right, and in a window of 700 px or less the bar leaves out the product's name, and of 560 px or less its numbers too, so that they stay on screen. The side panel is now Feed and Tasks only, in one kind of row: its Overview is gone, with Cleanup and Direction, so the plugin runs no git, reads no plan file and measures no folder. The settings `planPath` and `cleanupIdleDays` and the capability `storage:own` are gone too, and Orca may ask for your approval again. The second bar ran in tests and, with made-up data, in a headless browser at 1600 and 800 px, and the top bar there at 1600, 800 and 480 px; the panel ran in tests and in Orca's own plugin check, which draws no picture. Neither ran in a real Orca, and how the panel's rows look at a narrow width was not seen.

0.9.2 draws the side panel as a page of its own in place of Orca's components, so that Feed and Tasks look like the Canvas's, and gives it a header and a diagram as its icon in Orca's side bar; the status bar item has Orca's own `branch` icon. A waiting agent's card in both Feeds now shows the open question. The panel ran in tests and, with made-up data, in a headless browser at 220, 320, 420 and 600 px, where nothing went past its edge. Neither the panel nor its icon was seen in a real Orca.

0.9.3 draws the messages of the Canvas's drawer as Markdown, with a parser of its own, no dependency. It ran in tests and, with made-up data, in a headless browser at 440 and 320 px. It was not seen in a real Orca.

0.9.4 adds the side panel's Worktrees tab, which runs git again, read only, for that tab alone, and keeps Today on disk with `storage:own`, asked for again, so Orca asks for approval again. It ran in tests and, with made-up data, in a headless browser at 220, 320 and 600 px. It was not seen in a real Orca.

0.9.5 makes the drawer's question form read three questions it gave up on: one whose text Orca's agent list cuts before its options, one in a pane too short for the whole form, and one whose cut input ends on a space; and Send answer now sends to a question left open for minutes, which Orca reports after its Esc with no tool named. Each was measured with `acme` questions on throwaway Claude Code terminals, the worker's code run from the branch: the long question and the one cut on a space, left open for minutes, were answered and the answer arrived once; the short pane's form was read, not answered. The drawer itself was not seen in a real Orca.

0.9.6 adds Close terminal, which closes a terminal agent's terminal from its Canvas drawer or card after it asks, and the size of each worktree and each group in the Worktrees tab, read from file metadata only. A worktree row no longer carries the home folder's name, and Today stores a going in circles line without the tool input it repeats. It ran in tests and, with made-up data, in a headless browser. It was not seen in a real Orca: which terminals Orca lets the plugin close is not measured.

Measured for 0.3.0 on 2026-12-18, on a build of its code before the Send again button, without its shortcut: in a real Orca, the worker's send of a two-line text to a throwaway Claude terminal arrived as one message with both lines, submitted once. Orca's own help for `terminal send` points to `orchestration send` for messaging another agent; the drawer uses `terminal send --enter` because it types what a person wrote into the terminal they opened. The drawer itself (Shift+Enter, Send, Enter, the Not confirmed line, the hold and Send again) ran only in a headless browser with made-up `acme` data, never inside Orca. Only Claude was measured.

Not measured: whether a Kiro run started without a terminal tab appears in Orca's `worktree ps`.

Measured on a live Orca (2026-12-18): a worker of a local `orchestration dispatch` is linked to the session that dispatched it by `parentPaneKey`, and `worker-list` leaves its `coordinatedFrom` empty (Orca fills that field only with a paired peer's label). The tree marks such an edge "Orca orchestration" and its parent as a coordinator. The mark assumes the session that opened the worker's pane is the one that dispatched it (the worker-list row names no dispatcher), it holds only while the worker's row is among the 100 rows `worker-list` returns (past that, the edge reads "Orca" again), and it stays after the dispatch has finished. Craftar runs are linked as the next section says, and subagents come from `worktree ps`.

### How a Craftar run is linked

A run's `agent-<N>.handle` files name its agents' terminals, and its `coordinator.handle` the coordinator's. A run with no `coordinator.handle` is led by the tab titled exactly `COORDENADOR` or `COORDINATOR` (a status glyph of Claude Code before it does not count) in the worktree where the run's live agents are, and only when nothing speaks against it: there is one such tab and no more in those worktrees, one agent runs in it, no run's file names it, no other live run would take it too, and no run with a live agent there has lost the coordinator its file names. Otherwise the agents stay without a coordinator.

A `coordinator.handle` always wins, also one whose terminal is closed, that holds no handle or that is a link: the run then has no coordinator on the Canvas until the file is written again or removed. A name may be any tab's, while the file is what the run itself says, so the plugin does not guess over it. Two runs with the same name in two workspaces stay apart.

## Canvas

Open the Canvas from Orca's `+` menu or the command palette ("Craftar Graph Canvas"). The untitled tab is Orca's, and Orca does leave an empty `untitled.cgcanvas` on disk for it, at the root of the open workspace (seen on 2026-12-19, Orca 1.4.314), which git lists as untracked. You can delete that file once its tab is closed.

Or press **Open Canvas** at the top of the side panel. It looks for plain `.cgcanvas` files (not a link or a folder with that ending) at the root of the workspace in focus, no deeper, and opens `untitled.cgcanvas`, or else the first by name. When there is none it creates an empty `untitled.cgcanvas` there, the same file the `+` menu leaves, and opens it. A link or a folder under that name is not followed, opened nor replaced. With no workspace in focus, one on another computer (SSH, WSL or a paired Orca server) or a folder it cannot write, it writes nothing and says to use the `+` menu. The button has not been run in a real Orca yet.

The header numbers show working and waiting agent counts, tokens today, and the busiest account window (when it runs out at this pace and when it resets). The console lines on each card come from `agent read`, masked and kept in memory only, read only while a Canvas is open, on a pass every 15 s, sooner while a session is still unread (1.5 s) and 200 ms after the Canvas asks (8 sessions a pass, 3 at once, not again within 25 s). The Canvas counts as open until 20 s after its last request; it asks every 5 s.

The side panel has the same two views as tabs, and a third, Worktrees, under a header with **Open Canvas** (the diagram) and **Read again**. Its Feed is the Canvas's Feed, drawn by the same code from the same data; the number on the Feed tab is how many agents wait for you. With no agent running, the panel says only that. In a narrow panel the digest is one column and an entry takes a second line when its name and its state do not fit on one. Tasks groups the agents by state, with Finished closed at first: each row has how long it has been so, the agent's engine and name, then its progress and its task, or the tool it runs when the task only repeats its name, cut at the edge when it is long. A press on a row chooses that agent: its details show below it, with Open session when it has a terminal. The panel follows Orca's light and dark themes; the Canvas is dark only. Accounts, limits and tokens by workspace are in the Canvas's dock.

Worktrees groups every worktree of the repositories Orca knows, most urgent first. Work at risk: files not committed or commits on no remote, with no agent and no commit for two days or more. Ready to remove: clean and already in the default branch, or clean with its branch gone from the remote (a squash merge leaves its commits on no remote, and the row says so), or a folder that is gone while git still lists it; never the main checkout or the default branch. Active: an agent in it, or a commit in the last 24 hours. Idle: the rest, with the reason when work is not saved yet. Each row has its age, branch, reason, repository and path, with a mark when Orca does not list it; a press shows the git facts. A worktree only git lists has no agent Orca can show, so one with no commit of its own reads as ready to remove. The tab removes nothing.

Tasks shows each agent's progress when it has a `progress N%` mark in its last message. The Feed shows agents waiting for you, each with its open question when Orca gives one or else the first line of its last message, and those marked stuck, the digest from Today's memory, and the Today entries; no option buttons. Today is kept on disk since 0.9.4 (see Capabilities), so an update or a restart no longer empties it, and the digest counts from the start of its window, at most 24 hours back.

Clicking an agent's card opens its drawer: the header, the conversation the console already read (masked, kept in memory only, tool runs folded, with the time of that read), and, for a terminal agent, a box to reply. Send (or Enter) sends the typed text once to that agent's terminal; nothing is sent on open, close or refresh. A chat's drawer, a bot's chat card included, is read only for now and says so.

The drawer draws each message of the conversation as Markdown: paragraphs, **bold**, *italic*, `code`, fenced code blocks, lists, tables, headings, quotes and rules. A wide table or code block scrolls sideways inside itself. Markup in a message is never read as markup: `<b>` stays the text `<b>`. A link shows its text with its address beside it and cannot be clicked; an image shows its alt text only. What you sent from the drawer stays as you typed it.

When a Claude Code agent in a terminal asks a question with options, its drawer shows it as a form in place of the reply box: one choice, several, or your own words. Choosing sends nothing; Send answer does, as described above. The terminal shows the options of one question at a time, so when an agent asks several at once the form has the options of the first and a box for your own words for each of the others. When the screen is not understood whole, and for every other engine and for chats, the drawer shows the question's text only, to answer in Orca.

Open in Orca focuses a terminal agent's terminal. A bot's terminal card sends the same way, with no Open in Orca; a bot listed with no session has no drawer. A terminal Orca does not see as an agent offers only Open in Orca and Close terminal (a bot's card on such a terminal offers neither, and says why). Close terminal is offered on a terminal agent's card, never a chat's or a bot's. When the card's agent moves to another session, the drawer says so, reads and sends nothing more, and is opened again from the card.

Every agent has one card, with a link to the agent that started it. In one worktree, and in the Bots region, an agent stands below the one that started it, at any depth: a child, one it dispatched, or an agent of its run. An agent started from another worktree stays in its own, with a line that goes round the cards; only a child agent is drawn with its parent wherever it works. Side by side on top stand the agents nobody in that worktree started: first the one that leads a run, then the one with the most agents below it. Below one agent, more than three with nothing below them go in rows of at most three; those on top stay in one row. A worktree with no live agent has no card: its project's No activity row lists it, and what the row has no room for is counted as "+N". A project where no agent stands has no frame: Groups lists it. Its frame comes with its first agent and goes with its last one, and what you were looking at stays where it was. With nothing live and no bots, the Canvas says so. Archived worktrees and a bot's own are left out, and the panel still lists only worktrees with a live agent. An engine with no mark of its own here gets a neutral one.

Each subagent `worktree ps` lists has a small card below the agent that started it, with a violet line to it: its type, its task, its state and how long ago it started. It is not counted as an agent. It has no console and no conversation of its own, so a click on it opens its parent's drawer.

Each state has one mark, the same on the cards, the worktree headers, Feed, Tasks, Groups and the drawer: a yellow ring that turns is working, a green check is finished, an orange bubble needs you, and a still, dashed ring waits for its workers. With reduced motion set on your system the ring stands still. Orca tells the worker when an agent's state changes; while the Canvas or the panel is open the worker reads again half a second after such an event, but such reads start at least two seconds apart, and the Canvas draws each at once. With both closed (from 20 s after the Canvas closed, or twice `refreshSeconds` after the panel did) they start at least `refreshSeconds` apart, which keeps Today and the stuck rule going: an agent that starts and finishes between two of them is not noted as finished, and fewer of its actions count towards going in circles. Opening either one reads at once when the last read is older than two seconds. What Orca sends no event for shows at the next read (`refreshSeconds`). After a question or a permission request is closed in a Claude Code terminal, Orca still lists the agent as waiting; the plugin goes by what Claude Code says of itself, so such an agent no longer needs you.

The second bar shows five of Orca's own numbers, in this order, with the source and the time of the read in each tooltip: agents started, time agents worked, pull requests created, total tokens and active days. The first three say in their tooltip since when Orca counts. Total tokens, the cache included, and active days cover the last 30 days, today included, of Claude, Codex and OpenCode in Orca's workspaces. Orca's own screen may differ: it can show another period, it counts engines this plugin does not read, and it scans again only now and then.

A number with no data is left out, and with none of the five there is no second bar. A bar taller than about three rows, or one row in a window under 600 px high, scrolls inside itself.

Orca's data folder is `~/.config/orca` on Linux (or `orca` in `XDG_CONFIG_HOME`), measured with Orca 1.4.314. On macOS it should be `~/Library/Application Support/orca` and on Windows `%APPDATA%\orca`; neither was measured, nor was a file of OpenCode with any use in it. An Orca started with another data folder shows none of these numbers, or those of the usual folder.

The header's three buttons open a dock at the left, read only; the same button, its X or Esc closes it:

- Accounts: each account of this computer, how much of each window is used, when it runs out at this pace and when it resets.
- Groups: Bots and each project on the Canvas, how many agents each has and who waits for you. A click moves the Canvas to that frame. Below them stand the projects with no frame: one whose agents are drawn in another project says in which, and a click goes there; one with no live agent says No activity and is disabled. It stores nothing, and you cannot make groups of your own.
- Tokens: today's count, then all time, from Orca's newest 200 sessions, of the workspaces it still lists, and Antigravity's: their sum, then by workspace, pull request and task, with the cost when a price is set. It is not the bar's total tokens, which is Orca's own count.

They show what the Canvas already has: opening one reads nothing.

Canvas reads while open, `repo list` and `bot list` at most once each per `refreshSeconds`:

- `repo list`: displayName, badgeColor and repoIcon only; path, hooks, remote and git user never leave.
- `bot list`: id, name, agent, paused and chats only.
- Each bot's `avatar.png` from `~/.orca/bots/<slug>/avatar.png` (at most 256 KB, a regular file, not a link); nothing else of a bot folder is opened.

### Network

The only network request the plugin makes is the worker's download of the favicon Orca stored (the `repoIcon.source` is `favicon`) for every project the Canvas or its Groups pane lists, also one with no live agent, only while a Canvas is open and once per URL while the worker runs (a failed download is tried once more, five minutes later or after, and never again until Orca restarts the plugin), https only, no cookie or extra header, at most one redirect to https, 5 s timeout, 64 KB limit, images only, kept in memory. It tells that service the domain of each such project, idle ones included, and this machine's address.

## Log

The worker's log (`orca plugin logs`) says when history could not be read, when the panel could not be opened (`open: could not open the panel`), and, when an answer to the panel, the Canvas or its drawer held a value Orca refuses as JSON, which top-level field held it and its kind (for example `$.today (undefined)`), once per place; the answer is then sent as JSON. It never holds a value, a name or a path.

## Store images

`assets/icon.png` is drawn from `assets/icon.svg`. The cover and the three screenshots were drawn on 2026-12-19 by 0.7.1's own Canvas code in a
headless browser, on made-up `acme` data put through the worker's own functions for the console lines, the conversation, the digest
and Today, never from anybody's Orca. They show older versions: the Direction and Cleanup buttons, which are gone, the former gap between the top bar's icons and a cost chip, and neither the question form of 0.8.0 nor the second bar of 0.9.0. Draw them again when the Canvas changes.

## Logos

Engine logos shown on cards:

- Claude and Codex: from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT); see [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).
- Kiro and Antigravity: from images bundled with Orca, no license declared.
- Copilot: the inline SVG from Orca's agent catalog (GitHub's mark; its upstream source not verified).

Each is a mark of its owner (Anthropic, OpenAI, AWS, Google, GitHub), shown only to identify the engine.
