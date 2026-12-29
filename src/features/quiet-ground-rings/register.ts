// The ring under the player's hero and the circles of the healing tents lie on the ground as light and a thin line, not as
// bands of neon. Looks only: nothing on the page, no rule changed. README.md.
import type * as THREE from 'three'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import type { TentLooks } from '../siege-medic-tents/looks.ts'
import { heroShape, heroSign, tentSign } from './signs.ts'

type Ring = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
/** Where the game hangs it over the ground (samurai.ts). */
export const LIES = 0.06
/** Seconds between two looks for the fighters of a new match. */
const LOOK = 0.25

/** The rings under this scene's fighters, the player's first: the second child of a figure that stands in the scene itself. */
export function ringsIn(scene: THREE.Scene, out: Ring[]): Ring[] {
  out.length = 0
  const { children } = scene
  for (let i = 0; i < children.length; i++) {
    const r = children[i].children[1]
    if (r && r.name === 'ring') out.push(r as Ring)
  }
  return out
}

export function createQuietRings(load: () => Promise<{ TentLooks: typeof TentLooks }> = () => import('../siege-medic-tents/looks.ts')): FeaturePlugin {
  let rings: Ring[] = []
  /** the shape each came with */
  const own = new WeakMap<Ring, THREE.BufferGeometry>()
  let shape: THREE.BufferGeometry | null = null
  let wait = 0

  return {
    id: 'quiet-ground-rings',
    label: 'Rings on the ground, lit like the ground',

    mount() {
      let live = true
      let back = (): void => {}
      shape = heroShape()
      load().then(({ TentLooks }) => {
        if (!live) return
        const proto = TentLooks.prototype
        const { update } = proto
        const done = new WeakSet<TentLooks>()
        // (before a tent's first step, so still behind the loading screen)
        const mine = (proto.update = function (this: TentLooks, dt: number): void {
          if (live && !done.has(this)) {
            done.add(this)
            for (const o of this.group.children) if (o.name === 'medic-ring') tentSign(o as Ring)
          }
          update.call(this, dt)
        })
        back = () => {
          if (proto.update === mine) proto.update = update
        }
      }).catch((e) => console.warn('quiet-ground-rings: the tents keep their old circles.', e))
      return () => {
        live = false
        back()
        for (const r of rings) {
          r.geometry = own.get(r) ?? r.geometry
          r.position.y = LIES
        }
        rings = []
        shape?.dispose()
        shape = null
      }
    },

    update(ctx: FeatureContext, dt: number) {
      if ((wait -= dt) <= 0) {
        wait = LOOK
        ringsIn(ctx.scene, rings)
        for (const r of rings) {
          if (!shape || r.geometry === shape) continue
          own.set(r, r.geometry)
          r.geometry = shape
          heroSign(r.material)
        }
      }
      const mine = rings[0]
      if (!mine?.parent) return
      // the player's stays on the ground when they leave it
      const at = LIES - (ctx.player()?.y ?? 0) / (mine.parent.scale.y || 1)
      if (mine.position.y !== at) mine.position.y = at
    },
  }
}

export default createQuietRings()
