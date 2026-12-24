// The showcase: one city of any faction and tier on the host's own scene and camera, looked over by hand or flown over.
// The host makes the cities (`buildCity`) and draws the picture; `update(dt)` once a frame does the rest.
import type * as THREE from 'three'
import { clamp, FACTION_IDS, type FactionId } from '../../core/index.ts'
import { planFlight, makeShot, type FlightKind } from './flight.ts'
import { aimCamera, holdCamera, playFlight, seeAcross, type Flyover, type HeldCamera } from './flyover.ts'
import { attachInspect } from './inspect.ts'
import { OrbitRig } from './orbit.ts'
import { bothSites, siteForTier, type CitySite } from './site.ts'
import { toTier, type CityBuilder, type CityRequest, type ShowcaseCity, type ShowcaseTier } from './types.ts'

export interface CityShowcaseOptions {
  /** Anything a city's root can be added to. */
  scene: Pick<THREE.Object3D, 'add' | 'remove'>
  camera: THREE.PerspectiveCamera
  buildCity: CityBuilder
  faction?: FactionId
  tier?: ShowcaseTier
  seed?: number
  /** Where the city's middle goes. */
  origin?: Readonly<{ x: number; y: number; z: number }>
  /** Still views in place of flights, and no turning by itself. */
  reduceMotion?: boolean
  /** Told of a build that failed; the bar shows it too. */
  onError?: (error: unknown) => void
}

export interface ShowcaseState extends Readonly<CityRequest> {
  readonly mode: 'inspect' | FlightKind
  /** A city was asked for and is not there yet. */
  readonly loading: boolean
  readonly failed: boolean
  /** What the flight is passing now. */
  readonly label: string
}

/** Frames between asking for a city and building it, so the page can say so first: building may hold it up. */
const FRAMES = 2
/** Seconds the slider must rest before a city is built for it. */
const REST = 0.18
/** Seconds a city takes to grow or shrink when the slider moves. */
const RESIZE = 2.4

const same = (a: CityRequest, b: CityRequest): boolean => a.faction === b.faction && a.tier === b.tier && a.seed === b.seed

export class CityShowcaseController {
  private readonly o: CityShowcaseOptions
  private readonly origin: Readonly<{ x: number; y: number; z: number }>
  private readonly held: HeldCamera
  private readonly rig: OrbitRig
  private readonly shot = makeShot()
  private readonly listeners = new Set<(s: ShowcaseState) => void>()
  private readonly detach = new Set<() => void>()
  private city: ShowcaseCity | null = null
  /** What stands there, and what was asked for. */
  private has: CityRequest | null = null
  private want: CityRequest
  private frames = FRAMES
  private rest = 0
  private building = false
  private failed = false
  private flight: Flyover | null = null
  private mode: ShowcaseState['mode'] = 'inspect'
  private label = ''
  private aspect: number
  private dead = false

  constructor(options: CityShowcaseOptions) {
    this.o = options
    this.origin = options.origin ?? { x: 0, y: 0, z: 0 }
    this.want = { faction: options.faction ?? 'stone', tier: toTier(options.tier ?? 1), seed: Math.trunc(options.seed ?? 1) }
    this.held = holdCamera(options.camera)
    this.aspect = options.camera.aspect
    const site = siteForTier(this.want.tier)
    this.rig = new OrbitRig(site)
    this.rig.drifting = !options.reduceMotion
    this.rig.frame(site, options.camera.fov, this.aspect)
    this.rig.settle()
    seeAcross(options.camera, site.half)
  }

  get state(): ShowcaseState {
    return { ...this.want, mode: this.mode, loading: !this.ready, failed: this.failed, label: this.label }
  }

  /** The city on show, or null while there is none. */
  get current(): ShowcaseCity | null {
    return this.city
  }

  /** Whether `tour` and `levelUp` can start. */
  get ready(): boolean {
    return this.city !== null && this.has !== null && same(this.has, this.want)
  }

