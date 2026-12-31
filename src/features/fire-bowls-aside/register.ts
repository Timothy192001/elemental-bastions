// With your back to the edge of the duel ring you see the fight, not the fire bowl behind you: a bowl between the camera and the
// hero is left out of the picture, and its fire with it. To look at only; nothing on the page. README.md.
import type * as THREE from 'three'
import { SEE } from '../../game/see-through.ts'
import { Effects } from '../astra-combat-realism/effects.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ON, addCut } from './cut.ts'
import { aside } from './rules.ts'

/** The bowls, by the name `astra-combat-realism` gives them. */
export const BOWLS = 'combat-braziers'

type Torch = Effects['torch']
type Draw = (x: number, y: number, z: number, size: number, tint: number, alpha: number, type: number, dir?: { x: number; y: number; z: number }) => void
/** (`draw` is private: one place that says so) */
const fires = Effects.prototype as unknown as { torch: Torch; draw: Draw }

/** Less than this of a fire is not drawn at all. */
const LEAST = 0.02

let lit = 1

const plugin: FeaturePlugin = {
  id: 'fire-bowls-aside',
  label: 'Fire bowls make room for the duel',
  modes: ['duel'],

  mount() {
    const { torch, draw } = fires
    const myTorch: Torch = function (this: Effects, p, phase) {
      const share = ON.value > 0.001 ? 1 - ON.value * aside(SEE.a.value.x, SEE.a.value.z, SEE.b.value.x, SEE.b.value.z, p.x, p.z) : 1
      if (share < LEAST) return
      lit = share
      torch.call(this, p, phase)
      lit = 1
    }
    const myDraw: Draw = function (this: Effects, x, y, z, size, tint, alpha, type, dir) {
      draw.call(this, x, y, z, size, tint, lit === 1 ? alpha : alpha * lit, type, dir)
    }
    fires.torch = myTorch
    fires.draw = myDraw
    return () => {
      if (fires.torch === myTorch) fires.torch = torch
      if (fires.draw === myDraw) fires.draw = draw
      ON.value = 0
      lit = 1
    }
  },

  onModeChange(ctx, mode) {
    ON.value = 0
    if (mode !== 'duel') return
    const bowls = ctx.scene.getObjectByName(BOWLS) as THREE.InstancedMesh | undefined
    if (bowls) addCut(bowls.material as THREE.Material)
  },

  update(ctx: FeatureContext) {
    const { phase } = ctx
    // The game lets go of the sight line when the hero falls; a bowl is not to come back in front of them as they lie there.
    // (It lets go for photo mode's own camera as well: then every bowl stands where it does.)
    if (SEE.on.value < ON.value && (phase === 'play' || phase === 'ending')) {
      const p = ctx.player()
      if (p && p.hp <= 0) return
    }
    ON.value = SEE.on.value
  },
}

export default plugin
