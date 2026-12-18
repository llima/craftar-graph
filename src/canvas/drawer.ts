// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data.

import type { CanvasCard } from './model'
import type { CanvasSnapshot } from '../canvas-types'

export type Drawer = {
  open(card: CanvasCard): void
  update(s: CanvasSnapshot): void
  close(): void
}

export function createDrawer(_root: HTMLElement): Drawer {
  // Slice 2 replaces this with the actual drawer implementation
  return {
    open(_card: CanvasCard): void {
      // No-op for slice 1
    },
    update(_s: CanvasSnapshot): void {
      // No-op for slice 1
    },
    close(): void {
      // No-op for slice 1
    },
  }
}
