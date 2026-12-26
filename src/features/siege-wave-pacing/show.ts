// One raid with its waves paced: the pacer, the horn and the cue on the page. Loaded once there is a raid (register.ts).
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { CueBanner, type Cue } from './banner.ts'
import { FORMATIONS, type FormationId } from './formations.ts'
import { WarHorn, type CallId } from './horn.ts'
import { WavePacer, type PaceEvent } from './pacer.ts'
import type { CityState } from './tension.ts'

export interface ShowHost {
  volumes(): MixVolumes
  muted(): boolean
  still(): boolean
}

export interface Parts {
  banner: Pick<CueBanner, 'show' | 'update' | 'end' | 'dispose'> | null
  horn: Pick<WarHorn, 'setLevel' | 'sound' | 'dispose'>
}

/** s between two looks at the sliders */
const LISTEN = 0.25
/** The champion has a horn and a banner of its own: s its wave's cue waits to see whether they come. */
const YIELD = 1

/** What is said and blown for an event; null for one that is told by the raid's own last page. */
export function cueOf(e: PaceEvent): { cue: Cue; call: CallId } | null {
  if (e.type === 'over') return null
  if (e.type === 'rest') {
    const s = Math.round(e.seconds)
    return { call: 'rest', cue: { kind: 'rest', title: 'They fall back', text: `${s} seconds to breathe${e.longer ? ', more than they meant to give' : ''}. Mend and brace.` } }
  }
  const f = FORMATIONS[e.formation]
  const rams = e.rams ?? 0
  if (e.type === 'squad') return { call: 'squad', cue: { kind: 'squad', title: rams ? 'A ram sets out' : f.next, text: rams ? 'Brace the doors, break it on the road.' : '' } }
  const hint = hintOf(e.formation, rams)
  if (e.type === 'warning') return { call: 'far', cue: { kind: 'warning', title: `Horns on the road: ${f.name}`, text: hint } }
  return { call: e.formation, cue: { kind: 'wave', title: f.name, text: `Wave ${e.wave}. ${hint}` } }
}

/** A last wave with rams says so: they come after the champion, and are what breaks the gate if nobody expects them. */
const hintOf = (id: FormationId, rams: number): string =>
  id === 'champion-assault' && rams ? `Their champion first, then ${rams === 1 ? 'a ram' : `${rams} rams, one by one`}. Hold nothing back.` : FORMATIONS[id].hint

export class PacingShow {
  readonly pacer: WavePacer
  private readonly defense: CityDefense
  private readonly host: ShowHost
  private readonly parts: Parts
  private readonly view: CityState = { gate: 1, men: 1, near: 0 }
  private last: number | null
  private listen = 0
  private later: { e: PaceEvent; left: number } | null = null

  constructor(defense: CityDefense, host: ShowHost, parts: Parts, seed = 1) {
    this.defense = defense
    this.host = host
    this.parts = parts
    this.pacer = new WavePacer(defense.raid, seed)
    this.last = this.now
  }

  /** The raid's own clock: it stands while the raid is held (a page over it, a pause). */
  private get now(): number | null {
    const { time } = this.defense as unknown as { time?: number }
    return typeof time === 'number' ? time : null
  }

  /** The player's champion banner is up, or this one gave way: the horn too. */
  private tell(e: PaceEvent): void {
    const c = cueOf(e)
    if (!c) return this.parts.banner?.end()
    const shown = this.parts.banner?.show(c.cue) ?? false
    // (an order's banner has the place: the horn is still heard. The champion's comes with a horn of its own)
    if (shown || e.type !== 'wave' || e.formation !== 'champion-assault') this.parts.horn.sound(c.call)
  }

  update(dt: number): void {
    const { defense, host, parts, view } = this
    if ((this.listen -= dt) <= 0) {
      this.listen = LISTEN
      parts.horn.setLevel(host.volumes(), host.muted())
    }
    parts.banner?.update(dt)
    const { now } = this
    const step = now === null || this.last === null ? dt : now - this.last
    this.last = now
    if (step > 0) {
      view.gate = 1
      for (const p of defense.city.walls.parts) if (p.id === 'war-gate') view.gate = Math.max(0, p.hp / p.maxHp)
      // (`garrison.living` makes a list each time it is asked)
      const { soldiers } = defense.walls.garrison
      let men = 0
      for (const s of soldiers) if (s.hp > 0) men++
      view.men = men / Math.max(1, soldiers.length)
      view.near = this.pacer.near()
      for (const e of this.pacer.update(step, view)) {
        if (e.type !== 'squad') this.later = null
        if (e.type === 'wave' && e.formation === 'champion-assault') this.later = { e, left: YIELD }
        else this.tell(e)
      }
    }
    if (this.later && (this.later.left -= dt) <= 0) {
      this.tell(this.later.e)
      this.later = null
    }
  }

  dispose(): void {
    this.parts.banner?.dispose()
    this.parts.horn.dispose()
  }
}

export function openShow(defense: CityDefense, city: HTMLElement | null, host: ShowHost): PacingShow {
  const { seed } = (defense as unknown as { o?: { seed?: number } }).o ?? {}
  return new PacingShow(defense, host, { banner: city && new CueBanner(city, () => host.still()), horn: new WarHorn(window) }, seed ?? 1)
}
