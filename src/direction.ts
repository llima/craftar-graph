// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/sources.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Direction: reads plan files and returns their parsed content. Ported from readPlans of SG src/sources.ts.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { parsePlan, isPlanCandidate, type PlanInfo } from './plan'
import { maskSecrets } from './console'

export type { PlanInfo }

export type Direction = { path: string; plans: PlanInfo[]; error: string | null }

/** Expands a leading ~ to the home directory. */
export function expandHome(path: string, home: string = homedir()): string {
  if (path.startsWith('~/')) return join(home, path.slice(2))
  if (path === '~') return home
  return path
}

/** Mask every string field in a plan. */
function maskPlan(plan: PlanInfo): PlanInfo {
  return {
    file: plan.file,
    title: maskSecrets(plan.title),
    goal: plan.goal ? maskSecrets(plan.goal) : null,
    items: plan.items.map((item) => maskSecrets(item)),
    updatedAt: plan.updatedAt,
  }
}

/** Reads the direction from a plan path: a file, or a folder of plan files. */
export function readDirection(path: string): Direction {
  if (!path) {
    return { path, plans: [], error: 'No plan file set' }
  }

  const expanded = expandHome(path)
  const maskedPath = maskSecrets(path)

  try {
    if (!existsSync(expanded)) {
      return { path: maskedPath, plans: [], error: 'No file or folder at the plan path' }
    }

    const st = statSync(expanded)
    const files = st.isDirectory()
      ? readdirSync(expanded)
          .filter(isPlanCandidate)
          .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
          .map((f) => join(expanded, f))
      : [expanded]

    const plans: PlanInfo[] = []
    for (const f of files.slice(0, 20)) {
      const text = readFileSync(f, 'utf8').slice(0, 200_000)
      const plan = parsePlan(f.split('/').pop() ?? f, text, statSync(f).mtimeMs)
      if (plan && (plan.goal || plan.items.length > 0)) {
        plans.push(maskPlan(plan))
      }
    }

    return {
      path: maskedPath,
      plans,
      error: plans.length === 0 ? 'No goal or items found in the plan' : null,
    }
  } catch (e) {
    return { path: maskedPath, plans: [], error: `Failed to read the plan: ${(e as Error).message}` }
  }
}
