# Craftar Graph

Craftar Graph shows your Orca agents as one live graph: who started whom, who is working and who waits for you. It adds a Canvas (an editor tab for `.cgcanvas` files), a side panel with Feed, Tasks and Worktrees, and a status bar item. From a terminal agent's drawer on the Canvas you can reply to it, answer a Claude Code question, or close its terminal when it hangs. The Worktrees tab finds the worktrees agents left behind, says which hold unsaved work and which you can remove, and how much disk each takes.

![Craftar Graph beside its Canvas](assets/cover.png)

Craftar Graph is based on [Swarm Graph](https://github.com/purp1le/orca-swarm-graph) by purp1le (MIT); see Credits.

**Warning:** approving this plugin gives its worker the full rights of a Node process run as you (the `trusted-worker` profile), and its Orca CLI calls reach further than its capabilities. The worker runs only the read only Orca CLI commands listed below, plus the actions that only change what Orca shows (`terminal switch` from the Open session button, a Waiting for you card of the panel's Feed or a drawer's Open in Orca, `plugin open` of its own panel, and of a Canvas file from the panel's Open Canvas button), the one empty file that button creates when the workspace has no Canvas file, and what the person sends from a terminal agent's Canvas drawer, to that agent's own terminal (`terminal send`): the text they typed, or, to answer a question of Claude Code, one Esc that closes the question and then one message with the answer. From that drawer, or a chosen card's chip, Close terminal closes that agent's terminal and its tab (`terminal close`), only on a second press after it asks. It also reads that terminal's screen while its drawer shows a question, and when you answer it. A chat's drawer is read only for now. For the panel's Worktrees tab it runs git, read only, and sums each worktree's size on disk from file metadata (see Git below). Outside Orca it reads only the craftar run handles, a live coordinator's record of autonomy, Antigravity's token counts, each bot's `avatar.png`, and the numbers of four of Orca's own statistics files. The only network request the plugin makes is the favicon download (see Network below).

## Install

Craftar Graph is in Orca's community catalog. Search for Craftar Graph in Orca's plugin store, or run:

```
orca-ide plugin install llima.craftar-graph
```

You need Orca 1.4.312 or later. The CLI is `orca-ide` on Linux and `orca` on Windows and macOS.

The plugin runs code, so Orca asks you to approve it, and installs nothing until you do. It shows what the plugin would be granted and why: the `trusted-worker` profile (a Node process with your rights, see the warning above) and the six capabilities listed below, with the publisher, `llima`, and the source repository, since the community catalog is not Orca's official one. From the CLI, the install stops with `approval_required` and prints the command to run again with `--approve <fingerprint>`, a fingerprint bound to that version, its files and its access. Updating from a version before 0.9.4 asks again, for `storage:own`.

The catalog can list an older version than the repository's newest tag until its entry is updated. The second way installs straight from the repository, from its newest `v<version>` tag:

```
orca-ide plugin install llima/craftar-graph
```

`llima/craftar-graph@main` follows `main` when you update it, before any release. Either way Orca installs it as `llima.craftar-graph`, pinned to the exact commit, and asks for the same approval.

## Canvas

Open the Canvas from Orca's `+` menu or the command palette ("Craftar Graph Canvas"). The untitled tab is Orca's, and Orca does leave an empty `untitled.cgcanvas` on disk for it, at the root of the open workspace (seen on 2026-12-19, Orca 1.4.314), which git lists as untracked. You can delete that file once its tab is closed.

Or press **Open Canvas** at the top of the side panel. It looks for plain `.cgcanvas` files (not a link or a folder with that ending) at the root of the workspace in focus, no deeper, and opens `untitled.cgcanvas`, or else the first by name. When there is none it creates an empty `untitled.cgcanvas` there, the same file the `+` menu leaves, and opens it. A link or a folder under that name is not followed, opened nor replaced. With no workspace in focus, one on another computer (SSH, WSL or a paired Orca server) or a folder it cannot write, it writes nothing and says to use the `+` menu.

Drag the Canvas to move it, and use the wheel or the zoom buttons to zoom. The board's text cannot be selected, so a drag highlights nothing, and neither does a double click on a card; the drawer's conversation, the Feed and Tasks keep their text selectable, to copy from.

The header numbers show working and waiting agent counts, tokens today, and the busiest account window (when it runs out at this pace and when it resets). The console lines on each card come from `agent read`, masked and kept in memory only, read only while a Canvas is open, on a pass every 15 s, sooner while a session is still unread (1.5 s) and 200 ms after the Canvas asks (8 sessions a pass, 3 at once, not again within 25 s). The Canvas counts as open until 20 s after its last request; it asks every 5 s.

### Side panel

The side panel has the Canvas's Feed and Tasks as tabs, and a third, Worktrees, under a header with **Open Canvas** (the diagram) and **Read again**. Its Feed is the Canvas's Feed, drawn by the same code from the same data, but for one thing: there a Waiting for you card of an agent with a terminal opens that terminal in Orca (a click, Enter or Space; not a click that ends selecting its text), and a chat's card says to open it from Orca. The number on the Feed tab is how many agents wait for you. With no agent running, the panel says only that. In a narrow panel the digest is one column and an entry takes a second line when its name and its state do not fit on one. Tasks groups the agents by state, with Finished closed at first: each row has how long it has been so, the agent's engine and name, then its progress and its task, or the tool it runs when the task only repeats its name, cut at the edge when it is long. A press on a row chooses that agent: its details show below it, with Open session when it has a terminal. A coordinator with a record of autonomy (see Cards and states) has the same pill and colour on its row, and its details say what it may do, what it still asks and until when; in a panel under 260 px wide the pill is its drawing alone. The panel follows Orca's light and dark themes; the Canvas is dark only. Accounts, limits and tokens by workspace are in the Canvas's dock.

Worktrees groups every worktree of the repositories Orca knows, most urgent first. Work at risk: files not committed or commits on no remote, with no agent and no commit for two days or more. Ready to remove: clean and already in the default branch, or clean with its branch gone from the remote (a squash merge leaves its commits on no remote, and the row says so), or a folder that is gone while git still lists it; never the main checkout or the default branch. Active: an agent in it, or a commit in the last 24 hours. Idle: the rest, with the reason when work is not saved yet. Each row has its age, branch, reason, repository and path, with a mark when Orca does not list it; a press shows the git facts. A worktree only git lists has no agent Orca can show, so one with no commit of its own reads as ready to remove. The tab removes nothing.

Tasks shows each agent's progress when it has a `progress N%` mark in its last message. The Feed shows agents waiting for you, each with its open question when Orca gives one or else the first line of its last message, and those marked stuck, the digest from Today's memory, and the Today entries; no option buttons. Today is kept on disk (see Storage below), so an update or a restart does not empty it, and the digest counts from the start of its window, at most 24 hours back.

### Drawer

Clicking an agent's card opens its drawer: the header, the conversation the console already read (masked, kept in memory only, tool runs folded, with the time of that read), and, for a terminal agent, a box to reply. Send (or Enter) sends the typed text once to that agent's terminal; nothing is sent on open, close or refresh. A chat's drawer, a bot's chat card included, is read only for now and says so.

The drawer draws each message of the conversation as Markdown: paragraphs, **bold**, *italic*, `code`, fenced code blocks, lists, tables, headings, quotes and rules. A wide table or code block scrolls sideways inside itself. Past 10,000 table cells in one message, that table and any after it are shown as they were typed. Markup in a message is never read as markup: `<b>` stays the text `<b>`. A link shows its text with its address beside it and cannot be clicked; an image shows its alt text only. What you sent from the drawer stays as you typed it.

When a Claude Code agent in a terminal asks a question with options, its drawer shows it as a form in place of the reply box: one choice, several, or your own words. Choosing sends nothing; Send answer does, as Orca CLI commands describes below. The terminal shows the options of one question at a time, so when an agent asks several at once the form has the options of the first and a box for your own words for each of the others. When the screen is not understood whole, and for every other engine and for chats, the drawer shows the question's text only, to answer in Orca.

Open in Orca focuses a terminal agent's terminal. A bot's terminal card sends the same way, with no Open in Orca; a bot listed with no session has no drawer. A terminal Orca does not see as an agent offers only Open in Orca and Close terminal (a bot's card on such a terminal offers neither, and says why). Close terminal is offered on a terminal agent's card, never a chat's or a bot's. When the card's agent moves to another session, the drawer says so, reads and sends nothing more, and is opened again from the card.

### Cards and states

Every agent has one card, with a link to the agent that started it. In one worktree, and in the Bots region, an agent stands below the one that started it, at any depth: a child, one it dispatched, or an agent of its run. An agent started from another worktree stays in its own, with a line that goes round the cards; only a child agent is drawn with its parent wherever it works. Side by side on top stand the agents nobody in that worktree started: first the one that leads a run, then the one with the most agents below it. Below one agent, more than three with nothing below them go in rows of at most three; those on top stay in one row. A worktree with no live agent has no card: its project's No activity row lists it, and what the row has no room for is counted as "+N". A project where no agent stands has no frame: Groups lists it. Its frame comes with its first agent and goes with its last one, and what you were looking at stays where it was. With nothing live and no bots, the Canvas says so. Archived worktrees and a bot's own are left out, and the panel still lists only worktrees with a live agent. An engine with no mark of its own here gets a neutral one.

Each subagent `worktree ps` lists has a small card below the agent that started it, with a violet line to it: its type, its task, its state and how long ago it started. It is not counted as an agent. It has no console and no conversation of its own, so a click on it opens its parent's drawer.

Each state has one mark, the same on the cards, the worktree headers, Feed, Tasks, Groups and the drawer: a yellow ring that turns is working, a green check is finished, an orange bubble needs you, and a still, dashed ring waits for its workers. With reduced motion set on your system the ring stands still. Orca tells the worker when an agent's state changes; while the Canvas or the panel is open the worker reads again half a second after such an event, but such reads start at least two seconds apart, and the Canvas draws each at once. With both closed (from 20 s after the Canvas closed, or twice `refreshSeconds` after the panel did) they start at least `refreshSeconds` apart, which keeps Today and the stuck rule going: an agent that starts and finishes between two of them is not noted as finished, and fewer of its actions count towards going in circles. Opening either one reads at once when the last read is older than two seconds. What Orca sends no event for shows at the next read (`refreshSeconds`). After a question or a permission request is closed in a Claude Code terminal, Orca still lists the agent as waiting; the plugin goes by what Claude Code says of itself, so such an agent no longer needs you.

A coordinator whose owner let it work alone has a cyan card and an `autonomous` pill. With the pointer on the card, a box says what it may do, what it still asks you, until when, and since when. When that coordinator waits for you the card takes the usual orange look and keeps the pill. After the last day the record names, the colour goes and the pill says `autonomy ended`. The words come from a file the coordinator writes (see Files it reads below): they are shown, never checked, and the plugin allows, sends and changes nothing because of them. Only a coordinator its run names by `coordinator.handle` is coloured, in a local workspace whose own folder holds the file: one known by its tab's name, one in another worktree than the file's, a bot, or one on another computer is not.

### Bars and dock

The second bar shows five of Orca's own numbers, in this order, with the source and the time of the read in each tooltip: agents started, time agents worked, pull requests created, total tokens and active days. The first three say in their tooltip since when Orca counts. Total tokens, the cache included, and active days cover the last 30 days, today included, of Claude, Codex and OpenCode in Orca's workspaces. Orca's own screen may differ: it can show another period, it counts engines this plugin does not read, and it scans again only now and then.

A number with no data is left out, and with none of the five there is no second bar. A bar taller than about three rows, or one row in a window under 600 px high, scrolls inside itself.

The header's three buttons open a dock at the left, read only; the same button, its X or Esc closes it:

- Accounts: each account of this computer, how much of each window is used, when it runs out at this pace and when it resets.
- Groups: Bots and each project on the Canvas, how many agents each has and who waits for you. A click moves the Canvas to that frame. Below them stand the projects with no frame: one whose agents are drawn in another project says in which, and a click goes there; one with no live agent says No activity and is disabled. It stores nothing, and you cannot make groups of your own.
- Tokens: today's count, then all time, from Orca's newest 200 sessions, of the workspaces it still lists, and Antigravity's: their sum, then by workspace, pull request and task, with the cost when a price is set. It is not the bar's total tokens, which is Orca's own count.

They show what the Canvas already has: opening one reads nothing.

## What it reads, writes, runs and stores

In short: it reads Orca's agents and terminals through the Orca CLI, git's facts of each worktree, and a few files named below; it writes one file, an empty Canvas file, on your click; it sends to a terminal only on your press in that agent's drawer, and closes a terminal only on your second press in that drawer or on its chosen card; it stores Today alone; and it makes one kind of network request, a project's favicon. Every item follows.

### Capabilities

The manifest asks for exactly six capabilities:

- `workspace:read`: lists the workspaces and their paths.
- `agent:read`: reads the agent states in each workspace.
- `history:read`: reads the token counts of past sessions.
- `settings:own`: reads its own settings.
- `storage:own`: keeps Today on disk, under one key of the plugin's own storage, so that it survives an update or a restart of Orca: each Today entry (its kind, time, title and line, masked once more by the rule of an error's message and cut at 300 characters, so not always word for word what the panel shows, and the agent's id), at most 20 from the last 24 hours, and the time the day's digest counts from. Nothing else: no conversation, no question, no path, no token count beyond what an entry's line says. It is written when Today changes, at most once in five seconds.
- `terminal:send`: declared so that Orca's approval screen says the plugin types into terminals; what the drawer sends goes through the Orca CLI (`terminal send`), which no capability gates, never through `terminal.sendText`.

Capabilities not asked for: `workspace:write`, `agent:launch`, `secrets:own`, and any hook. Versions before 0.9.1 stored which sections of the panel were collapsed; that small record is left where it was, and nothing reads it. Orca has no capability for writing a file, so its approval screen does not mention the one file the plugin can write: on your click on Open Canvas, an empty `untitled.cgcanvas` in the workspace in focus, when its root holds no plain `.cgcanvas` file.

### Orca CLI commands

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

While a Canvas is open it also reads `repo list` and `bot list`, at most once each per `refreshSeconds`:

- `repo list`: displayName, badgeColor and repoIcon only; path, hooks, remote and git user never leave.
- `bot list`: id, name, agent, paused and chats only.
- Each bot's `avatar.png` from `~/.orca/bots/<slug>/avatar.png` (at most 256 KB, a regular file, not a link); nothing else of a bot folder is opened.

Files it reads outside Orca, read only:

- `coordinator.handle` and `agent-<N>.handle` of each Craftar run, in `~/.local/share/*/orchestration/runs`: the runs of **every** workspace on this computer, a client's included. It lists those folders and opens no other file in them, and nothing read there leaves the machine. A link in place of a workspace's folder, a run or a handle file is not followed; only a `craftarRunsDir` you set that is itself a link is read where it points. `craftarRunsDir` set to another folder makes it read only that one; `craftarRuns` off, none. The default of earlier versions, `~/.local/share/craftar/orchestration/runs`, may still be saved in your settings and means every workspace too: to read only that folder, write its absolute path.
- `docs/initiatives/<run>/autonomy.md` in the workspace of a live coordinator's own tab, for the run whose `coordinator.handle` names it (the last by name when several do), when the run's name is a date and a slug such as `2026-12-24-cart`. This one file and no other of that folder, at each read, no link followed in place of the file or of `docs`, `initiatives` or the run's folder, 256 KB at most. Kept, in memory only, masked and cut at 240 characters each: what the coordinator may do, what it asks, until when; and when it was given. Its last day is only compared with today, and its other text is not used. A file that is missing, a link, too large or not written as [Craftar Initiatives](https://github.com/llima/craftar-initiatives) agrees shows nothing. `craftarRuns` off, it is not read.
- Antigravity's conversation files, `<id>.db` under `~/.gemini/antigravity/conversations` and `~/.gemini/antigravity-cli/conversations`: only the token counts and step times, never the conversation text; no link is followed and nothing is stored.
- `orca-stats.json`, `orca-claude-usage.json`, `orca-codex-usage.json` and `orca-opencode-usage.json` in Orca's own data folder (Canvas only). These are Orca's internal files, not an interface it promises, so a new Orca may change them. Kept, in memory only: from the first, the number of agents started, the time they worked, the number of pull requests created and the date Orca counts from; from the other three, each day's token counts. Dropped while reading: project names, folders, branches, models, session ids and pull requests, which those files also hold. No other file of that folder is opened and no link is followed. A file that is missing, cut, over 64 MB or in a form this version does not know shows no numbers, and the rest goes on. Orca's data folder is `~/.config/orca` on Linux (or `orca` in `XDG_CONFIG_HOME`), measured with Orca 1.4.314. On macOS it should be `~/Library/Application Support/orca` and on Windows `%APPDATA%\orca`; neither was measured, nor was a file of OpenCode with any use in it. An Orca started with another data folder shows none of these numbers, or those of the usual folder.

The actions it can take:

- `terminal switch`: brings a terminal forward from the panel's Open session button or a Waiting for you card of its Feed, or from a Canvas drawer's Open in Orca.
- `plugin open <its own key> --panel tree`: opens the panel, run by the status bar item and the keybinding.
- `plugin open <its own key> --editor <file>`: opens a `.cgcanvas` file in the Canvas, run by the panel's Open Canvas button.
- `terminal close --terminal <handle> --tab`: closes one terminal agent's terminal and its tab, from Close terminal in its Canvas drawer or on its chosen card. The first press only asks, naming what follows: the process ends; Claude Code keeps its session on disk and you can resume it (for another agent, its session stays on disk as its program keeps it); a working agent and a coordinator of agents are named as such. Only the second press closes, and only within 30 seconds; Cancel, another card or a closed drawer drop the question. Just before, it reads `worktree ps` and `terminal list` again, and closes nothing when that agent is no longer in that terminal, its worktree is on another host or a bot's, or Orca no longer lists the terminal (Orca answers that it closed a terminal already closed). One call, never retried, never `--all`, never a kill or a signal: if Orca refuses, the drawer says so in Orca's words and points to Open in Orca; if Orca gives no answer, it says the close is not confirmed. It needs no new capability: Orca's approval of `terminal:send` already lets a plugin close the terminals it opened or that are in your focused workspace. Which ones Orca lets it close in practice was not measured in a real Orca.

### Git (Worktrees tab)

Orca lists only the worktrees it created; agents also make their own with git, and those pile up unseen. So the panel's Worktrees tab runs git, read only, and only when you open the tab or press Read again there, never on a timer. It runs git first in each local folder Orca lists, then in the folders that git lists for it, and in no other. These reads, exactly, and nothing else:

- `worktree list --porcelain -z`: the repository's worktrees, the ones Orca does not list too.
- `remote`, `symbolic-ref --quiet refs/remotes/origin/HEAD`, and `rev-parse --verify --quiet refs/heads/main` (or `master`): whether there is a remote, and the default branch.
- `status --porcelain=v2 --branch --untracked-files=normal --ignore-submodules=all -z`: files changed and untracked, and whether the branch's upstream is gone; submodules are not looked into.
- `rev-list --count HEAD --not --remotes`: commits on no remote branch.
- `merge-base --is-ancestor HEAD <origin's or the local default branch>`: whether its work is already in the default branch.
- `log -1 --format=%ct`: when its last commit was made.

Each one runs as an argument array with no shell, with `core.fsmonitor` off, every transport refused (`protocol.allow=never`), no signature check (`log.showSignature=false`, so `log` starts no gpg), none of the worker's own `GIT_` variables, no optional lock (`GIT_OPTIONAL_LOCKS=0`, so `status` writes no index), no prompt, no lazy fetch, and an 8 second limit; at most four run at a time. Each worktree, up to 500, gets its `status` read first; at most 200 are shown and read further, those with files not committed or a folder gone first, then each main checkout, and the rest are counted. It never fetches, pulls, pushes, prunes or removes anything, so what it says of the remote is as of your last fetch, and the tab says so. A repository's own configuration still applies to these reads: a clean filter it names, such as Git LFS's, can run during `status`, and Git LFS's may then write to its own store under `.git/lfs`. The answer is kept in the panel's page only.

The tab also says how much disk each worktree takes, and each group in all, so that you see what removing frees. Once the rows show, the worker sums each shown worktree's folder, two at a time: it lists the folders and reads each entry's metadata (`lstat`) for its size in blocks, as `du` counts; it follows no link, opens no file and reads no content, and counts a hard linked file once. `node_modules` is counted, and the row says so: it is what removing frees. Left out: a main checkout's `.git`, and any listed worktree inside another (agents keep theirs under `.worktrees`), so no byte is counted twice. Past 200,000 entries or 10 seconds in one worktree it stops and says "at least"; a folder that is gone counts 0 and says so. It runs only after a read of the tab, for that read's rows, and is kept in the panel's page only, never stored. A row carries no path beyond the one shown with `~`.

### The file it writes

The one file it writes, only when you press Open Canvas in the panel: an empty `untitled.cgcanvas` at the root of the workspace in focus, and only when that folder holds no plain `.cgcanvas` file (a link or a folder with that ending does not count). It never writes over or into a file, and never to `.gitignore` or `.git/info/exclude`.

### Storage

Today alone, under one key of the plugin's own storage, as Capabilities says. Everything else, the console lines, the conversations, a question's screen, the git facts, the sizes and a coordinator's record of autonomy, is kept in memory only and gone when Orca stops the plugin.

### Network

The only network request the plugin makes is the worker's download of the favicon Orca stored (the `repoIcon.source` is `favicon`) for every project the Canvas or its Groups pane lists, also one with no live agent, only while a Canvas is open and once per URL while the worker runs (a failed download is tried once more, five minutes later or after, and never again until Orca restarts the plugin), https only, no cookie or extra header, at most one redirect to https, 5 s timeout, 64 KB limit, images only, kept in memory. It tells that service the domain of each such project, idle ones included, and this machine's address.

### Log

The worker's log (`orca plugin logs`) says when history could not be read, when the panel could not be opened (`open: could not open the panel`), and, when an answer to the panel, the Canvas or its drawer held a value Orca refuses as JSON, which top-level field held it and its kind (for example `$.today (undefined)`), once per place; the answer is then sent as JSON. It never holds a value, a name or a path.

## Status

1.2.1 masks text it could show in part or whole. An error's message, and a text of a coordinator's `autonomy.md`, are now masked before they are cut, so a secret at the cut no longer shows its beginning; one that holds a word of more than 2,000 characters ends there, with `…`, and so does an account's error note. When one of these holds a character nobody can see, or a terminal's colour code, and a secret is found in it with or without them, the whole of it is shown as `•••`. The type of an agent, a subagent or a bot, an account's plan and its error note, and the error of a conversation that could not be read are now masked too; a type of up to 64 lowercase letters and hyphens, with at most one colon, is shown as it is. Not yet run in Orca.

1.2.0 draws a coordinator its owner lets work alone in cyan: its card on the Canvas and its row in Tasks, with an `autonomous` pill, and what it may do, what it still asks and until when. It reads one more file for that, an initiative's `autonomy.md`, which only changes what is drawn and authorises nothing. One that needs you keeps the orange card, with the pill. Seen in an isolated Orca 1.4.320 on Linux with made-up data, before two later fixes (how the file is read, and where the box beside a card goes); an autonomous coordinator that needs you was not seen there.

1.1.2 fixes messages that could hold the Canvas up when a drawer drew them as Markdown: very long runs of spaces, tildes or backticks, and tables one very wide row made huge. Past 10,000 table cells in one message, that table and any after it are now shown as they were typed; a message within that limit is drawn as before. Not yet run in Orca.

1.1.1 reads a long question whose rows hold a dash, an arrow, a bullet or a check mark: when `worktree ps` cut it at 400 characters, the drawer showed only the question's text before. A soft hyphen in such a question now gives no form, since a terminal draws it in no cell. Not yet run in Orca.

1.1.0 makes each Waiting for you card of the side panel's Feed open that agent's terminal in Orca, on a click, Enter or Space, as Open session does in Tasks. A chat's card says to open it from Orca. If the agent or its terminal is gone, the panel says so and reads the list again, and Open session in Tasks now says a refusal too, which it dropped before. Not yet run in Orca.

1.0.2 reads the question form of a Claude Code session started with a name (`claude --name`), whose drawer showed only the question's text before. 1.0.1 is 1.0.0 with one change: dragging the Canvas moves it and no longer selects the text of the cards it crosses (a card's text cannot be selected at all now). Text in the drawer, the Feed and Tasks can still be selected and copied. 1.0.0 is the content of 0.9.6. Its owner reports using it in Orca on Linux: the Canvas and its drawer, the side panel since 0.9.2, its Worktrees tab, and the drawer's messages drawn as Markdown.

Measured in Orca 1.4.314 with throwaway Claude Code terminals and made-up text: the worker's send of a reply, and the code that reads a question and sends its answer, run outside the plugin.

Not measured:

- Which terminals Orca lets the plugin close in practice (Close terminal), and closing a real Claude Code agent with it.
- The drawer's own Send, its hold and Send again, and Send answer, pressed in a real Orca.
- The Worktrees tab's sizes in a real Orca.
- macOS and Windows: Orca's data folder there, and Windows paths beyond tests.
- Other versions of Claude Code for the question form, and text Claude Code suggests at its prompt (the answer then stays in the drawer).
- Whether a Kiro run started without a terminal tab appears in `worktree ps`.

What changed in each version is on the [releases page](https://github.com/llima/craftar-graph/releases).

## How agents are linked

Measured on a live Orca (2026-12-18): a worker of a local `orchestration dispatch` is linked to the session that dispatched it by `parentPaneKey`, and `worker-list` leaves its `coordinatedFrom` empty (Orca fills that field only with a paired peer's label). The tree marks such an edge "Orca orchestration" and its parent as a coordinator. The mark assumes the session that opened the worker's pane is the one that dispatched it (the worker-list row names no dispatcher), it holds only while the worker's row is among the 100 rows `worker-list` returns (past that, the edge reads "Orca" again), and it stays after the dispatch has finished. Craftar runs are linked as the next section says, and subagents come from `worktree ps`.

A Craftar run is linked by its handle files. A run's `agent-<N>.handle` files name its agents' terminals, and its `coordinator.handle` the coordinator's. A run with no `coordinator.handle` is led by the tab titled exactly `COORDENADOR` or `COORDINATOR` (a status glyph of Claude Code before it does not count) in the worktree where the run's live agents are, and only when nothing speaks against it: there is one such tab and no more in those worktrees, one agent runs in it, no run's file names it, no other live run would take it too, and no run with a live agent there has lost the coordinator its file names. Otherwise the agents stay without a coordinator.

A `coordinator.handle` always wins, also one whose terminal is closed, that holds no handle or that is a link: the run then has no coordinator on the Canvas until the file is written again or removed. A name may be any tab's, while the file is what the run itself says, so the plugin does not guess over it. For the same reason a coordinator known only by its tab's name never shows as autonomous. Two runs with the same name in two workspaces stay apart.

## Releases

A `v<version>` tag is a release. `.github/workflows/release.yml` makes it after `ci` passes on `main` with a version not yet
tagged, and only once the repository's owner approves the run in the `orca-release` environment, which the owner sets up with
a required reviewer and `main` only; with no such environment, or one that requires no reviewer, it releases nothing. A tag by
hand or a catalog entry is the owner's decision.

## Credits

Craftar Graph is based on [Swarm Graph](https://github.com/purp1le/orca-swarm-graph) by purp1le, under the MIT license; see `LICENSE`.

What is ported: the Orca CLI runner and its allow list, the tree model, the masking of secrets and addresses, the token counts and cost, the price formatter, the account and limit reading, the Antigravity token counts, the stuck mark (no activity, permission waiting, going in circles), the Today section and its digest (kept on disk, see Storage), the dictionary (i18n.ts, strings.ts), the Canvas, its left dock and its console lines, English only.

What is left out: Swarm Graph's group editor, cards inbox, bot asks, option buttons, pins, renaming, the model summary, other machines, and every write but four: what the drawer sends on your click, the terminal Close terminal closes on your second press, the one empty Canvas file that Open Canvas may create on yours, and Today, kept in the plugin's own storage.

### Logos

- Claude and Codex: from [LobeHub Icons](https://github.com/lobehub/lobe-icons) (MIT); see [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md).
- Kiro and Antigravity: from images bundled with Orca, no license declared.
- Copilot: the inline SVG from Orca's agent catalog (GitHub's mark; its upstream source not verified).

Each is a mark of its owner (Anthropic, OpenAI, AWS, Google, GitHub), shown only to identify the engine.

## Store images

`assets/icon.png` is drawn from `assets/icon.svg`. The four screenshots were drawn on 2026-12-20 by 1.0.0's own Canvas and side panel code in a headless browser, loaded as Orca loads them, the fourth with the panel set beside a dimmed Canvas in a plain page; the cover sets the name and a cut of the Canvas in such a page. All of it is on made-up `acme` data put through the worker's own functions for the tree and the console lines, never from anybody's Orca. Draw them again when the Canvas or the panel changes.
