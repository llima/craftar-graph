// Craftar Graph worker: registers commands and handles panel requests.
import type { OrcaWorkerApi } from 'orca/worker'

export default function activate(orca: OrcaWorkerApi): void {
  orca.commands.register('craftar-graph.open', () => {
    // Show the panel if the worker API offers it; for now, nothing.
    return undefined
  })

  orca.commands.register('craftar-graph.refresh', () => {
    // Refresh does nothing yet.
    return undefined
  })
}