  /** Called with every change of `state`. Gives back a way to stop. */
  onChange(listener: (s: ShowcaseState) => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  setFaction(faction: FactionId): void {
    if (FACTION_IDS.includes(faction)) this.ask({ ...this.want, faction }, 0)
  }

  setTier(tier: number): void {
    this.ask({ ...this.want, tier: toTier(tier) }, REST)
  }

  setSeed(seed: number): void {
    if (Number.isFinite(seed)) this.ask({ ...this.want, seed: Math.trunc(seed) }, 0)
  }

  /** Build again after a failure. */
  retry(): void {
    if (this.failed) this.ask(this.want, 0, true)
  }

  /** The whole city in one flight. False if there is nothing to fly over yet. */
  tour(): boolean {
    if (!this.ready) return false
    this.fly('tour', this.site(this.want.tier))
    return true
  }

  /** Raise the city a tier while flying over it. False at the last tier, or with no city there. */
  levelUp(): boolean {
    if (!this.ready || this.want.tier === 5) return false
    const from = this.want.tier
    const to = toTier(from + 1)
    this.fly('level-up', bothSites(this.site(from), this.site(to)), (seconds) => {
      this.want = { ...this.want, tier: to }
      this.failed = false
      if (this.city?.growTo?.(to, seconds)) this.has = { ...this.want }
      else this.queue(0)
      this.tell()
    }, to)
    return true
  }

  /** End a flight where it was going. */
  skip(): void {
    this.flight?.skip()
  }

  /** Let an element turn, zoom and slide the view. Gives back a way to stop. */
  attach(surface: HTMLElement): () => void {
    const off = attachInspect(surface, {
      busy: () => this.flight !== null,
      tap: () => this.skip(),
      turn: (x, y) => this.rig.turn(x, y),
      zoom: (k) => this.rig.zoom(k),
      slide: (x, y) => this.rig.slide(x, y),
    })
    const stop = (): void => {
      off()
      this.detach.delete(stop)
    }
    this.detach.add(stop)
    return stop
  }

  update(dt: number): void {
    if (this.dead) return
    const step = clamp(dt, 0, 0.1)
    this.step(step)
    // A listener may have closed the showcase from in there.
    if (this.dead) return
    const { camera } = this.o
    if (camera.aspect !== this.aspect) {
      this.aspect = camera.aspect
      this.rig.frame(this.site(this.want.tier), camera.fov, this.aspect)
    }
    if (this.flight) this.flight.update(step)
    else aimCamera(camera, this.rig.update(step, this.shot), this.origin)
    if (!this.dead) this.city?.update?.(step, camera)
  }

  /** Takes the city down and gives the camera back as it was. */
  dispose(): void {
    if (this.dead) return
    this.dead = true
    this.flight?.dispose()
    this.flight = null
    for (const off of [...this.detach]) off()
    this.listeners.clear()
    this.drop()
    this.held.restore()
  }

  private site(tier: ShowcaseTier): CitySite {
    return this.city?.siteOf?.(tier) ?? siteForTier(tier)
  }

  private tell(): void {
    const s = this.state
    for (const f of [...this.listeners]) f(s)
  }

  private queue(rest: number): void {
    this.frames = FRAMES
    this.rest = rest
  }

  private ask(want: CityRequest, rest: number, again = false): void {
    if (this.dead || (!again && same(want, this.want))) return
    // The flight was planned for another city.
    this.stopFlight()
    this.want = { ...want }
    this.failed = false
    this.queue(rest)
    this.tell()
  }

  private stopFlight(): void {
    const f = this.flight
    if (!f) return
    this.flight = null
    f.dispose()
    this.mode = 'inspect'
    this.label = ''
  }

  private fly(kind: FlightKind, site: CitySite, onGrow?: (seconds: number) => void, tier = this.want.tier): void {
    this.stopFlight()
    const { camera } = this.o
    const flight = planFlight({
      kind, site, tier, faction: this.want.faction, seed: this.want.seed, fov: camera.fov, aspect: camera.aspect, stills: this.o.reduceMotion,
    })
    seeAcross(camera, site.half)
    this.mode = kind
    this.label = ''
    const fly = playFlight({
      camera, flight, site, origin: this.origin, restore: false, easeIn: this.o.reduceMotion ? 0 : 1.4, onGrow,
      onBeat: (label) => {
        this.label = label
        this.tell()
      },
      onEnd: () => {
        // Stopped from in here: another flight or city is on its way.
        if (this.flight !== fly) return
        this.flight = null
        this.mode = 'inspect'
        this.label = ''
        this.rig.startFrom(flight.at(flight.duration, this.shot))
        this.rig.frame(this.site(this.want.tier), camera.fov, camera.aspect, false)
        this.rig.drifting = !this.o.reduceMotion
        this.tell()
      },
    })
    this.flight = fly
    this.tell()
  }

  /** Bring what stands there closer to what was asked for. */
  private step(dt: number): void {
    if (this.building || this.failed || this.ready) return
    this.frames--
    this.rest -= dt
    if (this.frames > 0 || this.rest > 0) return
    const want = this.want
    const kin = this.has?.faction === want.faction
    if (this.city && kin && this.has?.seed === want.seed && this.city.growTo?.(want.tier, RESIZE)) {
      this.arrived(want)
      return
    }
    // Two factions share nothing, and a phone should not hold both. The same faction's paint is kept by its next city.
    if (!kin) this.drop()
    this.building = true
    let made: ShowcaseCity | Promise<ShowcaseCity>
    try {
      made = this.o.buildCity({ ...want })
    } catch (e) {
      this.broke(e)
      return
    }
    if (!(made instanceof Promise)) this.place(made, want)
    else made.then((c) => this.place(c, want), (e: unknown) => this.broke(e))
  }

  private place(city: ShowcaseCity, made: CityRequest): void {
    this.building = false
    // Closed, or something else was asked for while this one was on its way.
    if (this.dead || !same(made, this.want)) {
      city.dispose()
      if (!this.dead) this.queue(0)
      return
    }
    this.drop()
    this.city = city
    city.root.position.set(this.origin.x, this.origin.y, this.origin.z)
    this.o.scene.add(city.root)
    this.arrived(made)
  }

  private arrived(made: CityRequest): void {
    this.has = { ...made }
    const { camera } = this.o
    const site = this.site(made.tier)
    seeAcross(camera, site.half)
    if (!this.flight) this.rig.frame(site, camera.fov, camera.aspect)
    this.tell()
  }

  private broke(e: unknown): void {
    this.building = false
    if (this.dead) return
    this.failed = true
    this.o.onError?.(e)
    this.tell()
  }

  private drop(): void {
    const c = this.city
    this.city = null
    this.has = null
    if (!c) return
    this.o.scene.remove(c.root)
    c.dispose()
  }
}
