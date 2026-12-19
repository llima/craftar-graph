// The way of a line from an agent to one that stands elsewhere and not in the row below it: a straight curve would pass
// behind other cards and read as if one of them had started the other agent. The line keeps to the gaps and margins the
// layout leaves empty.

type Box = { x: number; y: number; w: number; h: number }
type Area = Box & { kind: string }
/** The edges of a card's level, next to which a strip is free of cards, and in a grid the gutter at the card's left. */
export type Slot = { top: number; bottom: number; gutter?: number }

const holds = (a: Box, b: Box): boolean => b.x >= a.x && b.x + b.w <= a.x + a.w && b.y >= a.y && b.y + b.h <= a.y + a.h
const LANE = 12 // the middle of the gap between two worktrees, and of a project's margin

/** An SVG path, or undefined when the target stands in no worktree and not in the Bots region. */
export function routeAround(from: Box, to: Box, regions: readonly Area[], leaves: Slot, enters: Slot): string | undefined {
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
