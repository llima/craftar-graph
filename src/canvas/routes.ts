// The lines of the Canvas. Between an agent and a card in the row below it, a curve. To an agent that stands elsewhere a
// curve would pass
// behind other cards and read as if one of them had started the other agent. The line keeps to the gaps and margins the
// layout leaves empty.

type Box = { x: number; y: number; w: number; h: number }
type Area = Box & { kind: string }
/** The edges of a card's level, next to which a strip is free of cards, and in a grid the gap between two columns that its lines use. */
export type Slot = { top: number; bottom: number; gutter?: number }

const holds = (a: Box, b: Box): boolean => b.x >= a.x && b.x + b.w <= a.x + a.w && b.y >= a.y && b.y + b.h <= a.y + a.h
/** From one point down to another, upright at both ends. */
export function curve(x1: number, y1: number, x2: number, y2: number): string {
  const ym = (y1 + y2) / 2
  return `C${x1},${ym + 10} ${x2},${ym - 10} ${x2},${y2}`
}

const BEND = 10
/** A path of straight steps with its corners rounded, by less where a step is short. */
function rounded(path: string): string {
  const p: [number, number][] = []
  for (const [, way, a, b] of path.matchAll(/([MVH])([-\d.]+)(?:,([-\d.]+))?/g)) {
    const [x, y] = p.at(-1) ?? [0, 0]
    const to: [number, number] = way === 'M' ? [Number(a), Number(b)] : way === 'H' ? [Number(a), y] : [x, Number(a)]
    const before = p.at(-2)
    if (p.length > 0 && to[0] === x && to[1] === y) continue
    if (before && ((before[0] === x && x === to[0]) || (before[1] === y && y === to[1]))) p.pop()
    p.push(to)
  }
  let out = `M${p[0]}`, end = p[0]
  for (let i = 1; i < p.length - 1; i++) {
    const at = p[i]
    const towards = ([x, y]: [number, number]): [number, number] => {
      const d = Math.abs(x - at[0]) + Math.abs(y - at[1]), r = Math.min(BEND, ...[p[i - 1], p[i + 1]].map(([u, v]) => (Math.abs(u - at[0]) + Math.abs(v - at[1])) / 2))
      return [at[0] + ((x - at[0]) / d) * r, at[1] + ((y - at[1]) / d) * r]
    }
    const from = towards(p[i - 1])
    if (from[0] !== end[0] || from[1] !== end[1]) out += ` L${from}`
    end = towards(p[i + 1])
    out += ` Q${at} ${end}`
  }
  return `${out} L${p.at(-1)}`
}

const LANE = 12 // the middle of the gap between two worktrees, and of a project's margin

/** The way round as an SVG path with round corners, or undefined when the target stands in no worktree and not in the Bots region. */
export function routeAround(from: Box, to: Box, regions: readonly Area[], leaves: Slot, enters: Slot): string | undefined {
  const path = steps(from, to, regions, leaves, enters)
  return path && rounded(path)
}

function steps(from: Box, to: Box, regions: readonly Area[], leaves: Slot, enters: Slot): string | undefined {
  const holder = (b: Box, kind: string): Area | undefined => regions.find((r) => r.kind === kind && holds(r, b))
  const target = holder(to, 'wt'), project = holder(to, 'project'), bots = holder(to, 'bots')
  const source = holder(from, 'wt'), home = holder(from, 'project') ?? holder(from, 'bots')
  const bottom = from.y + from.h
  const aside = leaves.gutter === undefined ? '' : `V${bottom + 8} H${leaves.gutter} `
  const start = `M${from.x + from.w / 2},${bottom} ${aside}V${leaves.bottom + LANE}`
  const end = `V${to.y - 8} H${to.x + to.w / 2} V${to.y}`
  if (bots && home) {
    // Into the Bots region: up its left edge, from a project along the strip above every project; in a grid down its gutter
    const up = source ? `H${source.x - LANE} V${source.y - LANE} H${home.x + LANE} V${home.y - 20} ` : ''
    return `${start} ${up}H${bots.x + 8} ${enters.gutter === undefined ? '' : `V${enters.top - 8} H${enters.gutter} `}${end}`
  }
  if (!target || !project) return undefined
  if (source === target) return `${start} H${target.x + 10} ${end}`

  const lane = target.y - LANE // above the target's row
  const enter = `V${lane} H${target.x - LANE} ${end}`
  const above = project.y - 20 // above every project
  if (!source) return home && `${start} H${home.x + 8} V${above} H${project.x + LANE} ${enter}`
  const out = `${start} H${source.x - LANE}`
  if (home !== project) return `${out} V${source.y - LANE} H${home!.x + LANE} V${above} H${project.x + LANE} ${enter}`
  if (source.y === target.y) return `${out} ${enter}`
  const row = regions.filter((r) => r.kind === 'wt' && r.y === source.y && holds(project, r))
  const leave = target.y > source.y ? Math.max(...row.map((r) => r.y + r.h)) + LANE : source.y - LANE
  return leave === lane ? `${out} ${enter}` : `${out} V${leave} H${project.x + LANE} ${enter}`
}
