// The panel's Worktrees tab: every worktree of every repository Orca knows, the ones Orca does not list too, grouped by
// what the person should do. Read with git, read only (src/git.ts), when the tab opens or on Read again; kept in memory
// only. It removes nothing. This file is ours (not ported from Swarm Graph).

import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import type { GitRunner } from './git'
import type { RawWorktree } from './types'
import { maskSecrets, shortPath } from './console'
import { maskedType } from './model'
import { shortAge } from './views'
import { t } from './i18n'

const DAY = 86_400_000
/** Work not saved anywhere, idle this long, is at risk; activity this recent is active. Fixed, no setting. */
const RISK_AFTER = 2 * DAY
const ACTIVE_WITHIN = DAY
const MAX_ROWS = 200
/** How many worktrees get the one cheap read that ranks them before the cap. */
const MAX_STATUS = 500
const AT_ONCE = 4

export type WtEntry = { path: string; isMain?: boolean; branch: string | null; detached: boolean; bare: boolean; prunable: boolean; locked: boolean }
export type WtStatus = { upstream: string | null; gone: boolean; changed: number; untracked: number }
import { WT_GROUPS, type WtGroup, type WtRow, type WorktreesView } from './worktrees-types'

/** A row's key: stable across reads, and carrying no path (the panel's page never gets the home folder's name). */
const rowId = (key: string): string => 'wt' + createHash('sha256').update(key).digest('hex').slice(0, 16)
export { WT_GROUPS, type WtGroup, type WtRow, type WorktreesView }

/** What git and Orca say of one worktree. Null is "not known", never "no". */
export type WtFacts = {
  repo: string
  path: string
  branch: string | null
  defaultBranch: string | null
  inOrca: boolean
  isMain: boolean
  missing: boolean
  status: WtStatus | null
  unpushed: number | null
  hasRemote: boolean
  merged: boolean | null
  lastCommit: number | null
  agents: string[]
  unreadable: boolean
}

/** `git worktree list --porcelain -z`: fields end in NUL, and an empty field ends a worktree. */
export function parseWorktreeList(out: string): WtEntry[] {
  const list: WtEntry[] = []
  let cur: WtEntry | null = null
  for (const f of out.split('\0')) {
    if (f === '') { if (cur) list.push(cur); cur = null; continue }
    const sp = f.indexOf(' '), key = sp < 0 ? f : f.slice(0, sp), val = sp < 0 ? '' : f.slice(sp + 1)
    if (key === 'worktree') { if (cur) list.push(cur); cur = { path: val, branch: null, detached: false, bare: false, prunable: false, locked: false }; continue }
    if (!cur) continue
    if (key === 'branch') cur.branch = val.replace(/^refs\/heads\//, '')
    else if (key === 'detached') cur.detached = true
    else if (key === 'bare') cur.bare = true
    else if (key === 'prunable') cur.prunable = true
    else if (key === 'locked') cur.locked = true
  }
  if (cur) list.push(cur)
  return list
}

/** `git status --porcelain=v2 --branch -z`. An upstream with no ahead and behind line is gone from the remote. */
export function parseStatus(out: string): WtStatus {
  const st: WtStatus = { upstream: null, gone: false, changed: 0, untracked: 0 }
  let ab = false
  const fields = out.split('\0')
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]
    if (f.startsWith('# branch.upstream ')) st.upstream = f.slice(18)
    else if (f.startsWith('# branch.ab ')) ab = true
    else if (f.startsWith('1 ') || f.startsWith('u ')) st.changed++
    else if (f.startsWith('2 ')) { st.changed++; i++ } // a rename's old path is the next field
    else if (f.startsWith('? ')) st.untracked++
  }
  st.gone = st.upstream !== null && !ab
  return st
}

/** Which group, and why in plain words. The first group a worktree fits, in this order of checks: a worktree with an
 * agent or today's commit is active before anything else, so one just cut from the default branch is never "ready". */
