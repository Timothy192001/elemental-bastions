// Between the Orders button and the garrison (pure: no DOM, no three.js). The button asks for a formation, the bridge plans
// it, hands the posts to the army and tells everybody who listens; afterwards it keeps the line whole and heals the rally.
import type { StanceId } from '../../war-gate/index.ts'
import {
  FORMATIONS, FORMATION_IDS, FORMING, enginesOf, planFormation,
  type FormationId, type FormationInfo, type FormationPlan, type FormationSite, type GarrisonFoe, type GarrisonMan,
} from './formationPresets.ts'

export const BRIDGE = {
  /** two presses this close are one (s) */
  again: 0.25,
  /** how often the line is looked over, and wounds are bound (s) */
  watch: 1,
  heal: 0.5,
  /** this near a post is there; this share of them there: formed */
  there: 1.2,
  formed: 0.8,
} as const

export interface GarrisonHost {
  /** the soldiers alive now */
  men: () => readonly GarrisonMan[]
  /** the enemies alive now */
  foes: () => readonly GarrisonFoe[]
  /** Send them. `again`: the same order, its gaps closed after losses: no shout, no banner. */
  carryOut: (plan: FormationPlan, again: boolean) => void
  /** bind a soldier's wounds by this share of full health */
  heal?: (id: number, share: number) => void
  /** false while no order can be given (a cutscene, the hero down) */
  ready?: () => boolean
}

export type RefusedWhy = 'not-ready' | 'nobody-left' | 'too-soon'

export interface GarrisonEvents {
  /** an order was given: words, shout and colour are in `info` */
  ordered: { plan: FormationPlan; info: FormationInfo }
  refused: { id: FormationId; why: RefusedWhy }
  /** men fell or came, or an engine did: places were given anew */
  reflowed: { plan: FormationPlan }
  /** most of them stand where they were sent (once an order) */
  formed: { plan: FormationPlan; seconds: number }
  /** the rally helped this many just now */
  healed: { men: number }
  /** the order was called off */
  cleared: { id: FormationId }
}

/** One entry of the Orders menu, ready to show. */
export interface FormationItem extends FormationInfo {
  id: FormationId
  key: string
  active: boolean
}

type Listener<K extends keyof GarrisonEvents> = (e: GarrisonEvents[K]) => void

export class GarrisonOrderBridge {
  /** The base; change it when walls or buildings do, the next order reads it. */
  site: FormationSite
  plan: FormationPlan | null = null
  /** the soldiers who stand at their posts */
  readonly arrived = new Set<number>()
  private readonly host: GarrisonHost
  private readonly listeners: { [K in keyof GarrisonEvents]?: Set<Listener<K>> } = {}
  private time = 0
  private givenAt = -Infinity
  private watchT = 0
  private healT = 0
  private isFormed = false
  private key = ''

  constructor(site: FormationSite, host: GarrisonHost) {
    this.site = site
    this.host = host
  }

  /** Listens; call what it returns to stop. */
  on<K extends keyof GarrisonEvents>(type: K, fn: Listener<K>): () => void {
    const all = (this.listeners[type] ??= new Set() as never) as Set<Listener<K>>
    all.add(fn)
    return () => void all.delete(fn)
  }

  private tell<K extends keyof GarrisonEvents>(type: K, e: GarrisonEvents[K]): void {
    for (const fn of [...((this.listeners[type] as Set<Listener<K>> | undefined) ?? [])]) fn(e)
  }

  get active(): FormationId | null {
    return this.plan?.id ?? null
  }

  items(): FormationItem[] {
    return FORMATION_IDS.map((id, i) => ({ id, key: String(i + 1), active: id === this.active, ...FORMATIONS[id] }))
  }

  /** Gives an order. An arrow on purpose: hand it to a button as it is. Null: refused (`refused` says why). */
  readonly order = (id: FormationId): FormationPlan | null => {
    const men = this.host.men()
    const why: RefusedWhy | null = !(this.host.ready?.() ?? true) ? 'not-ready' : !men.length ? 'nobody-left' : this.time - this.givenAt < BRIDGE.again ? 'too-soon' : null
    if (why) {
      this.tell('refused', { id, why })
      return null
    }
    this.givenAt = this.time
    this.isFormed = false
    this.watchT = this.healT = 0
    const plan = this.make(id, men)
    this.host.carryOut(plan, false)
    this.tell('ordered', { plan, info: FORMATIONS[id] })
    return plan
  }

