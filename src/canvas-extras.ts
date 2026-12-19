// Craftar Graph's Canvas extras (spec 64 G17, G19): repo icons, bots, bot avatars and favicons, all in memory only.

import { lstatSync, openSync, readSync, closeSync, fstatSync, constants } from 'node:fs'
import { join } from 'node:path'
import { get } from 'node:https'
import type { CliRunner } from './sources'

export type RepoIcon = { type: string; src: string; source: string; label: string }

export type RepoRow = {
  displayName: string
  badgeColor: string | null
  repoIcon: RepoIcon | null
}

export type BotRow = {
  id: string
  name: string
  agent: string
  paused: boolean
  chats: number
}

/**
 * Reads repo list and returns only displayName, badgeColor and repoIcon.
 */
export async function readRepoIcons(run: CliRunner): Promise<RepoRow[]> {
  const result = await run(['repo', 'list'], 10_000) as { repos?: unknown[] }
  const rows: RepoRow[] = []
  for (const r of result.repos ?? []) {
    if (!r || typeof r !== 'object') continue
    const raw = r as Record<string, unknown>
    const displayName = typeof raw.displayName === 'string' ? raw.displayName : ''
    const badgeColor = typeof raw.badgeColor === 'string' ? raw.badgeColor : null
    let repoIcon: RepoIcon | null = null
    if (raw.repoIcon && typeof raw.repoIcon === 'object') {
      const ri = raw.repoIcon as Record<string, unknown>
      if (typeof ri.type === 'string' && typeof ri.src === 'string' && typeof ri.source === 'string' && typeof ri.label === 'string') {
        repoIcon = { type: ri.type, src: ri.src, source: ri.source, label: ri.label }
      }
    }
    rows.push({ displayName, badgeColor, repoIcon })
  }
  return rows
}

/**
 * Reads bot list and returns only id, name, agent, paused and chats count.
 */
export async function readBots(run: CliRunner): Promise<BotRow[]> {
  const result = await run(['bot', 'list'], 10_000) as { bots?: unknown[] }
  const rows: BotRow[] = []
  for (const b of result.bots ?? []) {
    if (!b || typeof b !== 'object') continue
    const raw = b as Record<string, unknown>
    const id = typeof raw.id === 'string' ? raw.id : ''
    const name = typeof raw.name === 'string' ? raw.name : ''
    const agent = typeof raw.agent === 'string' ? raw.agent : ''
    const paused = raw.paused === true
    let chats = 0
    if (raw.chats && typeof raw.chats === 'object') {
      const c = raw.chats as Record<string, unknown>
      if (typeof c.count === 'number') chats = c.count
    }
    rows.push({ id, name, agent, paused, chats })
  }
  return rows
}

/**
 * Converts a bot name to its folder slug.
 * Lower case, accents dropped, runs of non-alphanumeric become -, trimmed of -.
 * Returns null when empty or when it holds . or /.
 */
export function slugOf(name: string): string | null {
  // Normalize and drop combining marks
  let s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  // Replace runs of non a-z 0-9 with -
  s = s.replace(/[^a-z0-9]+/g, '-')
  // Trim leading and trailing -
  s = s.replace(/^-+|-+$/g, '')
  return slugSafe(s) ? s : null
}

let openFile: (path: string, flags: number) => number = openSync
/** For tests: watch which files the avatar read opens. */
export function setAvatarOpenForTests(fn: ((path: string, flags: number) => number) | null): void {
  openFile = fn ?? openSync
}

/** The guard the slug rule should never reach: a usable slug is not empty and holds no dot or slash. */
export function slugSafe(slug: string): boolean {
  return slug !== '' && !slug.includes('.') && !slug.includes('/')
}

export type AvatarCache = Map<string, { mtimeMs: number; data: string | null; refused?: boolean }>

export function newAvatarCache(): AvatarCache {
  return new Map()
}

/**
 * Reads a bot's avatar from ~/.orca/bots/<slug>/avatar.png.
 * Returns a data:image/png;base64,... URI or null on any failure.
 * Caches by path and mtimeMs, re-reads only when mtime changes.
 * A file over 256 KB is refused on its lstat size and never opened; the read itself is bounded too, in case the
 * file grows after the lstat.
 */
