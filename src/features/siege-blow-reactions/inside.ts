// Inside the walls a siege reckons with whole squads: a blow of the hero's took health from the squad, whoever it met stood
// there as if nothing had been, and it was always the first in the row who fell. Here the one who was struck answers, and
// falls when the squad loses somebody by it. How many fall, and when, is the siege's own.
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import type { Bodies } from './bodies.ts'
import { REACTS } from './rules.ts'

/** match.ts `AT`: ids of the men inside are `from` + 100 for each squad + their place in it. (The test holds it to that.) */
export const MEN = { from: 200_000, to: 300_000, squad: 100 } as const

interface Unit { id: string; soldiers: number; each: number }
interface Man { x: number; z: number; fig: { key: number; side: SiegeSide; x: number; z: number; hitT: number; swing: number; alive: boolean } }
/** What is read of a siege (private there). */
export interface Inside {
  stage: 'outer' | 'inner' | 'closed'
  inner: { units: Unit[] } | null
  innerBodies: Map<string, { bodies: Man[] }>
  strikeAt: SiegeMatch['strikeAt']
  collide: SiegeMatch['collide']
  place(dt: number): void
}

/** Somebody struck in this tick, or on the way to where they will lie. */
interface Sent { unit: string; man: Man; vx: number; vz: number; fell: boolean }

export class Struck {
  private readonly sent = new WeakMap<object, Sent[]>()
  constructor(private readonly bodies: Bodies) {}

  /** The one a hero's blow is about to meet; null outside, or for anything that is not a soldier. */
  who(m: Inside, id: number): { unit: Unit; man: Man } | null {
    if (!(id >= MEN.from && id < MEN.to) || !m.inner || m.stage !== 'inner') return null
    const unit = m.inner.units[Math.floor((id - MEN.from) / MEN.squad)]
    const man = unit && m.innerBodies.get(unit.id)?.bodies[(id - MEN.from) % MEN.squad]
    return man ? { unit, man } : null
  }

  /**
   * The blow has met them. `before`: how many the squad had. `mine`: it was the player's own. Only that says who falls: where
   * the others stand decides whom a champion of the computer's goes for next, and a siege it plays alone stays as it was.
   */
  met(m: Inside, unit: Unit, man: Man, mine: boolean, before: number, damage: number, knock: number, x: number, z: number): void {
    const f = man.fig
    if (!f.alive) return
    const dx = man.x - x
    const dz = man.z - z
    const d = Math.sqrt(dx * dx + dz * dz) || 1
    this.bodies.blow(f.key, Math.atan2(dx, dz), knock, unit.each > 0 ? damage / unit.each : 0)
    f.hitT = 0
    if (!mine) return
    f.swing = -1
    if (unit.soldiers >= before) return
    let list = this.sent.get(m)
    if (!list) this.sent.set(m, (list = []))
    if (list.some((s) => s.man === man)) return
    const v = Math.min(REACTS.slide.most, Math.max(0, knock))
    list.push({ unit: unit.id, man, vx: (dx / d) * v, vz: (dz / d) * v, fell: false })
  }

  /** Before the siege takes the fallen out of their rows: the ones who were struck stand first. */
  order(m: Inside): void {
    const list = this.sent.get(m)
    if (!list) return
    for (const s of list) {
      if (s.fell) continue
      s.fell = true
      const row = m.innerBodies.get(s.unit)?.bodies
      const at = row ? row.indexOf(s.man) : -1
      if (at > 0) row!.unshift(row!.splice(at, 1)[0])
    }
  }

  /** After it: they go the way of the blow, as the fallen do outside, and stay out of the houses. */
  slide(m: Inside, dt: number): void {
    const list = this.sent.get(m)
    if (!list?.length) return
    const keep = Math.exp(-REACTS.slide.fade * dt)
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i]
      const f = s.man.fig
      s.vx *= keep
      s.vz *= keep
      // (more were struck than fell: they stand where they stood)
      if (f.alive || s.vx * s.vx + s.vz * s.vz < REACTS.slide.still * REACTS.slide.still) {
        list.splice(i, 1)
        continue
      }
      f.x += s.vx * dt
      f.z += s.vz * dt
      m.collide(f, 0.45, f.side === 'attacker')
    }
  }
}
