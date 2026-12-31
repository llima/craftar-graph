// A coordinator's autonomy.md: what is read of it, and that anything wrong with it is no record.

import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nodeAutonomyFs, parseAutonomy, readAutonomy, type AutonomyFs } from './autonomy'
import { removeTempDirs, tempDir } from '../test-support/tmp'

afterEach(removeTempDirs)

const RUN = '2026-12-24-acme-cart'
const NOW = new Date(2026, 11, 26, 12).getTime()
const GIVEN: Record<string, string> = {
  schema: '1', kind: 'autonomy', granted: '2026-12-24T13:38:00Z',
  scope: '["technical choices", "fixes after a review"]', asks: '["release", "anything destructive"]', until: 'the cart ships',
}
/** A record with some keys changed; one given as null is left out. */
const file = (over: Record<string, string | null> = {}, body = '\n# What the owner said\n\nGo on.\n'): string =>
  `---\n${Object.entries({ ...GIVEN, ...over }).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${body}`
const RECORD = { ended: false, may: 'technical choices; fixes after a review', asks: 'release; anything destructive', until: 'the cart ships', since: Date.UTC(2026, 11, 24, 13, 38) }

test('a record is read, its body never', () => {
  assert.deepEqual(parseAutonomy(file(), NOW), RECORD)
  assert.deepEqual(parseAutonomy(file({}, 'scope: ["the body"]\n---\n'), NOW), RECORD)
  assert.deepEqual(parseAutonomy('\uFEFF' + file().replace(/\n/g, '\r\n'), NOW), RECORD, 'a byte order mark and Windows line ends')
  assert.deepEqual(parseAutonomy(file({ later: 'an unknown key', until: '"the cart ships"', schema: '"1"' }), NOW), RECORD)
  assert.deepEqual(parseAutonomy(file().replace('kind:', '# a comment\n\nkind:'), NOW), RECORD)
})

test('without asks there is nothing it asks, and an empty list says the same', () => {
  for (const asks of [null, '[]']) assert.deepEqual(parseAutonomy(file({ asks }), NOW), { ...RECORD, asks: null })
})

test('ends is its last day, local time', () => {
  const at = (h: number, day: number) => parseAutonomy(file({ ends: '2026-12-26' }), new Date(2026, 11, day, h, h ? 59 : 0).getTime())?.ended
  assert.equal(at(23, 26), false)
  assert.equal(at(0, 27), true)
})

test('what breaks the contract is no record', () => {
  const bad: [string, string][] = [
    ...['schema', 'kind', 'granted', 'scope', 'until'].map((k): [string, string] => [`no ${k}`, file({ [k]: null })]),
    ...Object.entries({
      schema: ['2', '01', '', '[1]'], kind: ['initiative', ''],
      granted: ['yesterday', '2026-12-24', '2026-13-24T13:38:00Z', '2026-02-30T13:38:00Z', '2026-12-24T25:00:00Z', '2026-12-24T13:38:00-03:00', ''],
      scope: ['[]', '[""]', '["merge in dev", " "]', 'merge in dev', '"merge in dev"', '[1]', '["merge"', '', String.raw`["\u200e"]`],
      asks: ['', 'release', '["release", ""]', String.raw`["\u0007"]`], until: ['', '" "', '["the cart ships"]', String.raw`"\u202e"`],
      ends: ['', 'soon', '2026-02-30', '["2026-12-31"]', '2026-12-31T00:00:00Z'],
    }).flatMap(([k, values]) => values.map((v): [string, string] => [`${k}: ${v}`, file({ [k]: v })])),
    ['a key twice', file().replace('kind:', 'schema: 1\nkind:')],
    ['no first marker', file().slice(4)],
    ['no last marker', file().replace('\n---\n', '\n')],
    ['a line that is no key', file().replace('kind:', 'hello\nkind:')],
    ['an indented key', file().replace('kind:', '  kind:')],
    ['no space after the colon', file().replace('kind: ', 'kind:')],
    ['65 lines of keys', file().replace('kind:', '#\n'.repeat(59) + 'kind:')],
    ['nothing', ''],
  ]
  for (const [name, text] of bad) assert.equal(parseAutonomy(text, NOW), null, name)
  assert.ok(parseAutonomy(file().replace('kind:', '#\n'.repeat(58) + 'kind:'), NOW), '64 lines are read')
})

test('its texts are one line each, without control or direction characters, and stay text', () => {
  const r = parseAutonomy(file({ scope: String.raw`["merge\nin\u0000 dev\u202e", "<b>x</b>"]`, until: String.raw`"a\tday\u2066"` }), NOW)
  assert.deepEqual([r?.may, r?.until], ['merge in dev; <b>x</b>', 'a day'])
})

test('until and scope mask a secret across the old cut and replace an overlong word', () => {
  const prefix = 'visible' + ' '.repeat(1_990)
  const scopePrefix = 'visible' + '\u200b'.repeat(1_990) + ' '
  const secret = 'ana.maria@acme.example'
  const expected = `visible \u2022\u2022\u2022`
  const r = parseAutonomy(file({ until: prefix + secret, scope: JSON.stringify([scopePrefix + secret, 'visible ' + 'q'.repeat(2_001)]) }), NOW)!
  assert.equal(r.until, expected)
  assert.equal(r.may, `\u2022\u2022\u2022; visible \u2026`)
})