export function readBotAvatar(home: string, name: string, cache: AvatarCache): string | null {
  const slug = slugOf(name)
  if (!slug || !slugSafe(slug)) return null

  const orcaDir = join(home, '.orca')
  const botsDir = join(orcaDir, 'bots')
  const botDir = join(botsDir, slug)
  const file = join(botDir, 'avatar.png')

  try {
    // Check each folder in the chain is a directory, not a link
    const orcaStat = lstatSync(orcaDir)
    if (!orcaStat.isDirectory() || orcaStat.isSymbolicLink()) return null

    const botsStat = lstatSync(botsDir)
    if (!botsStat.isDirectory() || botsStat.isSymbolicLink()) return null

    const botStat = lstatSync(botDir)
    if (!botStat.isDirectory() || botStat.isSymbolicLink()) return null

    // Check the file is a regular file, not a link
    const fileStat = lstatSync(file)
    if (!fileStat.isFile() || fileStat.isSymbolicLink()) return null
    // Criterion 27: a file over 256 KB is never opened (refused on its lstat size, before any open)
    if (fileStat.size > 262144) return null

    // Check cache
    const cached = cache.get(file)
    if (cached && Math.round(cached.mtimeMs) === Math.round(fileStat.mtimeMs)) {
      // Return null for a cached refusal, otherwise return the cached data
      return cached.refused ? null : cached.data
    }

    // Read at most 262145 bytes; return null when more than 262144 were read
    const maxRead = 262145
    const buf = Buffer.allocUnsafe(maxRead)
    let fd: number | null = null
    let bytesRead: number
    try {
      // Never follow a link swapped in after the lstat: O_NOFOLLOW (where the system has it), then the
      // descriptor must still be the regular file the lstat saw.
      fd = openFile(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      const fdStat = fstatSync(fd)
      if (!avatarFdMatches(fdStat, fileStat)) return null
      bytesRead = readSync(fd, buf, 0, maxRead, 0)
    } finally {
      if (fd !== null) closeSync(fd)
    }

    // If more than 262144 bytes were read, cache the refusal and return null
    if (bytesRead > 262144) {
      cache.set(file, { mtimeMs: fileStat.mtimeMs, data: null, refused: true })
      return null
    }

    const data = `data:image/png;base64,${buf.subarray(0, bytesRead).toString('base64')}`
    cache.set(file, { mtimeMs: fileStat.mtimeMs, data })
    return data
  } catch {
    return null
  }
}

/** The opened descriptor is still the regular file the lstat saw: same device and inode, size and modification time. */
export function avatarFdMatches(fd: { isFile(): boolean; size: number; mtimeMs: number; dev?: number; ino?: number }, seen: { size: number; mtimeMs: number; dev?: number; ino?: number }): boolean {
  return fd.isFile() && fd.size === seen.size && fd.mtimeMs === seen.mtimeMs &&
    (fd.dev === undefined || seen.dev === undefined || (fd.dev === seen.dev && fd.ino === seen.ino))
}

export type HttpGet = (url: string, opts: { timeoutMs: number; maxBytes: number }) => Promise<{ status: number; location: string | null; contentType: string | null; body: Buffer }>

/** `failed`: when a download failed first; taken out when it is tried again, so that there is one new try and no more. */
export type FaviconCache = Map<string, string | null> & { pending?: Set<string>; failed?: Map<string, number> }

const FAVICON_RETRY_MS = 5 * 60_000

export function newFaviconCache(): FaviconCache {
  const cache: FaviconCache = new Map()
  cache.pending = new Set()
  cache.failed = new Map()
  return cache
}

/**
 * Fetches a favicon from a URL.
 * Returns a data:<content-type>;base64,... URI or null on any failure.
 * Caches by URL for the cache's life. A failed download is tried once more, five minutes later or after, and then never.
 * A download under way is never started again: a second call while pending returns null at once.
 */
export async function fetchFavicon(url: string, get: HttpGet, cache: FaviconCache, now = Date.now()): Promise<string | null> {
  cache.pending ??= new Set()
  cache.failed ??= new Map()

  // Check cache first (includes failures)
  const failedAt = cache.failed.get(url)
  const again = failedAt !== undefined && now - failedAt >= FAVICON_RETRY_MS && !cache.pending.has(url)
  if (cache.has(url) && !again) {
    return cache.get(url) ?? null
  }
  cache.failed.delete(url)

  // A download under way is never started again
  if (cache.pending.has(url)) {
    return null
  }

  // Only https: URLs
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    cache.set(url, null)
    return null
  }
  // https only, and never a URL carrying a user name or password (Node would send it as a header)
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    cache.set(url, null)
    return null
  }

  // Mark as pending before calling the getter
  cache.pending.add(url)

  try {
    const result = await fetchOnce(url, get, 5000)
    cache.set(url, result)
    if (result === null && !again) cache.failed.set(url, now)
    return result
  } catch {
    cache.set(url, null)
    if (!again) cache.failed.set(url, now)
    return null
  } finally {
    cache.pending.delete(url)
  }
}

