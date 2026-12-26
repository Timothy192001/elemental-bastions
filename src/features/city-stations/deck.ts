// The stations put to work: which one is open, what the city does meanwhile, whose keys they are. It knows neither the
// city nor any station by more than the few words in `CityPort` and `Station`, so it can be tested without either.
//
// A station is made when it is opened and taken apart when it closes. Its code is fetched only then too.
import type { FactionId } from '../../bases/core/index.ts'
import { KeyGate } from './key-gate.ts'
import { NEAR_KEYS, eyesAt, placeAt, stationInfo, stationsAt, type PlaceId, type Spot, type StationId } from './rules.ts'
import { addStationStyles } from './styles.ts'
import { CityHud, Drawer, Say } from './ui.ts'

/** What a station is told. */
export interface StationHost {
  readonly faction: FactionId
  readonly accent: string
  readonly reduceMotion: boolean
  /** The visit's own layer on the page; null outside the city. */
  readonly city: HTMLElement | null
  /** A short line for the player. */
  say(text: string): void
  /** The station has closed itself. */
  done(): void
  /** It has closed itself, and this one comes next. */
  next(id: StationId, data?: unknown): void
  /** Opens a second screen of the station's; its keys are heard, and nobody else's, once `hear` is called. */
  aside<T>(open: () => T): { result: T; hear(): void }
}

export interface Eyes {
  x: number
  z: number
  camera: { matrixWorldInverse: { elements: number[] } }
}

export interface LiveStation {
  readonly isOpen: boolean
  /** It is no screen but goes along on the walk. */
  readonly ambient?: boolean
  /** About ten times a second, seconds. `at`: where the player walks (ambient ones only). */
  update?(dt: number, at: Eyes): void
  close(): void
  /** Off the page for good. */
  destroy(): void
}

/** Ready to open. `open` puts everything up at once; null: it did not open, and has said why. 'elsewhere': the city's own
 *  screens took over. */
export interface ReadyStation {
  open(): LiveStation | null | 'elsewhere'
  /** It is not wanted any more. */
  drop?(): void
}

export type Station = (h: StationHost, data?: unknown) => Promise<ReadyStation>

export interface CityPort {
  /** Null while nobody walks. `free`: nothing of the city's own is open over it. */
  look(): { root: HTMLElement; faction: FactionId; free: boolean; at: { x: number; z: number; yaw: number } | null } | null
  /** The city stands still. */
  hold(on: boolean): void
  spots(faction: FactionId): readonly Spot[]
  /** Whose base it is when nobody walks. */
  faction(): FactionId | null
  accent(faction: FactionId): string
  reduceMotion(): boolean
}

/** Seconds between two looks round: the walk itself is the city's. */
const BEAT = 0.09

export class Deck {
  private readonly city: CityPort
  private readonly stations: Readonly<Record<StationId, Station>>
  private readonly unstyle = addStationStyles()
  private readonly say = new Say()
  private readonly gate: KeyGate
  private hud: CityHud | null = null
  private spots: readonly Spot[] = []
  private place: PlaceId | null = null
  private drawer: Drawer | null = null
  /** The one that is opening or open. `turn` tells a late answer that nobody waits for it. */
  private now: { id: StationId; live: LiveStation | null } | null = null
  private turn = 0
  private walking: { id: StationId; live: LiveStation } | null = null
  /** Closed, and not yet taken apart: a station may still be in the middle of its own `close`. */
  private readonly closed = new Set<LiveStation>()
  private held = false
  private since = 0
  private gone = false
  /** where the player walks and looks: one, written anew each beat */
  private readonly eyes: Eyes = { x: 0, z: 0, camera: eyesAt(0) }

  constructor(city: CityPort, stations: Readonly<Record<StationId, Station>>) {
    this.city = city
    this.stations = stations
    this.gate = new KeyGate([window, document], this.key)
  }

  /** The station that is open or opening. */
  get station(): StationId | null {
    return this.now?.id ?? null
  }

  get busy(): boolean {
    return !!this.now || !!this.drawer
  }

  /** The tour, while it goes along. */
  get ambient(): StationId | null {
    return this.walking?.id ?? null
  }

  tell(text: string, seconds?: number): void {
    if (!this.gone) this.say.show(text, seconds)
  }

  /** As often as anybody likes; `dt` in seconds. */
  update(dt: number): void {
    if (this.gone || (this.since += dt) < BEAT) return
    const beat = Math.min(0.25, this.since)
    this.since = 0
    this.flush()
    const c = this.city.look()
    if (this.hud && this.hud.root !== c?.root) this.leaveCity()
    if (c && !this.hud) {
      this.spots = this.city.spots(c.faction)
      this.hud = new CityHud(c.root, () => this.list(), (id) => this.open(id))
    }
    const walks = !!c?.free && !this.busy
    this.place = walks && c.at ? placeAt(this.spots, c.at.x, c.at.z, this.place) : null
    this.hud?.show(walks, stationsAt(this.place))
    const at = this.eyes
    at.x = c?.at?.x ?? 0
    at.z = c?.at?.z ?? 0
    eyesAt(c?.at?.yaw ?? 0, at.camera)
    const open = this.now?.live
    if (open && !open.isOpen) this.shut() // (closed by somebody else)
    else open?.update?.(beat, at)
    if (walks && c.at) this.walking?.live.update?.(beat, at)
    if (this.walking && !this.walking.live.isOpen) this.endWalk()
  }

