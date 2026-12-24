// The walker's prompts at the merchants' counters (pure, and apart from the screen, so a city's plan can take it).
import type { BaseLayout } from '../../layout/index.ts'
import { zonePoint, type InteractionPoint } from '../../walker/index.ts'

/** One prompt at each counter of a layout's marketplace. */
export const marketPoints = (layout: Pick<BaseLayout, 'interactions'>): InteractionPoint[] =>
  layout.interactions.filter((p) => p.zone === 'marketplace').map((p) => zonePoint('marketplace', p.x, p.z))
