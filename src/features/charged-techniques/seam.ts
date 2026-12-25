// The one file that touches the engine's move field. (Its files and types carry an older name of the game's own; they go no
// further than these lines, everything else in this folder uses the words below.)
import { BendRunner as MoveRunner } from '../../game/bending-run.ts'
import {
  coverBetween, foeOf, fx, hurtCover, newBendWorld as makeField, outside, strike,
  type BendBody as Body, type BendEl as FieldElement, type BendSource as MoveName, type BendWorld as Field,
} from '../../game/bending-world.ts'
import { CHARGE_ELEMENTS, type ChargeElement } from '../../game/hold-charge.ts'
import type { Release, Ways } from './release.ts'

export { MoveRunner, makeField }
export type { Body, Field, MoveName }

const ELEMENT: Readonly<Record<ChargeElement, FieldElement>> = { stone: 'earth', flame: 'fire', tide: 'water', gale: 'air' }
/** What a blow of it looks and sounds like where it lands: the game's own hits of these kinds. */
const KIND = { stone: 'ride', flame: 'bolt', tide: 'jet', gale: 'bolt' } as const

/** What is read of the runner; the player is the first of its sides. */
interface Inside {
  readonly world: Field
  readonly bodies: readonly Body[]
  readonly sides: readonly { readonly f: { readonly body: Body; readonly state: { readonly id: MoveName | null } } }[]
}
export const inside = (r: MoveRunner): Inside => r as unknown as Inside

/** A release as it meets the field: the same walls, cover, guards and hits as every other move of the player's. */
export class FieldWays implements Ways {
  world: Field | null = null
  me: Body | null = null
  bodies: readonly Body[] = []
  /** the held move it came out of: its damage is counted with that move's */
  move: MoveName = 'ground-pound'

  at(r: MoveRunner): boolean {
    const { world, bodies, sides } = inside(r)
    if (!sides.length) return false
    this.world = world
    this.bodies = bodies
    this.me = sides[0].f.body
    return true
  }

  /** The way to whom the moves go for, if it is about where the body faces; else straight ahead. `far`: how far they are, or -1. */
  aim(out: { yaw: number; far: number }): void {
    const { me, world } = this
    if (!me || !world) return
    out.yaw = me.yaw
    out.far = -1
    const foe = foeOf(me, this.bodies, world)
    if (!foe) return
    const dx = foe.x - me.x
    const dz = foe.z - me.z
    const far = Math.hypot(dx, dz)
    const yaw = Math.atan2(dx, dz)
    if (far < 0.3 || Math.abs(Math.atan2(Math.sin(yaw - me.yaw), Math.cos(yaw - me.yaw))) > 0.7) return
    out.yaw = yaw
    out.far = far
  }

  free(r: Release, ax: number, az: number, bx: number, bz: number): number {
    const w = this.world!
    const c = coverBetween(w, ax, az, bx, bz, 1, Math.min(0.5, r.half * 0.4), -1, this.me!.id)
    if (c) {
      hurtCover(w, c.thing, r.damage * 1.5, 0.3)
      return c.u
    }
    if (r.fall) return 1 // (it comes from above: a house or a trunk beside them is no shelter)
    return w.open?.solid('bolt', Math.min(0.5, r.half), bx, bz) || outside(w, { x: bx, z: bz }) ? 0 : 1
  }

  hit(r: Release, to: Body, dirX: number, dirZ: number): void {
    strike(this.world!, { move: this.move, kind: KIND[r.el], el: ELEMENT[r.el], by: this.me!.id }, to,
      { damage: r.damage, knock: r.knock, launch: r.launch, soak: r.soak, heavy: r.k > 0.7 }, dirX, dirZ, to.x, to.y + 1.1, to.z, to.x - dirX, to.z - dirZ, 0.3 * r.k)
  }

  began(r: Release): void {
    if (r.fall) return
    fx(this.world!, 'launch', this.move, ELEMENT[r.el], this.me!.id, r.x, r.z, r.y, r.yaw, 0.7 + 0.5 * r.k, 0.2 * r.k, KIND[r.el])
  }

  ended(r: Release): void {
    if (!r.fall) return
    // the ground takes it: the cracks, dust and thud of a Ground Pound
    fx(this.world!, 'stomp', 'ground-pound', 'earth', this.me!.id, r.x, r.z, 0, r.yaw, 0.8 + 0.7 * r.k, 0.35 * r.k)
    fx(this.world!, 'slam', 'ground-pound', 'earth', this.me!.id, r.x, r.z, 0, r.yaw, 0.7 + 0.7 * r.k, 0.3 * r.k, 'ride')
  }
}

export const kindOf = (el: ChargeElement): number => CHARGE_ELEMENTS.indexOf(el)