  /** The drawer. */
  list(): boolean {
    const c = this.city.look()
    if (this.gone || this.busy || !c?.free) return false
    this.freeze(true)
    const { result, keys } = this.gate.collect(() => new Drawer(this.city.accent(c.faction), (id) => this.open(id), () => this.shut()))
    this.drawer = result
    this.gate.hold(keys)
    this.hud?.show(false, stationsAt(null))
    return true
  }

  /** Opens a station, in place of whatever is open. */
  open(id: StationId, data?: unknown): void {
    if (this.gone) return
    const c = this.city.look()
    const faction = c?.faction ?? this.city.faction()
    if (!faction) return this.say.show('Choose your faction first.')
    this.drop()
    const turn = ++this.turn
    const mine = (this.now = { id, live: null as LiveStation | null })
    const here = (): boolean => !this.gone && this.now === mine && this.turn === turn
    this.freeze(true)
    this.hud?.show(false, stationsAt(null))
    // (while it loads, Escape calls it off)
    this.gate.hold({ handlers: [(e) => { if (e.key === 'Escape') this.shut() }] })
    this.say.soon(`Opening: ${stationInfo(id).name}`)
    const over = (): void => {
      if (here()) this.shut()
      else if (this.walking?.id === id) this.endWalk()
    }
    const host: StationHost = {
      faction, accent: this.city.accent(faction), reduceMotion: this.city.reduceMotion(), city: c?.root ?? null,
      say: (text) => this.tell(text),
      done: over,
      next: (to, more) => {
        if (here()) this.open(to, more)
      },
      aside: (open) => {
        const { result, keys } = this.gate.collect(open)
        return { result, hear: () => void (here() && this.gate.hold(keys)) }
      },
    }
    const failed = (e: unknown): void => {
      console.error('city station', id, e)
      if (!here()) return
      this.shut()
      this.say.show(`${stationInfo(id).name} could not open. Check your connection and try again.`)
    }
    let ready: Promise<ReadyStation>
    try {
      ready = this.stations[id](host, data)
    } catch (e) {
      return failed(e)
    }
    ready.then((r) => {
      if (!here()) return r.drop?.()
      this.say.hush()
      const { result: live, keys } = this.gate.collect(() => r.open())
      if (live === null || live === 'elsewhere') {
        r.drop?.()
        if (here()) this.shut(live !== 'elsewhere')
        return
      }
      if (!here()) return this.scrap(live) // (it closed itself again at once)
      if (live.ambient) {
        this.endWalk()
        this.walking = { id, live }
        this.shut()
        return
      }
      mine.live = live
      this.gate.hold(keys)
    }).catch(failed)
  }

  /** Closes what is open; the walk goes on (`back`: its keys too). */
  shut(back = true): void {
    const was = this.busy
    this.turn++
    this.drop()
    this.gate.hold(null)
    this.freeze(false)
    if (was && back) this.city.look()?.root.querySelector('canvas')?.focus({ preventScroll: true })
  }

  dispose(): void {
    if (this.gone) return
    this.shut()
    this.leaveCity()
    this.flush()
    this.gone = true
    this.gate.dispose()
    this.say.dispose()
    this.unstyle()
  }

  /** The city was left: what was opened in it goes too. */
  private leaveCity(): void {
    // (it is a new city that stands still, if any)
    this.held = false
    if (this.busy) this.shut()
    this.endWalk()
    this.hud?.dispose()
    this.hud = null
    this.place = null
  }

  private drop(): void {
    this.drawer?.dispose()
    this.drawer = null
    const { now } = this
    this.now = null
    this.say.hush()
    if (!now?.live) return
    if (now.live.isOpen) now.live.close()
    this.scrap(now.live)
  }

  private endWalk(): void {
    const w = this.walking
    this.walking = null
    if (!w) return
    if (w.live.isOpen) w.live.close()
    this.scrap(w.live)
  }

  private scrap(live: LiveStation): void {
    this.closed.add(live)
    queueMicrotask(() => this.flush())
  }

  private flush(): void {
    // (a set may lose what it is walked through by)
    for (const live of this.closed) {
      this.closed.delete(live)
      try {
        live.destroy()
      } catch (e) {
        console.error('city station', e)
      }
    }
  }

  private freeze(on: boolean): void {
    if (on === this.held) return
    this.held = on
    this.city.hold(on)
  }

  /** Keys while nothing of ours is open. */
  private readonly key = (e: KeyboardEvent): boolean => {
    const at = (NEAR_KEYS as readonly string[]).indexOf(e.code)
    if (at < 0 || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.hud || this.busy) return false
    const s = stationsAt(this.place)[at]
    if (!s || !this.city.look()?.free) return false
    this.open(s.id)
    return true
  }
}
