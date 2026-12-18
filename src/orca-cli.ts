// Orca CLI location utilities.
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, join, delimiter } from 'node:path'

/**
 * The name Orca's CLI has on each platform: `orca-ide` on Linux (where `orca` is GNOME's screen
 * reader); `orca` elsewhere (Windows, macOS).
 */
export function orcaCliName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'linux' ? 'orca-ide' : 'orca'
}

/**
 * Finds the Orca CLI binary. If `configured` is a non empty absolute path to an existing file,
 * returns it. A non empty relative `configured` returns null (we refuse guessing). Otherwise
 * searches `pathEnv` for the platform's CLI name, checking only absolute entries.
 */
export function findOrcaCli(
  configured: string,
  pathEnv: string,
  platform: NodeJS.Platform = process.platform
): string | null {
  // If configured is provided and non empty, check it.
  if (configured) {
    if (!isAbsolute(configured)) return null
    if (existsSync(configured) && statSync(configured).isFile()) return configured
    return null
  }

  // Search PATH for the CLI.
  const name = platform === 'win32' ? 'orca.exe' : orcaCliName(platform)
  const sep = platform === 'win32' ? ';' : ':'
  const entries = pathEnv.split(sep)

  for (const entry of entries) {
    // Skip relative entries.
    if (!isAbsolute(entry)) continue
    const candidate = join(entry, name)
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate
      }
    } catch {
      // Skip entries we cannot stat.
    }
  }

  return null
}