export function classify(f: WtFacts, now: number): { group: WtGroup; reason: string } {
  if (f.missing) return { group: f.isMain ? 'idle' : 'ready', reason: t('cg.wt.missing') }
  if (f.unreadable || !f.status) return { group: 'idle', reason: t('cg.wt.unreadable') }
  const dirty = f.status.changed + f.status.untracked
  const unpushed = f.unpushed ?? 0
  const bits = [dirty > 0 ? t('cg.wt.notCommitted', { n: dirty }) : '', unpushed > 0 ? t('cg.wt.notPushed', { n: unpushed }) : '']
  const idle = f.lastCommit === null ? Infinity : now - f.lastCommit
  const say = (...xs: string[]) => [...xs, ...bits].filter(Boolean).join(', ')
  if (f.agents.length > 0) return { group: 'active', reason: say(t('cg.wt.agentIn', { name: f.agents.join(', ') })) }
  if (idle < ACTIVE_WITHIN) return { group: 'active', reason: say(t('cg.wt.today')) }
  const mainish = f.isMain || (f.branch !== null && f.branch === f.defaultBranch)
  if (!mainish && dirty === 0) {
    if (f.status.gone) return { group: 'ready', reason: unpushed > 0 ? `${t('cg.wt.gone')}; ${t('cg.wt.goneUnpushed', { n: unpushed })}` : t('cg.wt.gone') }
    // Commits on no remote that could not be counted keep it out
    if (f.merged === true && (f.hasRemote ? f.unpushed === 0 : true) && f.defaultBranch) return { group: 'ready', reason: t('cg.wt.inDefault', { branch: maskSecrets(f.defaultBranch) }) }
  }
  const days = Number.isFinite(idle) ? Math.floor(idle / DAY) : null
  if (dirty > 0 || unpushed > 0) {
    if (idle >= RISK_AFTER) return { group: 'risk', reason: [...bits, days === null ? '' : t('cg.wt.idleFor', { n: days })].filter(Boolean).join(', ') }
    return { group: 'idle', reason: say() }
  }
  return { group: 'idle', reason: [days === null ? t('cg.wt.clean') : t('cg.wt.cleanFor', { n: days }), f.hasRemote ? '' : t('cg.wt.noRemote')].filter(Boolean).join(', ') }
}

/** Runs `work` on each item, at most `n` at a time. */
async function pool<T, R>(items: T[], n: number, work: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i]) }
  }))
  return out
}

export type WtDeps = { git: GitRunner; allowed: Set<string>; orca: RawWorktree[]; now: number; exists: (p: string) => boolean; platform: NodeJS.Platform
  /** The folder's real path: git lists a main checkout by it, Orca may give one through a link. */
  real?: (p: string) => string }

/** Reads every worktree. Git runs only in a folder of `allowed`: Orca's local worktrees, then what git listed for them. */
export async function readWorktreeView(d: WtDeps): Promise<WorktreesView> {
  return (await readWorktreesWithTargets(d)).view
}

/** Where to size a shown row, kept in the worker only (the page gets the row's key, never the path). */
export type SizeTarget = { id: string; path: string; missing: boolean; skip: string[] }