test('a secret is masked in its own item and hides no other', () => {
  const r = parseAutonomy(file({ scope: '["cookie: acme", "merge in dev"]', asks: '["mail ana@acme.example"]' }), NOW)
  assert.equal(r?.may, 'cookie: \u2022\u2022\u2022; merge in dev')
  assert.doesNotMatch(String(r?.asks), /acme/)
})

test('a long text is cut at 240, also one made of many items, and never through a pair', () => {
  const r = parseAutonomy(file({ until: 'word '.repeat(60), scope: JSON.stringify(Array(100).fill('open the door')) }), NOW)!
  for (const text of [r.until, r.may]) {
    assert.ok(text.length <= 240 && text.length > 230, String(text.length))
    assert.ok(text.endsWith('\u2026'))
  }
  const pair = parseAutonomy(file({ until: 'x'.repeat(238) + '\u{1F600}'.repeat(3) }), NOW)!.until
  assert.equal(pair, 'x'.repeat(238) + '\u2026')
})

test('a file at its limit is read in little time', () => {
  const start = performance.now()
  parseAutonomy(file({ scope: JSON.stringify(['a '.repeat(120_000)]) }), NOW)
  parseAutonomy(file({ scope: JSON.stringify(Array(40_000).fill('a')) }), NOW)
  const gap = 'a' + ' '.repeat(200_000) + 'b'
  for (const over of [{ note: gap }, { until: gap }, { scope: gap }, { until: ' '.repeat(200_000) + 'b' }] as Record<string, string>[]) parseAutonomy(file(over), NOW)
  assert.ok(performance.now() - start < 1_000)
})

test('both large scoped files are read in under a second each', () => {
  const scopes = [
    Array(92).fill('\u200b' + 'x'.repeat(1_960) + ' ghp_abcdefghij0123456789'),
    Array(30).fill('\u200b' + Array(4).fill('x'.repeat(1_950)).join(' ') + ' ghp_abcdefghij0123456789'),
  ]
  for (const scope of scopes) {
    const start = performance.now()
    parseAutonomy(file({ scope: JSON.stringify(scope) }), NOW)
    assert.ok(performance.now() - start < 1_000)
  }
})

test('scope reads one raw character budget across items and appends one cut mark', () => {
  const dots = '\u2022\u2022\u2022'
  const scopeA = Array(92).fill('\u200b' + 'x'.repeat(1_960) + ' ghp_abcdefghij0123456789')
  const scopeB = Array(30).fill('\u200b' + Array(4).fill('x'.repeat(1_950)).join(' ') + ' ghp_abcdefghij0123456789')
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(scopeA) }), NOW)?.may, [dots, dots, dots, dots].join('; ') + '\u2026')
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(scopeB) }), NOW)?.may, dots + '\u2026')
  const over = parseAutonomy(file({ scope: JSON.stringify(Array(8_001).fill('a')) }), NOW)?.may ?? ''
  assert.ok(over.endsWith('\u2026'))
  assert.equal(over.endsWith('\u2026\u2026'), false)
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(['a', 'b']) }), NOW)?.may, 'a; b')
  const firstAlone = parseAutonomy(file({ scope: JSON.stringify(['a'.repeat(8_001), 'b']) }), NOW)?.may ?? ''
  assert.ok(firstAlone.endsWith('\u2026'))
  assert.ok(!firstAlone.includes('b'))
})

test('scope budget includes exact boundary and hidden raw text', () => {
  const dots = '\u2022\u2022\u2022'
  const item = 'token=' + 'a'.repeat(994)
  const shown = Array(8).fill('token=' + dots).join('; ')
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(Array(8).fill(item)) }), NOW)?.may, shown)
  assert.equal(parseAutonomy(file({ scope: JSON.stringify([...Array(8).fill(item), 'z']) }), NOW)?.may, shown + '\u2026')
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(['ana@acme.example' + ' '.repeat(8_001)]) }), NOW)?.may, dots + '\u2026')
  assert.equal(parseAutonomy(file({ scope: JSON.stringify(['q'.repeat(8_001), 'z']) }), NOW)?.may, '\u2026')
})

test('a character nobody can see hides a whole text when a secret could be split', () => {
  for (const c of ['\u061c', '\u200b', '\u2060', '\u00ad', '\ufeff', '\u3164', '\u{e0041}']) {
    const name = c.codePointAt(0)!.toString(16)
    assert.equal(parseAutonomy(file({ scope: JSON.stringify([c]) }), NOW), null, `scope of ${name}`)
    assert.equal(parseAutonomy(file({ until: c }), NOW), null, `until of ${name}`)
    const r = parseAutonomy(file({ until: `mail ana@ac${c}me.example`, scope: JSON.stringify([`gh${c}p_abcdefghij0123456789`, `me${c}rge`]) }), NOW)
    assert.deepEqual([r?.until, r?.may], ['\u2022\u2022\u2022', '\u2022\u2022\u2022; merge'], name)
  }
  const until = parseAutonomy(file({ until: 'password:\u200b SECRET22 ok' }), NOW)
  assert.deepEqual([until?.until, until?.may], ['\u2022\u2022\u2022', 'technical choices; fixes after a review'])
  assert.equal(parseAutonomy(file({ until: 'see password=\u0001\"SECRET my SECRET\" ok' }), NOW)?.until, '\u2022\u2022\u2022')
})

