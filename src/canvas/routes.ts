// The way of a line from an agent to one that stands elsewhere, when a row of what the agent started stands below it: a
// straight curve would pass behind that row and read as if one of its cards had started the other agent. The line keeps
// to the gaps and margins the layout leaves empty.

type Box = { x: number; y: number; w: number; h: number }
type Area = Box & { kind: string }

const holds = (a: Box, b: Box): boolean => b.x >= a.x && b.x + b.w <= a.x + a.w && b.y >= a.y && b.y + b.h <= a.y + a.h
const LANE = 12 // the middle of the gap between two worktrees, and of a project's margin

/** An SVG path, or undefined when the target stands in no worktree (the Bots region). */
export function routeAround(from: Box, to: Box, regions: readonly Area[]): string | undefined {
  const holder = (b: Box, kind: string): Area | undefined => regions.find((r) => r.kind === kind && holds(r, b))
  const target = holder(to, 'wt'), project = holder(to, 'project')
  if (!target || !project) return undefined
  const source = holder(from, 'wt'), home = holder(from, 'project') ?? holder(from, 'bots')
  const bottom = from.y + from.h
  const start = `M${from.x + from.w / 2},${bottom} V${bottom + LANE}`
  const end = `V${to.y - 8} H${to.x + to.w / 2} V${to.y}`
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
