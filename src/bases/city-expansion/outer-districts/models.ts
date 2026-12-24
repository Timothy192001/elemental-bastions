// How much room each model takes, so that a plan can be made (and tested) without drawing anything.
import type { ModelId } from './types.ts'

export interface ModelSize {
  /** Everything the model covers, eaves and leaves included. */
  w: number
  d: number
  h: number
  /** What a walker bumps into, one or more boxes [x, z, width, depth]; none for what hangs overhead. */
  solid: readonly (readonly [number, number, number, number])[]
  /** Too small to be drawn from far off. */
  minor?: boolean
}

const whole = (w: number, d: number, h: number, inset = 0, minor = false): ModelSize => ({
  w, d, h, solid: [[0, 0, w - inset * 2, d - inset * 2]], minor,
})

export const MODELS: Readonly<Record<ModelId, ModelSize>> = {
  cottage: whole(9.6, 9, 9.2, 0.8),
  townhouse: whole(9.6, 9.4, 12.2, 0.8),
  towerhouse: whole(8.4, 8.8, 15.8, 0.8),
  longhouse: whole(12.4, 9.4, 12, 0.8),
  workshop: whole(8.2, 9.4, 9.6, 0.8),
  atelier: whole(8.2, 9.4, 12.8, 0.8),
  hall: whole(17, 10.4, 13.4, 0.9),
  stand: whole(18, 7.6, 9.4, 0.3),
  pavilion: { w: 8, d: 8, h: 7.6, solid: [[-2.8, -2.8, 0.6, 0.6], [2.8, -2.8, 0.6, 0.6], [-2.8, 2.8, 0.6, 0.6], [2.8, 2.8, 0.6, 0.6]] },
  arch: { w: 12, d: 2.8, h: 11.4, solid: [[-4.8, 0, 2, 2.4], [4.8, 0, 2, 2.4]] },
  colonnade: { w: 12, d: 3.4, h: 6.6, solid: [[0, 0, 11.4, 2.6]] },
  monument: whole(15, 15, 19, 0.2),
  kiln: whole(4, 4, 6.2, 0.2),
  shed: whole(4.6, 3.8, 4.3, 0.4),
  well: whole(3, 3, 3.8, 0.4),
  tree: { w: 6, d: 6, h: 8, solid: [[0, 0, 0.9, 0.9]] },
  tallTree: { w: 4.6, d: 4.6, h: 11.5, solid: [[0, 0, 0.8, 0.8]] },
  gardenWall: { ...whole(4, 0.56, 1.5), minor: true },
  balustrade: { ...whole(4, 0.5, 1.12), minor: true },
  planter: whole(2.4, 1.1, 1.6, 0, true),
  bench: whole(2.1, 0.8, 1, 0, true),
  lantern: whole(0.9, 0.9, 3.4, 0.15),
  brazier: whole(1.3, 1.3, 2.2, 0.1, true),
  banner: { w: 2.2, d: 1.3, h: 8.2, solid: [[0, 0, 0.8, 0.8]] },
  bunting: { w: 7.4, d: 0.8, h: 1.5, solid: [], minor: true },
  crates: whole(2, 1.6, 1.7, 0.1, true),
  barrels: whole(2, 1.5, 1.6, 0.1, true),
  rack: whole(2.6, 1, 2.2, 0.05, true),
  bed: { w: 3.2, d: 1.8, h: 1, solid: [[0, 0, 3.2, 1.8]], minor: true },
  practicePost: whole(1.4, 1.4, 2.3, 0.3, true),
  spout: { w: 2.4, d: 1.1, h: 1.6, solid: [], minor: true },
}
