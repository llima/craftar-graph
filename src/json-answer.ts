// Orca parses every answer of a panel request with zod's z.json(): undefined (even as an object value), NaN,
// Infinity, a bigint or a non-plain object is refused as "answered with a non-JSON value", and the panel then
// shows only that line. So each answer passes here: a value Orca would refuse is logged by where it is (field
// names only, never a value, a name or a path; keys of data records are written `*`) and sent as JSON.

/** Records keyed by data (agent ids, project names, session ids): their keys are never logged. */
const DATA_KEYED = new Set(['agents', 'projects', 'tokens', 'logs', 'money', 'base'])

function firstBad(v: unknown, path: string, parent: string): string | null {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return null
  if (typeof v === 'number') return Number.isFinite(v) ? null : `${path} (${v})`
  if (typeof v !== 'object') return `${path} (${typeof v})`
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const bad = firstBad(v[i], `${path}[]`, parent)
      if (bad) return bad
    }
    return null
  }
  const proto = Object.getPrototypeOf(v)
  if (proto !== Object.prototype && proto !== null) return `${path} (object)`
  for (const [k, x] of Object.entries(v)) {
    const key = DATA_KEYED.has(parent) ? '*' : k
    const bad = firstBad(x, `${path}.${key}`, k)
    if (bad) return bad
  }
  return null
}

/** Where the first value Orca would refuse sits, with data keys written `*`; null when the answer is JSON. */
export function nonJsonAt(answer: unknown): string | null {
  return firstBad(answer, '$', '')
}

/** The answer as JSON Orca accepts: undefined dropped, a non-finite number sent as null, a bigint as text. */
export function orcaJson<T>(answer: T, log: (line: string) => void, name: string): T {
  const bad = nonJsonAt(answer)
  if (bad === null) return answer
  log(`${name}: a value Orca would refuse at ${bad}, sent as JSON`)
  const text = JSON.stringify(answer ?? null, (_k, x: unknown) =>
    typeof x === 'number' && !Number.isFinite(x) ? null : typeof x === 'bigint' ? x.toString() : x)
  return JSON.parse(text ?? 'null') as T
}