test('an emoji variation selector stays with the emoji in an autonomy until', () => {
  const until = parseAutonomy(file({ until: '\u26a0\ufe0f password: acmevalue1' }), NOW)
  assert.equal(until?.until, '\u26a0\ufe0f password: \u2022\u2022\u2022')
  assert.equal(parseAutonomy(file({ until: 'mail ana@acme\u2139\ufe0f.example now' }), NOW)?.until, '\u2022\u2022\u2022')
})

/** A workspace with the record in its place; gives the workspace and the initiative's folder. */
function acme(text: string | Uint8Array = file()): { ws: string; dir: string } {
  const ws = tempDir(), dir = join(ws, 'docs', 'initiatives', RUN)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'autonomy.md'), text)
  return { ws, dir }
}

test('the file is read where the run is named, and nothing else is opened', () => {
  const { ws, dir } = acme()
  for (const other of ['initiative.md', 'decisions.md']) writeFileSync(join(dir, other), file({ until: 'other words' }))
  const opened: string[] = []
  const spy: AutonomyFs = { ...nodeAutonomyFs, read: (p, max, seen) => { opened.push(p); return nodeAutonomyFs.read(p, max, seen) } }
  assert.deepEqual(readAutonomy(ws, RUN, NOW, spy), RECORD)
  assert.deepEqual(opened, [join(dir, 'autonomy.md')])
})

test('a run that is no initiative by name, or a workspace that is no full path, touches no disk', () => {
  // Counted, not thrown: the reader takes any error for no record
  let touched = 0
  const never: AutonomyFs = { lstat: () => { touched++; return null }, read: () => { touched++; return null } }
  for (const run of ['..', '../x', 'acme', '2026-12-24', '2026-12-24-', '2026-12-24-Acme', '2026-12-24-a/b', '2026-12-24-a\n', '.', '']) assert.equal(readAutonomy('/acme', run, NOW, never), null, run)
  for (const ws of ['', 'acme', './acme']) assert.equal(readAutonomy(ws, RUN, NOW, never), null, ws)
  assert.equal(touched, 0)
})

test('a link is never followed, in place of the file or of any folder above it', () => {
  for (const at of ['docs', 'docs/initiatives', `docs/initiatives/${RUN}`, `docs/initiatives/${RUN}/autonomy.md`]) {
    const { ws } = acme()
    renameSync(join(ws, at), join(ws, 'away'))
    symlinkSync(join(ws, 'away'), join(ws, at))
    assert.equal(readAutonomy(ws, RUN, NOW), null, at)
  }
})

test('a file changed for a link, a pipe or another file once looked at is not read', () => {
  const swap = (put: (path: string) => void) => {
    const { ws } = acme()
    return readAutonomy(ws, RUN, NOW, { ...nodeAutonomyFs, read: (p, max, seen) => { renameSync(p, p + '.old'); put(p); return nodeAutonomyFs.read(p, max, seen) } })
  }
  assert.equal(swap((p) => symlinkSync(p + '.old', p)), null, 'a link')
  assert.equal(swap((p) => writeFileSync(p, file({ until: 'another' }))), null, 'another file')
  if (process.platform !== 'win32') assert.equal(swap((p) => { execFileSync('mkfifo', [p]) }), null, 'a pipe')
})

test('a missing, a too large or a badly written file, a folder or an error is no record', () => {
  assert.equal(readAutonomy(tempDir(), RUN, NOW), null)
  const big = (n: number) => file({}, '').padEnd(n, 'x')
  assert.ok(readAutonomy(acme(big(262_144)).ws, RUN, NOW), 'at the limit')
  let opened = 0
  const never: AutonomyFs = { ...nodeAutonomyFs, read: () => { opened++; return null } }
  assert.equal(readAutonomy(acme(big(262_145)).ws, RUN, NOW, never), null, 'over it')
  assert.equal(opened, 0, 'and never opened')
  assert.equal(readAutonomy(acme(new Uint8Array([...new TextEncoder().encode(file()), 0xff])).ws, RUN, NOW), null, 'not UTF-8')
  const { ws, dir } = acme()
  renameSync(join(dir, 'autonomy.md'), join(dir, 'other.md'))
  mkdirSync(join(dir, 'autonomy.md'))
  assert.equal(readAutonomy(ws, RUN, NOW), null, 'a folder')
  assert.equal(readAutonomy(ws, RUN, NOW, { lstat: () => { throw new Error('acme') }, read: () => null }), null)
})
