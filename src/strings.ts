// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/strings.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The dictionary: every interface string in English. Keys are grouped by area; `t(key, vars)` looks them up.
// `{name}` is a value; `{n|one|other}` picks a plural form, `#` inside a form is the number.
// SG keys kept where SG has the same text, new keys prefixed `cg.*` for Craftar Graph.

export const STRINGS: Record<string, string> = {
  // --- Stuck marks (from SG addonb-strings.ts, keys ab.*) ---
  'ab.idle': 'no activity for {m}',
  'ab.permission': 'waiting on a permission request for {m}',
  'ab.loop': 'going in circles: the same thing {n|# time|# times}{what}',

  // --- Time formats (from SG panel.tsx) ---
  'ab.min': '{m} min',
  'ab.h': '{h} h',
  'ab.hmin': '{h} h {m} min',
  'ab.now': 'now',

  // Empty states
  'cg.empty.noTokenData': 'No token data',
  'cg.empty.noAccounts': 'No accounts',
  'cg.empty.noAgents': 'No agents running in Orca',

  // Actions
  'cg.action.openSession': 'Open session',
  'cg.cost.sessionsTotal': 'These sessions together',
  'cg.cost.whatCounts': "All time: Orca's newest 200 sessions, of the workspaces it still lists, and Antigravity's. The bar's total tokens are Orca's own count, of the last 30 days.",
  'cg.panel.name': 'Craftar Graph',
  'cg.action.readAgain': 'Read again',
  'cg.action.openCanvas': 'Open Canvas',
  'cg.canvasOpen.noWorkspace': "No Canvas file here, and none was created: use Orca's + menu, Craftar Graph Canvas.",
  'cg.canvasOpen.notShown': 'Not confirmed that the Canvas opened. Its file is at the root of this workspace: if you do not see it, open it from the file list.',
  'cg.feed.openTitle': "Open this agent's terminal in Orca",
  'cg.feed.openTerminal': 'Open terminal ›',
  'cg.feed.chatOnly': 'A chat with no terminal: open it from Orca.',
  'cg.feed.gone': 'That agent is no longer listed.',
  'cg.feed.notOpened': 'Not confirmed that the terminal opened. Open it from Tasks, or in Orca.',
  'cg.tabs.label': 'Views',
  'cg.tabs.feed': 'Feed',
  'cg.tabs.tasks': 'Tasks',
  'cg.tasks.needs': 'Waiting for you',
  'cg.tasks.working': 'Working',
  'cg.tasks.waits': 'Waits for workers',
  'cg.tasks.done': 'Finished',

  // Details labels
  'cg.detail.description': 'Description',
  'cg.detail.task': 'Task',
  'cg.detail.state': 'State',
  'cg.detail.link': 'Link',
  'cg.detail.worktree': 'Worktree',
  'cg.detail.tool': 'Tool',
  'cg.detail.stuck': 'Stuck',
  'cg.detail.autonomy': 'Autonomy',

  // What an owner lets a coordinator do alone
  'cg.auto.on': 'autonomous',
  'cg.auto.ended': 'autonomy ended',
  'cg.auto.head': 'Autonomous',
  'cg.auto.headEnded': 'Autonomy ended',
  'cg.auto.may': 'May',
  'cg.auto.asks': 'Asks you',
  'cg.auto.until': 'Until',
  'cg.auto.since': 'Since',
  'cg.auto.mayValue': 'may {what}',
  'cg.auto.endedValue': 'ended; could {what}',

  // State texts
  'cg.state.since': '{state} since {m} min',

  // Link texts (source labels)
  'cg.link.coordinates': 'coordinates {n|# agent|# agents}',
  'cg.link.alsoClaimedBy': 'also claimed by {runs}',
  'cg.link.orcaOrchestration': 'Orca orchestration',
  'cg.link.craftarRun': 'craftar run',
  'cg.link.noLink': 'no recorded link',

  // Today section
  'cg.today.waitingForYou': 'waiting for you',
  'cg.today.finished': 'finished',
  'cg.today.limitUsed': '{window}: {pct}% used',

  // Worker messages
  'cg.worker.noTree': 'no tree loaded',
  'cg.worker.invalidInput': 'invalid input',
  'cg.worker.agentNotFound': 'agent not found',
  'cg.worker.noHandle': 'agent has no terminal handle',
  'cg.worker.chatSession': 'This is a chat session with no terminal tab: open it from Orca.',
  'cg.worker.refreshed': 'refreshed ({n|# agent|# agents})',

  // Cost section
  'cg.cost.unavailable': 'Session history is not available',

  // Account section
  'cg.account.active': 'active',
  'cg.account.inactive': 'inactive',
  'cg.account.window.session': 'Session',
  'cg.account.window.fableWeek': 'Fable week',
  'cg.account.window.week': 'Week',
  'cg.account.window.month': 'Month',

  // Antigravity
  'cg.agy.unread': 'An Antigravity conversation could not be read',

  // CLI error messages
  'cg.cli.notFound': 'Orca CLI not found',

  // Chat send
  'cg.chat.empty': 'Type a message first.',
  'cg.chat.tooLong': 'The message is longer than 4000 characters.',
  'cg.chat.control': 'The message holds control characters. Remove them and send again.',
  'cg.chat.dash': 'A message cannot start with "-": Orca would read it as an option.',
  'cg.chat.moved': 'This card now shows another session. Close the drawer and open the card again.',
  'cg.chat.agentGone': 'This terminal no longer holds the agent this drawer opened. Nothing was sent.',
  'cg.chat.checkFailed': 'Could not check that the agent is still in this terminal. Nothing was sent.',
  'cg.chat.noSession': 'Orca gives no session for this card, so there is nothing to reply to here.',
  'cg.chat.noConversation': 'Orca gives no session for this agent, so its conversation cannot be shown here.',
  'cg.chat.noAgent': 'Orca does not see a running agent in this terminal, so there is nothing to reply to here.',
  'cg.chat.notAdmitted': 'Orca\'s send cannot reach this session from here. Nothing was sent.',
  'cg.chat.chatNotYet': 'Replying in a chat is not available yet.',
  'cg.chat.notRecognized': 'Orca does not see a running agent in this terminal. Nothing was sent.',
  'cg.chat.busy': 'A message to this session is still being sent.',
  'cg.close.noAgent': 'This card has no terminal to close. Nothing was closed.',
  'cg.close.busy': 'This terminal is already being closed.',
  'cg.close.checkFailed': 'Orca could not be read just before closing. Nothing was closed.',
  'cg.close.gone': 'This terminal no longer holds the agent this drawer opened. Nothing was closed.',
  'cg.close.refused': 'Orca did not close it: {why}. Use Open in Orca to close it there.',
  'cg.close.notConfirmed': 'Not confirmed: Orca gave no answer. Look at the terminal in Orca before you press again.',
  'cg.close.done': 'Closed.',
  'cg.close.doneLine': 'The card goes at the next read.',
  'cg.close.lapsed': 'The question lapsed after 30 seconds. Press Close terminal again to be asked again.',
  'cg.chat.earlier': 'An earlier send was not confirmed and may have arrived. After it: {line}',
  'cg.ask.none': 'The question is no longer open in the terminal. Nothing was sent.',
  'cg.ask.permission': 'The terminal now shows a permission request, not this question. Nothing was sent.',
  'cg.ask.changed': 'The terminal now shows another question. Nothing was sent.',
  'cg.ask.unread': 'The question could not be read whole from the terminal. Nothing was sent: answer it there.',
  'cg.ask.typed': 'An answer is already being typed in the terminal. Nothing was sent: finish it there.',
  'cg.ask.incomplete': 'Answer every question first. Nothing was sent.',
  'cg.ask.escLost': 'Not confirmed: the Esc that closes the question may have arrived. Your answer was not sent.',
  'cg.ask.notIdle': 'The question was closed, but the agent was not back at its prompt in time. Your answer was not sent: the reply box keeps it.',
  'cg.ask.draft': 'The question was closed, but the terminal\'s prompt is not empty, and its text would stick to your answer. It was not sent: the reply box keeps it. Clear the prompt first.',
  'cg.ask.refused': 'The question was closed, but Orca refused the message because the terminal asks something else now. Your answer may stand typed in the terminal. Check it there before you send what the reply box keeps.',
  'cg.ask.notConfirmed': 'The question was closed, but the answer was not confirmed and may have arrived. Check the terminal before you send what the reply box keeps.',
  'cg.ask.dropped': 'The question is no longer open. Your answer was not sent: the reply box keeps it.',
  'cg.ask.stillOpen': 'The Esc was sent, but the question was not seen to close. Your answer was not sent.',
  'cg.ask.unknown': 'Not confirmed: nothing says whether the answer reached the terminal. Check it there.',
  'cg.chat.refused': 'Orca refused the message because the terminal asks something else now. Your text may stand typed in the terminal. Check it there before sending again.',
  'cg.chat.notConfirmed': 'Not confirmed. Check the session in Orca before sending again.',
  'cg.git.notFound': 'git was not found on PATH.',
  'cg.tabs.worktrees': 'Worktrees',
  'cg.wt.risk': 'Work at risk',
  'cg.wt.ready': 'Ready to remove',
  'cg.wt.active': 'Active',
  'cg.wt.idle': 'Idle',
  'cg.wt.reading': 'Reading git...',
  'cg.wt.none': 'No worktree found in the repositories Orca knows.',
  'cg.wt.stale': 'As of the last fetch: git here reads local refs only and never fetches.',
  'cg.wt.more': 'And {n|# more worktree|# more worktrees}, not read.',
  'cg.wt.notInOrca': 'not in Orca',
  'cg.wt.listFailed': '{repo}: git could not list its worktrees',
  'cg.wt.failed': 'git could not be read.',
  'cg.wt.notCommitted': '{n|# file|# files} not committed',
  'cg.wt.notPushed': '{n|# commit|# commits} on no remote',
  'cg.wt.idleFor': 'idle {n|# day|# days}',
  'cg.wt.inDefault': 'Clean, and already in {branch}',
  'cg.wt.gone': 'Clean, its branch is gone from the remote',
  'cg.wt.goneUnpushed': '{n|# commit is|# commits are} on no remote',
  'cg.wt.missing': 'The folder is gone; git still lists it',
  'cg.wt.agentIn': '{name} is in it',
  'cg.wt.today': 'Committed in the last day',
  'cg.wt.cleanFor': 'Clean, nothing for {n|# day|# days}',
  'cg.wt.clean': 'Clean',
  'cg.wt.noRemote': 'no remote',
  'cg.wt.unreadable': 'git could not read it',
  'cg.wt.f.path': 'Path',
  'cg.wt.f.size': 'Size',
  'cg.wt.sizing': 'sizing',
  'cg.wt.size.atLeast': 'at least {size} (stopped at a limit)',
  'cg.wt.size.nodeModules': 'node_modules included',
  'cg.wt.size.gone': 'the folder is gone',
  'cg.wt.size.skipped': 'without the worktrees inside it',
  'cg.wt.f.repo': 'Repository',
  'cg.wt.f.inOrca': 'In Orca',
  'cg.wt.f.branch': 'Branch',
  'cg.wt.f.upstream': 'Upstream',
  'cg.wt.f.unpushed': 'Not pushed',
  'cg.wt.f.uncommitted': 'Not committed',
  'cg.wt.f.inDefault': 'In {branch}',
  'cg.wt.f.inMain': 'In the default branch',
  'cg.wt.f.lastCommit': 'Last commit',
  'cg.wt.f.agents': 'Agents',
  'cg.wt.v.yes': 'Yes',
  'cg.wt.v.notInOrca': 'No: git lists it, Orca does not',
  'cg.wt.v.detached': 'none (detached)',
  'cg.wt.v.none': 'none',
  'cg.wt.v.gone': '{name}, gone from the remote',
  'cg.wt.v.changed': '{n} changed, {u} untracked',
  'cg.wt.v.merged': 'yes (local refs)',
  'cg.wt.v.notMerged': 'no (local refs)',
  'cg.wt.v.unknown': 'unknown',
  'cg.wt.v.ago': '{age} ago',
  'cg.wt.v.folderGone': 'the folder is gone',
}