async function fetchOnce(url: string, getter: HttpGet, budget: number): Promise<string | null> {
  const t0 = Date.now()
  const resp = await getter(url, { timeoutMs: budget, maxBytes: 65536 })

  // Handle redirects (301, 302, 303, 307, 308)
  if ([301, 302, 303, 307, 308].includes(resp.status)) {
    if (!resp.location) return null
    // Resolve location relative to the original URL
    let redirectUrl: URL
    try {
      redirectUrl = new URL(resp.location, url)
    } catch {
      return null
    }
    // Only follow if https:
    if (redirectUrl.protocol !== 'https:' || redirectUrl.username || redirectUrl.password) return null
    // Calculate remaining budget (at least 1)
    const elapsed = Date.now() - t0
    const remaining = Math.max(1, budget - elapsed)
    // Follow once
    const resp2 = await getter(redirectUrl.href, { timeoutMs: remaining, maxBytes: 65536 })
    // Any further redirect gives null
    if ([301, 302, 303, 307, 308].includes(resp2.status)) return null
    return processResponse(resp2)
  }

  return processResponse(resp)
}

function processResponse(resp: { status: number; contentType: string | null; body: Buffer }): string | null {
  // Must be 200
  if (resp.status !== 200) return null
  // Body over 65536 gives null
  if (resp.body.length > 65536) return null
  // Content type must start with image/
  if (!resp.contentType || !resp.contentType.startsWith('image/')) return null
  // Extract content type without parameters
  const ct = resp.contentType.split(';')[0].trim()
  return `data:${ct};base64,${resp.body.toString('base64')}`
}

/**
 * Creates an HTTP getter using the given `get` function.
 * The only option sent is the timeout, nothing else.
 */
export function makeHttpsGet(getFn: typeof get): HttpGet {
  return (url, opts) => {
    return new Promise((resolve, reject) => {
      let destroyed = false
      let settled = false
      let totalBytes = 0
      const chunks: Buffer[] = []
      let deadlineTimer: ReturnType<typeof setTimeout> | null = null

      const doReject = (err: Error): void => {
        if (settled) return
        settled = true
        if (deadlineTimer !== null) {
          clearTimeout(deadlineTimer)
          deadlineTimer = null
        }
        if (!destroyed) {
          destroyed = true
          req.destroy()
        }
        reject(err)
      }

      const doResolve = (result: { status: number; location: string | null; contentType: string | null; body: Buffer }): void => {
        if (settled) return
        settled = true
        if (deadlineTimer !== null) {
          clearTimeout(deadlineTimer)
          deadlineTimer = null
        }
        resolve(result)
      }

      // Overall deadline timer
      deadlineTimer = setTimeout(() => {
        doReject(new Error('deadline exceeded'))
      }, opts.timeoutMs)

      const req = getFn(url, { timeout: opts.timeoutMs }, (res) => {
        const status = res.statusCode ?? 0
        const location = res.headers.location ?? null
        const contentType = res.headers['content-type'] ?? null

        res.on('data', (chunk: Buffer) => {
          if (settled) return
          totalBytes += chunk.length
          if (totalBytes > opts.maxBytes) {
            doReject(new Error('exceeded max bytes'))
            return
          }
          chunks.push(chunk)
        })

        res.on('end', () => {
          doResolve({ status, location, contentType, body: Buffer.concat(chunks) })
        })

        res.on('error', (err) => {
          doReject(err)
        })

        res.on('aborted', () => {
          doReject(new Error('response aborted'))
        })

        res.on('close', () => {
          // close after end is fine, but close before settle means incomplete
          if (!settled) {
            doReject(new Error('response closed before end'))
          }
        })
      })

      req.on('timeout', () => {
        doReject(new Error('timeout'))
      })

      req.on('error', (err) => {
        doReject(err)
      })
    })
  }
}

/**
 * The real HTTP getter using node:https.
 * Sends no headers option and no agent.
 * Destroys the request on timeout and when more than maxBytes arrive.
 * Rejects immediately when maxBytes is exceeded (does not wait for end).
 * Rejects on response aborted or close before end, so its promise always settles.
 * Never follows redirects itself (returns the status and location).
 * Has an overall deadline timer that calls doReject when the timeoutMs elapses.
 */
export const httpsGet: HttpGet = makeHttpsGet(get)
