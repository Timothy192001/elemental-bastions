// The sound of a siege in the game: takes what the siege's modules say happened, and plays it through the game's own
// `AudioBus` within `limits.ts`. Mute, sliders and distance are the bus's; nothing here touches Web Audio.
import type { AudioBus, SoundSpot } from '../../../game/audio.ts'
import type { FactionId } from '../../core/index.ts'
import { Calls, type Callout, type SiegeOrder, type SiegeSide } from './callouts.ts'
import { HEARD, heardKey, placeId, type HeardFrom, type PlaceKind, type SiegeHeard } from './heard.ts'
import { LIMITS, VoiceRoom, costOf } from './limits.ts'
import { MOMENTS, type Rank, type SiegeMoment, type SiegeSound } from './moments.ts'

/** The part of the game's `AudioBus` a siege plays through. */
export type SiegeBus = Pick<AudioBus, 'siege' | 'element' | 'event' | 'bark' | 'grunt' | 'duck'>

/** Where something is; `gate` for a part of the wall that is the gate. */
export interface SiegePlace extends SoundSpot {
  gate?: boolean
}

export interface SiegeAudioOptions {
  audio: SiegeBus
  /** The side the player is on. */
  side: SiegeSide
  attackers: FactionId
  defenders: FactionId
  /** Where a turret, a part of the wall or a squad is, for events that only name it. */
  where?: (kind: PlaceKind, id: string) => SiegePlace | null | undefined
  /** Shows a callout; also called when its voice cannot be heard. */
  onCallout?: (c: Callout) => void
  /** Whether commanders speak out loud (the Battle chatter setting). The captions stay. */
  speaks?: () => boolean
}

const isFaction = (k: string | undefined): k is FactionId => k === 'stone' || k === 'tide' || k === 'flame' || k === 'gale'

export class SiegeAudio {
  private now = 0
  private earX = 0
  private earZ = 0
  private readonly room = new VoiceRoom()
  private readonly heardAt = new Map<string, number>()
  private readonly calls: Calls
  private readonly o: SiegeAudioOptions
  /** Used again for every sound: the bus reads it at once. */
  private readonly spot = { x: 0, y: undefined as number | undefined, z: 0 }
  private cries = 0

  constructor(o: SiegeAudioOptions) {
    this.o = o
    this.calls = new Calls(o.side, o.side === 'attacker' ? o.attackers : o.defenders, o.attackers)
  }

  /** Once a tick, after the events: `ear` is where the player listens from. */
  step(dt: number, ear: { x: number; z: number }): void {
    if (dt > 0) this.now += dt
    this.earX = ear.x
    this.earZ = ear.z
    const c = this.calls.next(this.now)
    if (!c) return
    this.o.onCallout?.(c)
    if (this.o.speaks?.() ?? true) this.o.audio.bark(c.voice, c.who)
  }

  /** An event of one of the siege's modules, as it comes. `at` places one that has no place of its own. */
  hear(from: HeardFrom, e: SiegeHeard | string, at?: SiegePlace | null): void {
    const named = typeof e === 'string'
    const table = HEARD[from]
    const key = named ? e : heardKey(e, this.o.side)
    if (!Object.prototype.hasOwnProperty.call(table, key)) return
    const [moment, kind] = table[key]
    const known = at ?? (kind && !named ? this.o.where?.(kind, placeId(e, kind)) : null) ?? null
    const own = !named && e.x !== undefined && e.z !== undefined
    // an event's own place is the exact one
    const place = own ? { x: e.x!, y: e.y, z: e.z!, gate: known?.gate } : known
    const faction = named ? undefined : isFaction(e.kind) ? e.kind : e.faction
    this.moment(moment === 'breach' && place?.gate ? 'gateBreach' : moment, place, faction ?? (isFaction(from) ? from : undefined))
  }

  /** The player gave an order. */
  order(o: SiegeOrder): void {
    this.calls.order(o, this.now)
  }

  /** A moment directly, for what no module's event says. */
  moment(m: SiegeMoment, at?: SoundSpot | null, faction?: FactionId): void {
    const r = MOMENTS[m]
    const who = faction ?? (m === 'turretFire' || m === 'turretImpact' ? this.o.defenders : this.o.attackers)
    this.calls.moment(m, this.now)
    // a part of the wall and the gate falling together are one crash
    const key = m === 'gateBreach' ? 'breach' : r.by ? `${m}:${who}` : m
    if (this.now - (this.heardAt.get(key) ?? -99) < r.gap) return
    if (at && !this.place(at, r.rank)) return
    const spot = at ? this.spot : undefined
    const byWhom = r.by ? this.start(r.by[who], r.rank, true, spot) : false
    if (!this.start(r.sounds, r.rank, !byWhom, spot) && !byWhom) return
    this.heardAt.set(key, this.now)
    if (r.duck) this.o.audio.duck(r.duck)
  }

  /** Voices running now, by this module's count. */
  live(): number {
    return this.room.live(this.now)
  }

  /** Sets `spot`; false when it is too far off to hear. What matters most is brought near, in its own direction. */
  private place(at: SoundSpot, rank: Rank): boolean {
    const dx = at.x - this.earX
    const dz = at.z - this.earZ
    const d = Math.hypot(dx, dz)
    if (rank < 3 && d > LIMITS.far) return false
    const k = rank === 3 && d > LIMITS.near ? LIMITS.near / d : 1
    this.spot.x = this.earX + dx * k
    this.spot.z = this.earZ + dz * k
    this.spot.y = k < 1 ? undefined : at.y // brought near, it is heard at the ear's own height
    return true
  }

  /** Starts what there is room for; false when that is nothing. */
  private start(list: readonly SiegeSound[], rank: Rank, first: boolean, at: SoundSpot | undefined): boolean {
    let any = false
    for (const s of list) {
      const [voices, seconds] = costOf(s)
      if (!this.room.take(voices, seconds, rank, this.now, first && !any)) continue
      this.play(s, at)
      any = true
    }
    return any
  }

  private play(s: SiegeSound, at: SoundSpot | undefined): void {
    const a = this.o.audio
    if (s.play === 'siege') a.siege(s.cue, s.size, at)
    else if (s.play === 'pack') a.element(s.id, s.size, at)
    else if (s.play === 'event') a.event(s.event, at)
    else a.grunt('cry', 1, { kind: 'foe', seed: 910_000 + (this.cries++ % 16) }, at)
  }
}
