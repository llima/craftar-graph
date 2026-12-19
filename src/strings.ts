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
  'ab.stuck': 'Stuck',
  'ab.idle': 'no activity for {m}',
  'ab.permission': 'waiting on a permission request for {m}',
  'ab.loop': 'going in circles: the same thing {n|# time|# times}{what}',

  // --- Filter (from SG addonb-panel.tsx) ---
  'ab.filterAll': 'All',
  'ab.filterNeeds': 'Waiting',
  'ab.filterStuck': 'Stuck',
  'ab.filterLabel': 'Show',
  'ab.noneStuck': 'Nobody is stuck',
  'ab.noneNeeds': 'Nobody is waiting for you',

  // --- Time formats (from SG panel.tsx) ---
  'ab.min': '{m} min',
  'ab.h': '{h} h',
  'ab.hmin': '{h} h {m} min',
  'ab.now': 'now',
  'ab.unknown': 'unknown',

  // --- Craftar Graph strings (cg.*) ---

  // Panel sections
  'cg.section.today': 'Today',
  'cg.section.direction': 'Direction',
  'cg.section.cost': 'Cost',
  'cg.section.account': 'Account',
  'cg.section.cleanup': 'Cleanup',
  'cg.section.agents': 'Agents',

  // Empty states
  'cg.empty.noPlans': 'No plans found',
  'cg.empty.noTokenData': 'No token data',
  'cg.empty.noAccounts': 'No accounts',
  'cg.empty.scanning': 'Scanning...',
  'cg.canvasHint': "The Canvas also opens from Orca's + menu or the command palette: Craftar Graph Canvas.",
  'cg.empty.noWorkspaces': 'No workspaces',
  'cg.empty.noAgents': 'No agents running in Orca',

  // Actions
  'cg.action.openSession': 'Open session',
  'cg.cost.sessionsTotal': 'These sessions together',
  'cg.cost.whatCounts': "All time: Orca's newest 200 sessions, of the workspaces it still lists, and Antigravity's. The bar's total tokens are Orca's own count, of the last 30 days.",
  'cg.action.openCanvas': 'Open Canvas',
  'cg.canvasOpen.noWorkspace': "No Canvas file here, and none was created: use Orca's + menu, Craftar Graph Canvas.",
  'cg.canvasOpen.notShown': 'Not confirmed that the Canvas opened. Its file is at the root of this workspace: if you do not see it, open it from the file list.',
  'cg.tabs.label': 'Views',
  'cg.tabs.overview': 'Overview',
  'cg.tabs.feed': 'Feed',
  'cg.tabs.feedCount': 'Feed ({n})',
  'cg.tabs.tasks': 'Tasks',
  'cg.feed.waiting': 'Waiting for you',
  'cg.feed.none': 'Nothing waits for you',
  'cg.tasks.progress': '{n}% done',

  // Notes
  'cg.cleanup.note': 'Removes nothing: remove a workspace in Orca yourself.',

  // Details labels
  'cg.detail.description': 'Description',
  'cg.detail.task': 'Task',
  'cg.detail.state': 'State',
  'cg.detail.link': 'Link',
  'cg.detail.worktree': 'Worktree',
  'cg.detail.tool': 'Tool',
  'cg.detail.stuck': 'Stuck',

  // State texts
  'cg.state.since': '{state} since {m} min',
  'cg.state.stuck': 'stuck',
  'cg.state.subagent': 'subagent',

  // Link texts (source labels)
  'cg.link.coordinates': 'coordinates {n|# agent|# agents}',
  'cg.link.alsoClaimedBy': 'also claimed by {runs}',
  'cg.link.orcaOrchestration': 'Orca orchestration',
  'cg.link.craftarRun': 'craftar run',
  'cg.link.noLink': 'no recorded link',

  // View texts
  'cg.view.waiting': 'Waiting: {title}',
  'cg.view.in': 'in {worktree}',

  // Today section
  'cg.today.working': '{n} working',
  'cg.today.waiting': '{n} waiting',
  'cg.today.stuck': '{n} stuck',
  'cg.today.doneSince': '{n} done since the plugin started at {time}',
  'cg.today.tokensToday': '{tokens|# token|# tokens} today',
  'cg.today.tokensTodayPartial': '{tokens|# token|# tokens} today (partial)',
  'cg.today.tightest': 'tightest {label} {pct}%',
  'cg.today.waitingForYou': 'waiting for you',
  'cg.today.finished': 'finished',
  'cg.today.staleWorkspace': 'stale workspace',
  'cg.today.limitUsed': '{window}: {pct}% used',

  // Worker messages
  'cg.worker.noTree': 'no tree loaded',
  'cg.worker.invalidInput': 'invalid input',
  'cg.worker.agentNotFound': 'agent not found',
  'cg.worker.noHandle': 'agent has no terminal handle',
  'cg.worker.chatSession': 'This is a chat session with no terminal tab: open it from Orca.',
  'cg.worker.refreshed': 'refreshed ({n|# agent|# agents})',

  // Direction section
  'cg.direction.notSet': 'No plan file set',
  'cg.direction.notFound': 'No file or folder at the plan path',
  'cg.direction.noGoal': 'No goal or items found in the plan',
  'cg.direction.unreadable': 'The plan file could not be read',

  // Cost section
  'cg.cost.unavailable': 'Session history is not available',
  'cg.cost.tokensFormat': '{n|# token|# tokens}',
  'cg.cost.todaySince': 'Today, since {time}',
  'cg.cost.allTime': 'All time, every session the plugin reads',

  // Account section
  'cg.account.active': 'active',
  'cg.account.inactive': 'inactive',
  'cg.account.left': '{left}% left',
  'cg.account.resets': 'resets {time}',
  'cg.account.runsOut': 'runs out in {time}',
  'cg.account.exhausted': 'exhausted',
  'cg.account.runsOutMin': 'runs out in {m} min',
  'cg.account.runsOutH': 'runs out in {h}h {m}m',
  'cg.account.runsOutDays': 'runs out in {d|# day|# days}',
  'cg.account.window.session': 'Session',
  'cg.account.window.fableWeek': 'Fable week',
  'cg.account.window.week': 'Week',
  'cg.account.window.month': 'Month',

  // Cleanup section
  'cg.cleanup.idleDays': 'idle {d|# day|# days}',
  'cg.cleanup.detail.workspace': 'Workspace',
  'cg.cleanup.detail.idle': 'Idle',
  'cg.cleanup.detail.days': '{n|# day|# days}',
  'cg.cleanup.detail.merge': 'Merge',
  'cg.cleanup.detail.outcome': 'Outcome',

  // Antigravity
  'cg.agy.unread': 'An Antigravity conversation could not be read',

  // Callout titles
  'cg.callout.direction': 'Plan not shown',
  'cg.callout.cost': 'Cost not available',
  'cg.callout.account': 'Accounts not available',
  'cg.callout.cleanup': 'Cleanup not available',
  'cg.callout.snapshot': 'Orca not readable',

  // CLI error messages
  'cg.cli.notFound': 'Orca CLI not found',
  'cg.git.notFound': 'git not found',
  'cg.cleanup.keep.main': 'main branch',
  'cg.cleanup.keep.folder': 'not a git workspace',
  'cg.cleanup.keep.pinned': 'pinned',
  'cg.cleanup.keep.live': 'agent running',
  'cg.cleanup.keep.terminal': 'terminal open',
  'cg.cleanup.keep.recent': 'active recently',
  'cg.cleanup.keep.dirty': 'uncommitted changes',
  'cg.cleanup.keep.unknown': 'cannot be identified',
  'cg.cleanup.keep.orca': 'Orca keeps it',
  'cg.cleanup.merge.merged': 'merged',
  'cg.cleanup.merge.pr-merged': 'PR merged',
  'cg.cleanup.merge.pr-closed': 'PR closed',
  'cg.cleanup.merge.ahead': 'ahead of main',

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
}
