// Hand written synthetic test data for acme projects.

export const acmeWorktrees = {
  id: 'x',
  ok: true,
  result: {
    worktrees: [
      {
        path: '/home/acme/acme-portal',
        repo: 'acme-portal',
        displayName: 'main',
        branch: 'main',
        isMainWorktree: true,
        address: { worktree: 'wt_main' },
        agents: [
          {
            paneKey: 'structured-agent-session-sess1:tab1',
            address: 'term_acme1',
            orcaSessionId: 'sess1',
            parentPaneKey: null,
            state: 'working',
            agentType: 'claude',
            taskTitle: 'Implement login form',
            displayName: 'Login form',
            stateStartedAt: 1700000000000,
            updatedAt: 1700000100000,
          },
        ],
      },
      {
        path: '/home/acme/acme-portal/.worktrees/feat/acme-x',
        repo: 'acme-portal',
        displayName: 'feat/acme-x',
        branch: 'feat/acme-x',
        isMainWorktree: false,
        address: { worktree: 'wt_feat_x' },
        agents: [
          {
            paneKey: 'structured-agent-session-sess2:tab2',
            address: 'term_acme2',
            orcaSessionId: 'sess2',
            parentPaneKey: 'structured-agent-session-sess1:tab1',
            state: 'waiting',
            agentType: 'codex',
            taskTitle: 'Add user validation',
            displayName: 'Validation',
            stateStartedAt: 1700000200000,
            updatedAt: 1700000300000,
            subagents: [
              {
                paneKey: 'structured-agent-session-sess3:tab3',
                address: 'term_sub1',
                orcaSessionId: 'sess3',
                parentPaneKey: 'structured-agent-session-sess2:tab2',
                state: 'done',
                agentType: 'claude',
                taskTitle: 'Write unit tests',
              },
            ],
          },
        ],
      },
    ],
    totalCount: 2,
    truncated: false,
  },
}

export const acmeTerminals = {
  id: 'x',
  ok: true,
  result: {
    terminals: [
      {
        handle: 'term_acme1',
        title: 'Claude Code',
        agentIdentity: 'claude',
        worktreePath: '/home/acme/acme-portal',
      },
      {
        handle: 'term_acme2',
        title: 'Codex',
        agentIdentity: 'codex',
        worktreePath: '/home/acme/acme-portal/.worktrees/feat/acme-x',
      },
    ],
    totalCount: 2,
    truncated: false,
  },
}

export const acmeWorkers = {
  id: 'x',
  ok: true,
  result: {
    workers: [
      {
        dispatchId: 'disp1',
        taskId: 'task1',
        runId: 'run1',
        agentTerminalHandle: 'term_acme2',
        coordinatedFrom: 'coord_laptop',
        resource: {
          endpointIncarnation: 'structured:sess2',
          terminalHandle: 'term_acme2',
        },
      },
    ],
    totalCount: 1,
    truncated: false,
  },
}
