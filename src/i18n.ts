// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), src/i18n.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// Dictionary lookup: every shown text goes through t(key, vars). English only, no ru, no setLang or resolveLang.
// Placeholders: `{name}` replaced by vars.name. Plurals: `{n|one|other}` picks a form by vars.n.

import { STRINGS } from './strings'

export type Vars = Record<string, string | number | null | undefined>

/** Plural form index: English one/other. */
export function pluralIndex(n: number): number {
  const a = Math.abs(Math.trunc(n))
  return a === 1 ? 0 : 1
}

export function format(template: string, vars?: Vars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)(\|[^{}]*)?\}/g, (whole, name: string, forms: string | undefined) => {
    const v = vars[name]
    if (forms) {
      const list = forms.slice(1).split('|')
      const i = Math.min(pluralIndex(Number(v ?? 0)), list.length - 1)
      return list[i].replace('#', String(v ?? ''))
    }
    return v === undefined || v === null ? whole : String(v)
  })
}

/** Core dictionary lookup. Unknown keys return the key itself, so a missing entry is visible, not fatal. */
export function t(key: string, vars?: Vars): string {
  const e = (STRINGS as Record<string, string>)[key]
  return e ? format(e, vars) : key
}

export type StringKey = keyof typeof STRINGS & string
