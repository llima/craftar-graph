// Ported from Swarm Graph 0.4.0 by purp1le (https://github.com/purp1le/orca-swarm-graph), editor/app.ts, MIT:
// Copyright (c) 2026 purp1le
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, subject to the conditions of the
// MIT License; the above copyright notice and this permission notice shall be included in all copies or substantial
// portions of the Software. Full text in LICENSE.

// The approved Canvas mockup (2026-12-18) ported to real data. Orca only imports this file, with `orca` already
// global: it calls no export, so the Canvas starts here, at the top level.

import { CSS } from './styles'
import { DRAWER_CSS } from './drawer-styles'
import { DOCK_CSS } from './dock-styles'
import { CARD_CSS, PILL_CSS } from './autonomy-view'
import { MARK_CSS } from './marks'
import { startApp } from './app'

const style = document.createElement('style')
style.textContent = CSS + DRAWER_CSS + DOCK_CSS + PILL_CSS + CARD_CSS + MARK_CSS
document.head.appendChild(style)

startApp(orca)