/** The view, and for each shown row the folder to size and the folders to leave out of it. */
export async function readWorktreesWithTargets(d: WtDeps): Promise<{ view: WorktreesView; targets: SizeTarget[] }> {
  const key = (p: string) => { const s = (d.real ?? ((x: string) => x))(p).replace(/[\\/]+$/, ''); return d.platform === 'win32' ? s.replace(/\\/g, '/').toLowerCase() : s }
  const local = d.orca.filter((w) => typeof w.path === 'string' && w.path && (w.hostId ?? 'local') === 'local' && !w.botHome)
  const orcaBy = new Map<string, RawWorktree>()
  for (const w of local) { orcaBy.set(key(w.path!), w); d.allowed.add(w.path!) }
  const git = async (cwd: string, args: string[]) => { try { return await d.git(cwd, args) } catch { return null } }

  type Repo = { name: string; cwd: string; entries: WtEntry[] }
  const repos: Repo[] = []
  const problems: string[] = []
  const covered = new Set<string>()
  for (const w of local) {
    const p = w.path!
    if (covered.has(key(p)) || !d.exists(p)) continue
    const name = maskSecrets(String(w.repo ?? '').trim() || basename(p))
    const r = await git(p, ['worktree', 'list', '--porcelain', '-z'])
    if (!r || r.code !== 0) { problems.push(t('cg.wt.listFailed', { repo: name })); covered.add(key(p)); continue }
    // The first is the main checkout, unless the repository is bare: then none of the rest is
    const entries = parseWorktreeList(r.out).map((e, i) => ({ ...e, isMain: i === 0 && !e.bare })).filter((e) => !e.bare)
    for (const e of entries) { covered.add(key(e.path)); if (!e.prunable) d.allowed.add(e.path) }
    covered.add(key(p))
    repos.push({ name, cwd: p, entries })
  }

  // Each worktree's status first, so that past the cap the ones with work not committed, or a folder gone, come first,
  // then every main checkout, so that a repository is never left out whole
  const all = repos.flatMap((r) => r.entries.map((e) => ({ r, e, isMain: e.isMain === true })))
  const STATUS = ['status', '--porcelain=v2', '--branch', '--untracked-files=normal', '--ignore-submodules=all', '-z']
  const read = await pool([...all.filter((x) => x.isMain), ...all.filter((x) => !x.isMain)].slice(0, MAX_STATUS), AT_ONCE, async (x) => {
    const missing = x.e.prunable || !d.exists(x.e.path)
    return { ...x, missing, st: missing ? null : await git(x.e.path, STATUS) }
  })
  const rank = (x: (typeof read)[number]) => {
    const st = x.st?.code === 0 ? parseStatus(x.st.out) : null
    return x.missing || (st && st.changed + st.untracked > 0) ? 0 : x.isMain ? 1 : 2
  }
  const shown = read.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map(({ x }) => x).slice(0, MAX_ROWS)
  const repoInfo = new Map<Repo, Promise<{ defaultBranch: string | null; hasRemote: boolean }>>()
  const info = (r: Repo) => {
    if (!repoInfo.has(r)) repoInfo.set(r, (async () => {
      const remotes = await git(r.cwd, ['remote'])
      const head = await git(r.cwd, ['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'])
      let defaultBranch = head?.code === 0 ? head.out.trim().replace(/^refs\/remotes\/origin\//, '') || null : null
      if (defaultBranch && !/^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]+$/.test(defaultBranch)) defaultBranch = null
      for (const b of ['main', 'master']) {
        if (defaultBranch) break
        if ((await git(r.cwd, ['rev-parse', '--verify', '--quiet', `refs/heads/${b}`]))?.code === 0) defaultBranch = b
      }
      return { defaultBranch, hasRemote: (remotes?.code === 0 && remotes.out.trim() !== '') }
    })())
    return repoInfo.get(r)!
  }

  const rows = await pool(shown, AT_ONCE, async ({ r, e, isMain, missing, st }): Promise<WtRow> => {
    const { defaultBranch, hasRemote } = await info(r)
    const w = orcaBy.get(key(e.path))
    const f: WtFacts = { repo: r.name, path: e.path, branch: e.branch, defaultBranch, inOrca: !!w, isMain, missing, status: null, unpushed: null, hasRemote, merged: null, lastCommit: null, unreadable: false,
      agents: (w?.agents ?? []).map((a) => a.displayName ? maskSecrets(String(a.displayName)) : maskedType(a.agentType || 'agent')) }
    if (!missing) {
      if (!st || st.code !== 0) f.unreadable = true
      else {
        f.status = parseStatus(st.out)
        if (hasRemote) {
          const n = await git(e.path, ['rev-list', '--count', 'HEAD', '--not', '--remotes'])
          const v = n?.code === 0 ? Number.parseInt(n.out.trim(), 10) : NaN
          f.unpushed = Number.isFinite(v) ? v : null
        }
        if (defaultBranch) {
          const codes: (number | null)[] = []
          for (const ref of [`refs/remotes/origin/${defaultBranch}`, `refs/heads/${defaultBranch}`]) codes.push((await git(e.path, ['merge-base', '--is-ancestor', 'HEAD', ref]))?.code ?? null)
          f.merged = codes.includes(0) ? true : codes.includes(1) ? false : null
        }
        const lg = await git(e.path, ['log', '-1', '--format=%ct'])
        const s = lg?.code === 0 ? Number.parseInt(lg.out.trim(), 10) : NaN
        f.lastCommit = Number.isFinite(s) ? s * 1000 : null
      }
    }
    const agentAt = Math.max(0, ...(w?.agents ?? []).map((a) => a.updatedAt ?? 0))
    const since = Math.max(f.lastCommit ?? 0, agentAt) || null
    const { group, reason } = classify(f, d.now)
    return { id: rowId(key(e.path)), group, repo: r.name, branch: maskSecrets(e.branch ?? t('cg.wt.v.detached')), path: maskSecrets(shortPath(e.path, d.platform)), fullPath: maskSecrets(shortPath(e.path, d.platform)), inOrca: !!w, reason, since, facts: factsOf(f, d.now, d.platform) }
  })

  const order = (g: WtGroup) => WT_GROUPS.indexOf(g)
  rows.sort((a, b) => order(a.group) - order(b.group) || (a.group === 'active' ? (b.since ?? 0) - (a.since ?? 0) : (a.since ?? 0) - (b.since ?? 0)))
  // A main checkout's .git, and every listed worktree inside a folder (agents keep theirs under .worktrees), are left out
  // of its size, so that no byte is counted twice and what a row says is what removing that worktree frees
  const listed = all.map((x) => x.e.path.replace(/[\\/]+$/, ''))
  const targets: SizeTarget[] = shown.map(({ e, isMain, missing }) => {
    const p = e.path.replace(/[\\/]+$/, '')
    const inside = listed.filter((q) => q !== p && (q.startsWith(p + '/') || q.startsWith(p + '\\')))
    return { id: rowId(key(e.path)), path: p, missing, skip: [...(isMain ? [join(p, '.git')] : []), ...inside] }
  })
  return { view: { at: d.now, rows, more: all.length - shown.length, problems }, targets }
}

