// Orca parses every answer of a panel request with zod's z.json(): undefined (even as an object value), NaN,
// Infinity, a bigint or a non-plain object is refused as "answered with a non-JSON value", and the panel then
// shows only that line. So each answer passes here: a value Orca would refuse is logged by the answer's top-level
// field only (fixed by this code: tree, cost, today...) and the kind of value, never a deeper key, a value, a name
// or a path, and the answer is sent as JSON.

function firstBad(v: unknown): string | null {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return null
  if (typeof v === 'number') return Number.isFinite(v) ? null : String(v)
  if (typeof v !== 'object') return typeof v
  if (Array.isArray(v)) {
    for (const x of v) {
      const bad = firstBad(x)
      if (bad) return bad
    }
    return null
  }
  const proto = Object.getPrototypeOf(v)
  if (proto !== Object.prototype && proto !== null) return 'object'
  for (const x of Object.values(v)) {
    const bad = firstBad(x)
    if (bad) return bad
  }
  return null
}

/** The top-level field holding the first value Orca would refuse, and its kind; null when the answer is JSON. */
export function nonJsonAt(answer: unknown): string | null {
  if (answer === null || typeof answer !== 'object' || Array.isArray(answer) || Object.getPrototypeOf(answer) !== Object.prototype) {
    const bad = firstBad(answer)
    return bad ? `$ (${bad})` : null
  }
  for (const [k, x] of Object.entries(answer)) {
    const bad = firstBad(x)
    if (bad) return `$.${k} (${bad})`
  }
  return null
}

const logged = new Set<string>()

/** The answer as JSON Orca accepts: undefined dropped, a non-finite number sent as null, a bigint as text. */
export function orcaJson<T>(answer: T, log: (line: string) => void, name: string): T {
  const bad = nonJsonAt(answer)
  if (bad === null) return answer
  const line = `${name}: a value Orca would refuse in ${bad}, sent as JSON`
  // The Canvas asks every 5 s: say each place once while the worker runs
  if (!logged.has(line)) {
    logged.add(line)
    log(line)
  }
  const text = JSON.stringify(answer ?? null, (_k, x: unknown) =>
    typeof x === 'number' && !Number.isFinite(x) ? null : typeof x === 'bigint' ? x.toString() : x)
  return JSON.parse(text ?? 'null') as T
}
