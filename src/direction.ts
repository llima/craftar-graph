// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/sources.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Direction: reads plan files and returns their parsed content. Ported from readPlans of SG src/sources.ts.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, win32 } from 'node:path'
import { homedir } from 'node:os'
import { parsePlan, isPlanCandidate, type PlanInfo } from './plan'
import { maskSecrets } from './console'
import { t } from './i18n'
import { expandHome } from './runs'

export type { PlanInfo }

export type Direction = { path: string; plans: PlanInfo[]; error: string | null }

/** The last part of a path, without its folders. Only Windows has the backslash as a separator; elsewhere it is part of a name. */
export function fileName(path: string, platform: NodeJS.Platform = process.platform): string {
  return (platform === 'win32' ? win32 : posix).basename(path)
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
export function readDirection(path: string, platform: NodeJS.Platform = process.platform): Direction {
  if (!path) {
    return { path, plans: [], error: t('cg.direction.notSet') }
  }

  const expanded = expandHome(path, homedir(), platform)
  const maskedPath = maskSecrets(path)

  try {
    if (!existsSync(expanded)) {
      return { path: maskedPath, plans: [], error: t('cg.direction.notFound') }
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
      const plan = parsePlan(fileName(f, platform), text, statSync(f).mtimeMs)
      if (plan && (plan.goal || plan.items.length > 0)) {
        plans.push(maskPlan(plan))
      }
    }

    return {
      path: maskedPath,
      plans,
      error: plans.length === 0 ? t('cg.direction.noGoal') : null,
    }
  } catch (e) {
    return { path: maskedPath, plans: [], error: t('cg.direction.unreadable') }
  }
}