function factsOf(f: WtFacts, now: number, platform: NodeJS.Platform): { label: string; value: string }[] {
  const st = f.status
  const n = (v: string) => maskSecrets(v)
  const out = [
    { label: t('cg.wt.f.path'), value: n(shortPath(f.path, platform)) },
    { label: t('cg.wt.f.repo'), value: f.repo },
    { label: t('cg.wt.f.inOrca'), value: f.inOrca ? t('cg.wt.v.yes') : t('cg.wt.v.notInOrca') },
    { label: t('cg.wt.f.branch'), value: f.branch ? n(f.branch) : t('cg.wt.v.detached') },
  ]
  if (f.missing) return [...out, { label: t('cg.wt.f.uncommitted'), value: t('cg.wt.v.folderGone') }]
  if (!st) return out
  out.push(
    { label: t('cg.wt.f.upstream'), value: st.upstream ? (st.gone ? t('cg.wt.v.gone', { name: n(st.upstream) }) : n(st.upstream)) : t('cg.wt.v.none') },
    { label: t('cg.wt.f.unpushed'), value: !f.hasRemote ? t('cg.wt.noRemote') : f.unpushed ? t('cg.wt.notPushed', { n: f.unpushed }) : t('cg.wt.v.none') },
    { label: t('cg.wt.f.uncommitted'), value: st.changed + st.untracked ? t('cg.wt.v.changed', { n: st.changed, u: st.untracked }) : t('cg.wt.v.none') },
    { label: f.defaultBranch ? t('cg.wt.f.inDefault', { branch: n(f.defaultBranch) }) : t('cg.wt.f.inMain'), value: f.merged === true ? t('cg.wt.v.merged') : f.merged === false ? t('cg.wt.v.notMerged') : t('cg.wt.v.unknown') },
    { label: t('cg.wt.f.lastCommit'), value: f.lastCommit ? t('cg.wt.v.ago', { age: shortAge(f.lastCommit, now) }) : t('cg.wt.v.none') },
    { label: t('cg.wt.f.agents'), value: f.agents.length ? f.agents.join(', ') : t('cg.wt.v.none') },
  )
  return out
}
