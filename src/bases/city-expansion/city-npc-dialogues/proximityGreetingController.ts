// When somebody at a station speaks, and which line (pure: no DOM, no three.js, no clock of its own). Coming near says
// one line; then that station rests, everybody waits a moment, and nothing is ever queued for later.
import { makeRng, type FactionId, type Rng } from '../../core/index.ts'
import { NPC_VOICES, type LineKind, type StationId } from './factionNpcLines.ts'
import type { CalloutStation, Spot } from './stations.ts'

export const GREETING = {
  /** metres to the nearest spot: coming within `reach` is walking up, and only past `leave` has one left again */
  reach: 8,
  leave: 10.5,
  /** seconds near before anybody speaks: running past a corner is no visit */
  settle: 0.25,
  /** seconds a station rests after a line, and everybody after any line */
  rest: 45,
  gap: 5,
  /** how long a line stays: a beat to notice it, and reading time per character (s) */
  notice: 1.6,
  perChar: 0.045,
} as const

export interface GreetingInput {
  /** the player's place */
  x: number
  z: number
  /** fighting, or a screen is open: whoever speaks stops, and coming near now is no visit */
  busy?: boolean
  /** a siege is on its way: every station may speak once more, about that */
  siegeSoon?: boolean
}

export interface Callout {
  station: StationId
  kind: LineKind
  speaker: string
  text: string
  /** how long it stays, if the player does (s) */
  seconds: number
}

/** Deals a list out in a shuffled order; nothing twice until all were dealt, and never the same one twice running. */
class Deck {
  private left: string[] = []
  private last = ''
  private readonly all: readonly string[]

  constructor(all: readonly string[]) {
    this.all = all
  }

  next(rnd: Rng): string {
    if (!this.left.length) this.left = this.all.length > 1 ? this.all.filter((t) => t !== this.last) : [...this.all]
    this.last = this.left.splice(Math.floor(rnd() * this.left.length), 1)[0]
    return this.last
  }
}

interface Visit {
  readonly station: CalloutStation
  readonly decks: Readonly<Record<LineKind, Deck>>
  near: boolean
  /** near, and has something to say */
  due: boolean
  /** seconds near */
  stood: number
  /** may speak again from (this controller's own time) */
  restUntil: number
  greeted: boolean
  distance: number
}

const nearest = (spots: readonly Spot[], x: number, z: number): number => spots.reduce((d, p) => Math.min(d, Math.hypot(p.x - x, p.z - z)), Infinity)

export class ProximityGreetingController {
  /** what is being said now */
  current: Callout | null = null
  private readonly visits: readonly Visit[]
  private readonly faction: FactionId
  private readonly rnd: Rng
  private time = 0
  private until = 0
  private quietUntil = 0
  private siege = false

  constructor(faction: FactionId, stations: readonly CalloutStation[], seed: number = Math.floor(Math.random() * 1e9)) {
    this.faction = faction
    this.rnd = makeRng(seed)
    this.visits = stations.map((station) => {
      const { greet, tip, siege } = NPC_VOICES[faction][station.id].lines
      return { station, decks: { greet: new Deck(greet), tip: new Deck(tip), siege: new Deck(siege) }, near: false, due: false, stood: 0, restUntil: 0, greeted: false, distance: Infinity }
    })
  }

  /** Once a frame. Returns `current`: a new object for a new line, null once it is over. */
  update(dt: number, at: GreetingInput): Callout | null {
    const step = dt > 0 && Number.isFinite(dt) ? dt : 0
    this.time += step
    const siege = !!at.siegeSoon
    // the news makes everybody speak up once, whoever stands there already included; its end takes such a line back
    const news = siege && !this.siege
    if (!siege && this.current?.kind === 'siege') this.end()
    this.siege = siege

    for (const v of this.visits) {
      v.distance = nearest(v.station.spots, at.x, at.z)
      const near = v.distance <= (v.near ? GREETING.leave : GREETING.reach)
      if (news) v.restUntil = 0
      if (!near) v.due = false
      else if (!v.near || news) v.due = this.time >= v.restUntil
      v.stood = near && v.near ? v.stood + step : 0
      v.near = near
      if (at.busy && !siege) v.due = false
    }

    const said = this.current
    if (said && (at.busy || this.time >= this.until || !this.visits.some((v) => v.near && v.station.id === said.station))) this.end()
    if (this.current || at.busy || this.time < this.quietUntil) return this.current

    let who: Visit | null = null
    for (const v of this.visits) if (v.due && v.stood >= GREETING.settle && (!who || v.distance < who.distance)) who = v
    if (who) this.speak(who)
    return this.current
  }

  private speak(v: Visit): void {
    const kind: LineKind = this.siege ? 'siege' : v.greeted ? 'tip' : 'greet'
    // a hello and something useful take turns
    if (kind !== 'siege') v.greeted = !v.greeted
    const text = v.decks[kind].next(this.rnd)
    const seconds = GREETING.notice + text.length * GREETING.perChar
    v.due = false
    v.restUntil = this.time + GREETING.rest
    this.until = this.time + seconds
    this.current = { station: v.station.id, kind, speaker: NPC_VOICES[this.faction][v.station.id].name, text, seconds }
  }

  private end(): void {
    this.current = null
    this.quietUntil = this.time + GREETING.gap
  }
}
