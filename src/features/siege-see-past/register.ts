// In a base siege (Attack and Defend at the War Gate) the hero is seen through whatever stands before them: a trebuchet, a ram, a
// tent, a wagon, the scaffold over the gate. Nothing on the page and nothing to press; what they do and whom they stop is not
// touched. README.md.
//
// The things are other features' own, found by the names of their groups. They come while the siege loads, so their materials get
// the piece of shader (`glass.ts`) before they are first drawn.
import type { Material, Mesh, Object3D } from 'three'
import { SEE } from '../../game/see-through.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ON, glaze, wants } from './glass.ts'
import { SEEN_THROUGH } from './rules.ts'

/** Seconds between two looks for things that have come since: while the siege loads and is walked up to, and in the fight. */
const LOOK = { before: 0.25, fight: 2 } as const

let owed = 0
let ctx: FeatureContext | null = null
let fighting = false

function dress(m: Material): void {
  if (!wants(m)) return
  // (made anew in the middle of a fight a shader is a halt on a phone: what has been drawn without the piece goes on without it)
  if (fighting && ctx?.renderer.properties.has(m)) return
  glaze(m)
}

function each(o: Object3D): void {
  const m = (o as Mesh).material
  if (!m) return
  if (Array.isArray(m)) for (let i = 0; i < m.length; i++) dress(m[i])
  else dress(m)
}

/** The groups stand in the scene, or in the siege's own group. */
function find(of: Object3D, deep: number): void {
  const list = of.children
  for (let i = 0; i < list.length; i++) {
    const o = list[i]
    if (SEEN_THROUGH.has(o.name)) o.traverse(each)
    else if (deep) find(o, deep - 1)
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-see-past',
  label: 'See past engines and tents in a siege',
  modes: ['siege'],

  mount(c) {
    ctx = c
    return () => {
      ctx = null
      ON.value = 0
    }
  },

  update(c, dt) {
    if (c.mode !== 'siege') {
      ON.value = 0
      return
    }
    // (off by itself in the walk-up, with a pinned camera and in photo mode, as the holes in the rocks are)
    ON.value = SEE.on.value
    owed -= dt
    if (owed > 0) return
    fighting = c.phase === 'play' || c.phase === 'ending'
    owed = fighting ? LOOK.fight : LOOK.before
    find(c.scene, 1)
  },

  onModeChange() {
    ON.value = 0
    owed = 0
  },
}

export default plugin