  /** Calls the order off; the army does as it likes again. */
  clear(): void {
    const id = this.active
    this.plan = null
    this.arrived.clear()
    if (id) this.tell('cleared', { id })
  }

  private make(id: FormationId, men: readonly GarrisonMan[]): FormationPlan {
    const foes = this.host.foes()
    this.key = this.keyOf(id, men, foes)
    this.arrived.clear()
    return (this.plan = planFormation(id, men, this.site, foes))
  }

  /** What a plan hangs on: who is alive, and under Focus which engines are. */
  private keyOf(id: FormationId, men: readonly GarrisonMan[], foes: readonly GarrisonFoe[]): string {
    const ids = (a: readonly { id: number }[]): string => a.map((o) => o.id).sort((p, q) => p - q).join()
    return `${ids(men)}|${id === 'focus-engines' ? ids(enginesOf(foes)) : ''}`
  }

  /** Once a tick, with the match's own seconds: a paused match passes 0. */
  update(dt: number): void {
    this.time += dt
    if (!this.plan || dt <= 0) return
    const men = this.host.men()
    this.watchT += dt
    if (this.watchT >= BRIDGE.watch) {
      this.watchT = 0
      if (men.length && this.keyOf(this.plan.id, men, this.host.foes()) !== this.key) {
        this.host.carryOut(this.make(this.plan.id, men), true)
        this.tell('reflowed', { plan: this.plan })
      }
    }
    const plan = this.plan
    const at = new Map(men.map((m) => [m.id, m]))
    let alive = 0
    for (const p of plan.posts) {
      const m = at.get(p.soldier)
      if (!m) {
        this.arrived.delete(p.soldier)
        continue
      }
      alive++
      if (Math.hypot(m.x - p.x, m.z - p.z) < BRIDGE.there && Math.abs(m.y - p.y) < 1.5) this.arrived.add(p.soldier)
      else this.arrived.delete(p.soldier)
    }
    if (!this.isFormed && alive && this.arrived.size >= alive * BRIDGE.formed) {
      this.isFormed = true
      this.tell('formed', { plan, seconds: this.time - this.givenAt })
    }
    this.bind(plan, men, dt)
  }

  private bind(plan: FormationPlan, men: readonly GarrisonMan[], dt: number): void {
    const h = plan.heal
    if (!h || !this.host.heal) return
    this.healT += dt
    if (this.healT < BRIDGE.heal) return
    const share = h.rate * this.healT
    this.healT = 0
    // no bandages while somebody swings at them
    if (this.host.foes().some((f) => Math.hypot(f.x - h.x, f.z - h.z) < h.radius + FORMING.rally.foe)) return
    let n = 0
    for (const m of men) {
      const lost = 1 - (m.health ?? 1)
      // (whoever found no room on the plaza itself stands at its edge)
      if (lost <= 0 || !(this.arrived.has(m.id) || Math.hypot(m.x - h.x, m.z - h.z) < h.radius)) continue
      this.host.heal(m.id, Math.min(lost, share))
      n++
    }
    if (n) this.tell('healed', { men: n })
  }
}

// ---- what other modules call the same things ----

/** The plan as the upper-wall defense (EB OV-32) reads one: `Garrison.carryOut` takes it as it is. */
export function toWallDefense(plan: FormationPlan): {
  order: 'hold-ramparts' | 'forward-sally' | 'lockdown-gate' | 'focus-breachers'
  posts: { soldier: number; x: number; z: number; up: boolean; yaw: number; stance: 'shoot' | 'shield' | 'charge' }[]
  gate: 'open' | 'shut'
  breachersFirst: boolean
} {
  const order = ({ 'hold-ramparts': 'hold-ramparts', 'shield-wall': 'lockdown-gate', 'sally-forth': 'forward-sally', 'focus-engines': 'focus-breachers', 'reserve-rally': 'lockdown-gate' } as const)[plan.id]
  return {
    order, gate: plan.gate, breachersFirst: plan.enginesFirst,
    // somebody at rest stays where they are, as behind a shield
    posts: plan.posts.map(({ soldier, x, z, up, yaw, stance }) => ({ soldier, x, z, up, yaw, stance: stance === 'rest' ? 'shield' : stance })),
  }
}

/** The nearest of the base siege's two stances (EB 3.19), for `SiegeMatch.setStance`. */
export const stanceFor = (id: FormationId): StanceId => (id === 'sally-forth' ? 'sally' : 'lockdown')
