// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/console.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Secret masking and path shortening for display text. Ported from Swarm Graph, cut to what Craftar Graph needs.

const DOTS = '•••'

/** Names after which a value is a secret: `API_KEY=…`, `--token …`, `"password": "…"`. */
const SECRET_NAME = String.raw`[\w.-]*(?:api[_-]?key|access[_-]?key|private[_-]?key|secret|token(?!s)|passwd|password|passphrase|pwd|credential|auth[_-]?key|bearer|cookie|session[_-]?id|pairing[_-]?code|пароль|токен(?!ов|ы)|ключ(?!ев|и))[\w.-]*`

const MASKS: [RegExp, string][] = [
  // PEM blocks, whole or cut.
  [/-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g, DOTS],
  // user:password@ in an address; the sign-in part of a URL goes away whole.
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@'"]+@/gi, `$1${DOTS}@`],
  // HTTP sign-in headers.
  [/\b(authorization|x-api-key|api-key|cookie|set-cookie)(["']?\s*[:=]\s*["']?)[^"'\n]+/gi, `$1$2${DOTS}`],
  [/\b(bearer|basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${DOTS}`],
  // curl -u user:password, --user …
  [/(\s(?:-u|--user|--proxy-user)[\s=]+)(["']?)[^\s"']+:[^\s"']*\2/g, `$1${DOTS}`],
  // sshpass -p …, mysql -p…
  [/(\bsshpass\s+-p\s*)(["']?)[^\s"']+\2/g, `$1${DOTS}`],
  // NAME=value, "name": "value", --name value, --name=value.
  [new RegExp(String.raw`((?:^|[\s;&|("'{,\[?])(?:--?)?${SECRET_NAME}["']?\s*[=:]\s*)("[^"]*"?|'[^']*'?|[^\s;&|"',}]+)`, 'gi'), `$1${DOTS}`],
  [new RegExp(String.raw`(\s--?${SECRET_NAME}\s+)("[^"]*"?|'[^']*'?|[^\s;&|"'-][^\s;&|"']*)`, 'gi'), `$1${DOTS}`],
  [/(\s--?(?:key|pass|auth)[\s=]+)("[^"]*"?|'[^']*'?|[^\s;&|]+)/gi, `$1${DOTS}`],
  // Known key shapes, whole or cut at the end of the line.
  [/\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|glpat|xox[abprs]|npm|hf|figd|dckr_pat|sntrys|shpat|lin_api|whsec)[-_](?=[\w-]*\d)[\w.-]{12,}/g, DOTS],
  [/\b(?:sk|ghp|gho|ghu|ghs|ghr|glpat|xox[abprs]|hf|shpat|whsec)[-_][\w.-]*…?$/g, DOTS],
  [/\b(?:AIza|AKIA|ASIA|ya29)[\w.-]{6,}/g, DOTS],
  [/\bgithub_pat_\w+/g, DOTS],
  [/\borca:\/\/\S+/g, DOTS],
  // JWT.
  [/\beyJ[\w-]{6,}(?:\.[\w-]*){0,2}/g, DOTS],
  // E-mail addresses.
  [/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, DOTS]
]

/** A long run that looks random: hex from 32 characters, or a mix of cases and digits from 24. Paths and words stay. */
function maskRuns(s: string): string {
  return s.replace(/[A-Za-z0-9+_=-]{24,}/g, (run) => {
    if (/^[0-9a-f]{32,}$/i.test(run.replace(/-/g, ''))) return DOTS
    if (/_|-/.test(run) && run.split(/[-_]/).every((w) => /^(?:[a-z]+|[A-Z][a-z]*|[A-Z]+|\d{1,8})?$/.test(w))) return run
    const classes = [/[a-z]/, /[A-Z]/, /\d/].filter((r) => r.test(run)).length
    return classes === 3 || /=$/.test(run) ? DOTS : run
  })
}

/** Everything that looks like a key, a token, a password or an e-mail address becomes dots. */
export function maskSecrets(text: string): string {
  let s = text
  for (const [re, to] of MASKS) s = s.replace(re, to)
  return maskRuns(s)
}

/** Orca gives a branch as its full ref; every place that shows one shows its short name. */
export function shortBranch(b: string | null | undefined): string | null {
  const s = (b ?? '').replace(/^refs\/heads\//, '').trim()
  return s || null
}

// What an agent's program puts around text a person pasted or it added itself, whole or cut by Orca inside an attribute.
const WRAPPER = /<\/?(?:pasted_content|system-reminder|task-notification)(?:\s+[\w-]+="[^"<>]*")*(?:\s*>|\s+[\w-]+=(?:"[^"<>]*)?$)/g
// A background task's note: ids, a path and a state around its summary and its result. Cut before them, it says nothing.
const NOTE = /<task-notification>\s*<task-id>([\s\S]*?)(?:<\/task-notification>|$)/g

/** A prompt without those tags, the text inside them kept. Any other tag is the person's own text and stays. */
export function dropWrappers(text: string | null | undefined): string {
  return String(text ?? '')
    .replace(NOTE, (_, body: string) => {
      const part = (tag: string): string => body.match(new RegExp(`<${tag}>([\\s\\S]*?)(?:</${tag}>|$)`))?.[1] ?? ''
      return ` ${part('summary')}\n${part('result')} `
    })
    .replace(WRAPPER, ' ')
}

const CUT_HOME = /^…\/[^/\s]+\/(?=\.)/
const HOME = /(?:\/home\/|\/Users\/|[A-Za-z]:[\\/]Users[\\/])[^\\/\s"'`:;]+/g
// On Windows either separator ends a folder, also on a WSL or network share; elsewhere a backslash is part of a name.
const CUT_HOME_WINDOWS = /^…[\\/][^\\/\s]+[\\/](?=\.)/
const HOME_WINDOWS = /(?:[A-Za-z]:[\\/]Users|[\\/](?:home|Users))[\\/][^\\/\s"'`:;]+/g

/** Home folders go to `~`, so no user name is on the card. */
export function shortPath(s: string, platform: NodeJS.Platform = process.platform): string {
  const [cut, home] = platform === 'win32' ? [CUT_HOME_WINDOWS, HOME_WINDOWS] : [CUT_HOME, HOME]
  return s.replace(cut, '~/').replace(home, '~').replace(/\$HOME\b|\$\{HOME\}/g, '~')
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** The masks' time grows with the square of a word's length. */
const WORD_MAX = 2_000
/** What is read of one line, far above what any place shows of it. */
const LINE_MAX = 8_000
/** Terminal sequences and characters that can split or stand in for secret text. */
const NOBODY_SEES = /(?:\u001b[\]PX^_]|[\u0090\u0098\u009d-\u009f])[^\u0007\u001b\u009c]*(?:\u0007|\u001b\\|\u009c)|(?:\u001b\[|\u009b)[0-?]*[ -/]*[@-~]|\u001b[ -/]+[0-~]|[\u0000-\u0008\u000e-\u001f\u007f-\u009f\p{Cf}\p{Default_Ignorable_Code_Point}]/gu
const withoutInvisible = (s: string): string => s.replace(NOBODY_SEES, (x) => x === '\u0085' ? ' ' : '')
const spacedInvisible = (s: string): string => s.replace(NOBODY_SEES, ' ')
// The form 1.2.0 masked for autonomy text.
const autonomy120Invisible = (s: string): string => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/\s+/g, ' ').trim()

/** A text from outside on one line, its secrets masked. A caller cuts it after this, never before: half a secret is no longer known for one. */
export function maskedLine(text: string): string {
  // Keep leading space so flags such as --api-key stay recognizable; squash trims at the end.
  let s = text.replace(/(?:[^\S\ufeff])+/g, ' ')
  let longWord = false
  // Text ends at the first longer word, since what follows may be the value of a name that went with it.
  for (const match of s.matchAll(/[\S\ufeff]+/g)) {
    if (match[0].length > WORD_MAX) {
      s = s.slice(0, match.index).trimEnd()
      longWord = true
      break
    }
  }
  if (!longWord && s.length > LINE_MAX) {
    const end = s.lastIndexOf(' ', LINE_MAX)
    s = end < 0 ? '' : s.slice(0, end)
  }
  if (s.search(NOBODY_SEES) < 0) {
    const clean = squash(maskSecrets(s))
    return longWord ? `${clean}${clean ? ' ' : ''}\u2026` : clean
  }
  // Such a character can split a secret or stand in its place, so one hit hides the whole line.
  const bare = withoutInvisible(s)
  const forms = [s, bare, spacedInvisible(s), autonomy120Invisible(s)]
  for (const [index, form] of forms.entries()) {
    const variants = index === 0 ? [form] : [form, squash(form)]
    for (const variant of variants) {
      if (maskSecrets(variant) !== variant) return DOTS
    }
  }
  const clean = squash(bare)
  return longWord ? `${clean}${clean ? ' ' : ''}\u2026` : clean
}

/** A command without its wrapping: directory changes, variable set up, time limits; the home folder becomes `~`. */
export function shortCommand(raw: string): string {
  let s = squash(raw)
  for (let i = 0; i < 8; i++) {
    const next = s
      .replace(/^(?:export\s+)?[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\$\([^)]*\)|[^\s;&"']*)(?:\s*(?:;|&&)\s*|\s+)/, '')
      // Orca joins the lines of a command with spaces, so the separator may be gone.
      .replace(/^(?:cd|pushd)\s+(?:"[^"]*"|'[^']*'|[^\s;&]+)(?:\s*(?:;|&&)\s*|\s+(?![|>]))/, '')
      .replace(/^exec\s*<\s*\/dev\/null\s*;?\s*/, '')
      .replace(/^set\s+[-+][\w ]+?\s*(?:;|&&)\s*/, '')
      .replace(/^(?:\/usr\/bin\/)?timeout\s+(?:-\S+\s+)*\d+[smh]?\s+/, '')
    if (next === s) break
    s = next
  }
  // Nothing but the wrapping fitted into what Orca gives.
  if (/^(?:(?:export\s+)?[A-Za-z_]\w*=\S*|(?:cd|pushd)\s+\S*)$/.test(s)) return ''
  return shortPath(s)
}
