// Shared Canvas types that the editor may load without loading the worker.

import type { Tree } from './types'
import type { LogLine } from './canvas-console'
import type { Account } from './accounts'
import type { PlanInfo } from './direction'
import type { CostView } from './cost'
import type { ForecastView } from './forecast'
import type { Digest, TodayEntry } from './today'

export type CanvasExtras = {
  bots: { id: string; name: string; agent: string; paused: boolean; chats: number; avatar: string | null }[]
  projects: Record<string, { color: string | null; icon: string | null }>
  tokens: Record<string, number>
}

export type CanvasSnapshot = {
  tree: Tree
  at: number | null
  error: string | null
  tokensToday: { total: number | null; since: number | null }
  accounts: { list: Account[]; forecast: ForecastView | null; error: string | null }
  cost: CostView
  logs: Record<string, LogLine[]>
  extras: CanvasExtras
  today: { digest: Digest; entries: TodayEntry[] } | null
  direction?: { plans: PlanInfo[]; error: string | null } | null // never the plan's path
}
