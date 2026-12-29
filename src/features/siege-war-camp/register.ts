// War camp: the attackers of a base siege (Attack and Defend at the War Gate) march out of a real camp, and no longer from
// between seven plain cones. Nothing on the page and nothing to press; the siege's rules are not touched. README.md.
import * as THREE from 'three'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { pitchCamps } from '../siege-medic-tents/siege.ts'
import { TENT } from '../siege-medic-tents/rules.ts'
import type { FeaturePlugin } from '../types.ts'
import { takeCones } from './cones.ts'
import { CampLooks } from './looks.ts'
import { campCircles, campPlan, type Circle, type Pitch, type Spot } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Pick<Stage3Host, 'scene' | 'heightAt' | 'smoke'>
  world: { root: THREE.Group; flags: readonly { m: THREE.Object3D }[] }
  match: SiegeMatch
}
type Host = Siege & Pick<Stage3, 'init' | 'draw' | 'circles' | 'dispose'>

export interface Camp { plan: Pitch[]; solid: Circle[]; looks: CampLooks }

/** The plan for a siege as it is about to begin. */
export function planFor(m: SiegeMatch): Pitch[] {
  const soldiers: Spot[] = []
  for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of b.q.members) soldiers.push({ x: s.x, z: s.z })
  const taken = pitchCamps(m).filter((t) => t.side === 'attacker').map((t) => ({ x: t.x, z: t.z, r: TENT.room }))
  return campPlan({ field: m.ground.field, seed: m.o.seed, soldiers, taken })
}

function pitch(s: Siege): Camp {
  const { h, world, match } = s
  // the cones are in one mesh with the pennants, of the stuff the base's banners are made of
  const boards = world.flags.map((f) => f.m)
  const dyed = (boards[0] as THREE.Mesh | undefined)?.material
  const plan = planFor(match)
  const looks = new CampLooks(plan, match.o.attacker, h.heightAt)
  let cones = 0
  for (const o of world.root.children) if (o instanceof THREE.Mesh && o.material === dyed && !boards.includes(o)) cones += takeCones(o.geometry)
  if (!cones) console.warn('siege-war-camp: the old tents were not found.')
  h.scene.add(looks.group)
  return { plan, solid: campCircles(plan), looks }
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
function take<K extends 'init' | 'draw' | 'circles' | 'dispose'>(name: K, make: (own: Host[K]) => (this: Host, ...a: never[]) => unknown): () => void {
  const of = Stage3.prototype as unknown as Record<K, unknown>
  const own = of[name]
  const mine = (of[name] = make(own as Host[K]))
  return () => {
    if (of[name] === mine) of[name] = own
  }
}

/** Pitches a camp in every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => Camp | undefined } {
  const camps = new Map<object, Camp>()
  const leave = (s: object): void => {
    camps.get(s)?.looks.dispose()
    camps.delete(s)
  }
  const undo = [
    // (with the rest of the siege's world, behind the loading screen: its programs are made there)
    take('init', (own) => function (this: Host) {
      own.call(this)
      try {
        camps.set(this, pitch(this))
      } catch (e) {
        console.warn('siege-war-camp: this siege keeps its old camp.', e)
      }
    }),
    take('draw', (own) => function (this: Host, ...a: Parameters<Host['draw']>) {
      own.apply(this, a)
      camps.get(this)?.looks.update(a[0], a[1].position, this.h.smoke)
    } as never),
    take('circles', (own) => function (this: Host) {
      const all = own.call(this)
      const camp = camps.get(this)
      return camp ? all.concat(camp.solid) : all
    }),
    take('dispose', (own) => function (this: Host) {
      leave(this)
      own.call(this)
    }),
  ]
  return {
    of: (s) => camps.get(s),
    undo: () => {
      for (const f of undo.reverse()) f()
      for (const s of [...camps.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-war-camp',
  label: 'War camp',
  mount: () => settle().undo,
}

export default plugin
