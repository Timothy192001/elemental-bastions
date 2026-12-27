// The front of a War Gate siege that is defended: the three roads before the wall. The match knows nothing of these traps:
// they are stepped as its followers are, on its own clock, and strike through its hero's door (`strikeAt`), so shields, rams
// and the enemy's champion take a blast as they take a blow of the defender's.
import type * as THREE from 'three'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { plumes } from '../../game/plumes.ts'
import type { Front } from './front.ts'
import { TrapLooks } from './looks.ts'
import { RULES, TrapField, type Body, type Open, type Trap, type TrapKind } from './rules.ts'

/** Against a siege soldier's 100-200 health. A knock of 22 and up would floor them. */
export const SIEGE_BLOWS: Readonly<Record<TrapKind, { damage: number; knock: number; stun: number; slow: { share: number; left: number } | null }>> = {
  'ember-mine': { damage: 30, knock: 14, stun: 0, slow: null },
  'frost-snare': { damage: 8, knock: 0, stun: 1.4, slow: { share: 0.6, left: 4 } },
  'stone-spikes': { damage: 46, knock: 6, stun: 0.4, slow: null },
}
/** Seconds between two looks at who stands on one: the match makes a list for each. */
const LOOK = 0.12
const NOBODY: readonly Body[] = []
/** What the siege already sounds and shakes for a trap of its own. */
const LIKE: Readonly<Record<TrapKind, string>> = {
  'ember-mine': 'lava-pit', 'frost-snare': 'frost-snare', 'stone-spikes': 'stone-spikes',
}
/** m off the wall's foot, how far out from it, and from the middle of a trap of the base's own */
export const SIEGE_PLACE = { wall: 3, out: 60, own: 3.6 } as const

interface Point { x: number; z: number }
type Bars = Float64Array
/** ax, az, bx, bz and how far off a middle may (roads) or must (rocks) be, squared: `laneAt` and `isOpen` of the field, with
 *  nothing made while one is carried over the ground. */
const bars = (list: readonly { a: Point; b: Point; off: number }[]): Bars => Float64Array.from(list.flatMap(({ a, b, off }) => [a.x, a.z, b.x, b.z, off * off]))

function near(of: Bars, x: number, z: number): boolean {
  for (let i = 0; i < of.length; i += 5) {
    const dx = of[i + 2] - of[i]
    const dz = of[i + 3] - of[i + 1]
    const long = dx * dx + dz * dz
    const t = long > 0 ? Math.min(1, Math.max(0, ((x - of[i]) * dx + (z - of[i + 1]) * dz) / long)) : 0
    const ox = x - of[i] - dx * t
    const oz = z - of[i + 1] - dz * t
    if (ox * ox + oz * oz < of[i + 4]) return true
  }
  return false
}

/** Where a trap may lie in this siege: on a road, off the rocks, and off the base's own traps. */
export function groundOf(m: SiegeMatch): Open {
  const { field } = m.ground
  const roads = bars(Object.values(field.lanes).flatMap(({ line, halfWidth }) => line.slice(1).map((b, i) => ({ a: line[i], b, off: halfWidth }))))
  const rocks = bars(field.obstacles.map((o) => ({ a: o.a, b: o.b, off: o.radius + RULES.pad })))
  return (x, z) => {
    if (z > FACE - SIEGE_PLACE.wall || z < FACE - SIEGE_PLACE.out || !near(roads, x, z) || near(rocks, x, z)) return false
    const own = m.traps.traps
    for (let i = 0; i < own.length; i++) {
      const dx = own[i].x - x
      const dz = own[i].z - z
      if (own[i].phase !== 'spent' && dx * dx + dz * dz < SIEGE_PLACE.own * SIEGE_PLACE.own) return false
    }
    return true
  }
}

export class SiegeFront implements Front {
  readonly match: SiegeMatch
  readonly field: TrapField
  readonly looks: TrapLooks
  readonly drawer = '.ebod-siege'
  readonly place = 'ground'
  readonly open: Open
  readonly line = { z: FACE - SIEGE_PLACE.wall - 1, out: -1 } as const
  readonly ground: (x: number, z: number) => number
  private look = 0
  private went = 0
  private gone = false

  constructor(match: SiegeMatch, scene: THREE.Object3D, ground: (x: number, z: number) => number, shadows: boolean) {
    this.match = match
    this.ground = ground
    this.open = groundOf(match)
    this.looks = new TrapLooks(scene, { ground, lift: 0.05, cards: plumes(), shadows })
    this.field = new TrapField({
      reached: () => match.heroTargets('defender'),
      hurt: (t, b) => {
        const blow = SIEGE_BLOWS[t.kind]
        if (!match.strikeAt('defender', b.id, blow.damage, blow.knock, t.x, t.z, blow.stun)) return
        // (read by the match as the pace of the squad they march in; an engine and a champion are not in it)
        const was = match.traps.slowed.get(b.id)
        if (blow.slow && match.army.soldier(b.id) && (was?.share ?? 0) <= blow.slow.share) match.traps.slowed.set(b.id, { ...blow.slow })
        this.looks.struck(t, b.x, b.z)
      },
      event: (what, t) => this.hear(what, t),
    })
  }

  get live(): boolean {
    const m = this.match
    return !this.gone && !m.result && m.stage === 'outer' && m.phase !== 'intro_cutscene'
  }

  /** After the match's own step, the same seconds. */
  step(dt: number): void {
    if (this.gone || !(dt > 0)) return
    // (soldiers, their champion, and the rams and wagons that other features bring: whatever the defender can strike)
    const looks = (this.look -= dt) <= 0 && this.match.stage === 'outer'
    if (looks) this.look = LOOK
    this.went += dt
    this.field.update(dt, looks ? this.match.heroTargets('defender') : NOBODY)
  }

  spent(): number {
    const { went } = this
    this.went = 0
    return went
  }

  private hear(what: 'laid' | 'armed' | 'stepped' | 'fired', t: Trap): void {
    if (what === 'laid') this.looks.laid(t)
    else if (what === 'fired') this.looks.fired(t)
    else if (what === 'armed') return
    const { events } = this.match
    if (events.length >= 400) return
    events.push({ from: 'traps', e: { type: what === 'fired' ? 'burst' : 'triggered', kind: LIKE[t.kind], x: t.x, y: 0.6, z: t.z } as unknown as SiegeMatch['events'][number]['e'] })
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.looks.dispose()
  }
}
