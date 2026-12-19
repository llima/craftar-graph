import { test } from 'node:test'
import { afterEach, mockHost, mountWorker } from 'orca/testing'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import * as main from './worker'
import { canvasFile, localRoot } from './open-canvas'
import { assertAllowed } from './sources'
import { t } from './i18n'
import { removeTempDirs, tempDir } from '../test-support/tmp'
import { worktree } from '../test-support/fixtures/acme'

main.setAntigravityForTests({ open: null })
const skip = process.platform === 'win32'
const ID = 'identity:wt2:local:00000000-0000-4000-8000-000000000001'
const row = (over: object) => ({ ...worktree(), address: { worktree: ID }, hostId: 'local', ...over })
const calls: string[][] = []
let rows: unknown[] = []
let refuses = false
main.setCliRunnerForTests(async (args) => {
  calls.push(args)
  if (args[0] === 'worktree') return { worktrees: rows }
  if (args[0] === 'plugin') { if (refuses) throw new Error('no_window'); return { opened: true } }
  return {}
})
afterEach(async () => { calls.length = 0; rows = []; refuses = false; await removeTempDirs() })

type Answer = { ok: boolean; message?: string }
const focus = (workspaceId: string | null) => mockHost({ results: { 'workspace.readContext': workspaceId === null ? null : { workspaceId, branch: 'main', displayName: 'acme', terminals: [] } } })
async function press(id: string | null = ID, times = 1): Promise<Answer[]> {
  const w = await mountWorker(main, { host: focus(id) })
  const out = await Promise.all(Array.from({ length: times }, () => w.request('graph.canvas.open', {})))
  await w.deactivate()
  return out as Answer[]
}
const opened = () => calls.filter((c) => c[0] === 'plugin')

test('with no Canvas file, one click creates one empty file at the root and opens it', async () => {
  const root = tempDir()
  rows = [row({ path: root })]
  assert.deepEqual(await press(), [{ ok: true }])
  assert.deepEqual(readdirSync(root), ['untitled.cgcanvas'])
  assert.equal(readFileSync(join(root, 'untitled.cgcanvas'), 'utf8'), '')
  assert.deepEqual(opened(), [['plugin', 'open', 'local.craftar-graph', '--editor', join(root, 'untitled.cgcanvas')]])
})

test('a double click creates and opens one Canvas', async () => {
  const root = tempDir()
  rows = [row({ path: root })]
  assert.deepEqual(await press(ID, 2), [{ ok: true }, { ok: true }])
  assert.equal(opened().length, 1)
  assert.deepEqual(readdirSync(root), ['untitled.cgcanvas'])
})

test('an existing Canvas is opened as it is: untitled first, else the first by name, never one deeper', () => {
  const root = tempDir()
  mkdirSync(join(root, 'docs'))
  writeFileSync(join(root, 'docs', 'a.cgcanvas'), 'deep')
  for (const n of ['team.cgcanvas', 'acme.cgcanvas']) writeFileSync(join(root, n), n)
  assert.equal(canvasFile(root), join(root, 'acme.cgcanvas'))
  writeFileSync(join(root, 'untitled.cgcanvas'), 'mine')
  assert.equal(canvasFile(root), join(root, 'untitled.cgcanvas'))
  assert.equal(readFileSync(join(root, 'untitled.cgcanvas'), 'utf8'), 'mine')
  assert.equal(readdirSync(root).length, 4)
})

test('a link or a folder under that name is not followed, opened nor replaced', { skip }, async () => {
  for (const put of [
    (p: string, away: string) => symlinkSync(join(away, 'target'), p),
    (p: string, away: string) => { writeFileSync(join(away, 'real.cgcanvas'), 'real'); symlinkSync(join(away, 'real.cgcanvas'), p) },
    (p: string) => mkdirSync(p),
  ]) {
    const root = tempDir(), away = tempDir(), path = join(root, 'untitled.cgcanvas')
    put(path, away)
    const before = lstatSync(path).ino
    rows = [row({ path: root })]
    assert.deepEqual(await press(), [{ ok: false, message: t('cg.canvasOpen.noWorkspace') }])
    assert.equal(lstatSync(path).ino, before)
    assert.ok(!existsSync(join(away, 'target')), 'nothing is written through the link')
    assert.deepEqual(opened(), [])
  }
})

test('no workspace, another computer, an unknown one or one that cannot be written: nothing is written', { skip }, async () => {
  const root = tempDir()
  const cases: [string | null, object][] = [
    [null, { path: root }],
    ['identity:wt2:local:other', { path: root }],
    [ID, { path: root, hostId: 'ssh:acme' }],
    [ID, { path: root, hostId: 'runtime:acme' }],
    [ID, { path: root, hostId: undefined }],
    [ID, { path: null }],
    [ID, { path: 'acme' }],
    [ID, { path: join(root, 'gone') }],
  ]
  if (process.getuid?.() !== 0) cases.push([ID, { path: (() => { const d = tempDir(); chmodSync(d, 0o555); return d })() }])
  for (const [id, over] of cases) {
    rows = [row(over)]
    assert.deepEqual(await press(id), [{ ok: false, message: t('cg.canvasOpen.noWorkspace') }], JSON.stringify(over))
  }
  assert.deepEqual(readdirSync(root), [])
  assert.deepEqual(opened(), [])
  assert.equal(localRoot([row({ path: '//wsl.localhost/acme/portal' })] as never, ID), null)
})

test('when Orca does not open the file, the panel says where it is, with no path', async () => {
  const root = tempDir()
  rows = [row({ path: root })]
  refuses = true
  const [r] = await press()
  assert.equal(r.ok, false)
  assert.equal(r.message, t('cg.canvasOpen.notShown'))
  assert.ok(!r.message!.includes(root))
})

test('the allow list takes the editor of the plugin\'s own key and an absolute .cgcanvas path, nothing else', { skip }, () => {
  const form = (...rest: string[]) => ['plugin', 'open', ...rest]
  assert.doesNotThrow(() => assertAllowed(form('local.craftar-graph', '--editor', '/home/acme/portal/untitled.cgcanvas')))
  for (const args of [
    form('llima.other', '--editor', '/home/acme/untitled.cgcanvas'),
    form('local.craftar-graph', '--editor', 'untitled.cgcanvas'),
    form('local.craftar-graph', '--editor', '/home/acme/plan.md'),
    form('local.craftar-graph', '--editor', '/home/acme/a\n.cgcanvas'),
    form('local.craftar-graph', '--editor'),
    form('local.craftar-graph', '--editor', '/home/acme/a.cgcanvas', '--environment', 'x'),
  ]) assert.throws(() => assertAllowed(args), /not allowed/, args.join(' '))
})
