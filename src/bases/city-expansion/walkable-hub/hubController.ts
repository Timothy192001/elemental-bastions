// The home city on foot: the hero, the camera behind them, the stations they walk up to and the panels those open.
// One `update(dt)` a frame; everything else happens through the callbacks. See README.md.
import * as THREE from 'three'
import type { MotionStage } from '../../../game/motion-stage.ts'
import type { FactionId } from '../../core/index.ts'
import { type BaseHero, type HeroCustomization, createBaseHero } from '../../hero/index.ts'
import { FollowCamera } from './followCamera.ts'
import { HubGround, type HubSurface } from './ground.ts'
import { HubControls } from './hubControls.ts'
import { HubDressing } from './hubDressing.ts'
import { HUB_PACE, type HubInput, HubWalker } from './hubWalker.ts'
import { ProximityTriggers, type TriggerEvent } from './proximityTriggers.ts'
import { type HubSite, type StationSpot, matchCitySite } from './site.ts'
import { STATIONS, type StationId } from './stations.ts'
import { type PanelContent, WalkupPrompts, promptPlace } from './walkupPrompts.ts'

export interface HubStep {
  /** where the foot comes down (world) */
  x: number
  y: number
  z: number
  surface: HubSurface
  pace: 'walk' | 'run' | 'sprint' | 'land'
  side: 'left' | 'right'
}

export interface WalkableHubOptions {
  scene: THREE.Scene
  /** moved every frame; its lens is left alone */
  camera: THREE.PerspectiveCamera
  /** the positioned element over the picture: hands are read from it, prompts and panels are put in it */
  element: HTMLElement
  faction: FactionId
  /** another city than the one the game's world draws */
  site?: HubSite
  /** the hero's chosen colours (a save's) */
  customization?: Partial<HeroCustomization> | null
  /** the running game's motion stage: the hero then shares its clips */
  stage?: Pick<MotionStage, 'body' | 'posed'>
  /** a button of a station's panel was pressed. The panel stays open unless the host calls `close()` or `suspend()`. */
  onAction(station: StationId, action: string): void
  onOpen?(station: StationId): void
  /** `left`: walked away; `hand`: Esc, Close or the host */
  onClose?(station: StationId, by: 'left' | 'hand'): void
  /** a panel of the host's own for a station: fill `body`, give back how to clean up. Null: the plain buttons. */
  panel?(station: StationId): PanelContent | null
  /** one line on top of a panel: the city's gold, a queue, what is new */
  status?(station: StationId): string | null
  onStep?(step: HubStep): void
  onJump?(kind: 'jump' | 'boost' | 'flip'): void
  /** false: the city draws its own war gate */
  gate?: boolean
  /** a click captures the mouse (default: drag to look) */
  captureMouse?: boolean
  /** ease the camera behind the run (default: on a touch screen only) */
  follow?: 'off' | 'gentle' | 'strong'
}

/** metres from one footfall to the next, standing start to full sprint */
const STRIDE = { from: 0.7, to: 1.3 }
const STILL: HubInput = { moveX: 0, moveY: 0, sprint: false, jump: false }
/** a walk by itself gives up after this long without getting nearer (s) */
const STUCK = 1.2

export class WalkableHub {
  readonly site: HubSite
  readonly walker: HubWalker
  readonly view: FollowCamera
  readonly triggers: ProximityTriggers
  /** true once the hero stands in the city; false if their files could not be had (`loadHero()` tries again) */
  readonly ready: Promise<boolean>
  hero: BaseHero | null = null
  private readonly o: WalkableHubOptions
  private readonly ground: HubGround
  private readonly controls: HubControls
  private readonly prompts: WalkupPrompts
  private readonly dressing: HubDressing
  private readonly at = new THREE.Vector3()
  private route: { points: readonly (readonly [number, number])[]; i: number; best: number; since: number } | null = null
  private tapped = false
  private resting = false
  private gone = false
  private stepAt = 0
  private foot = false

  constructor(o: WalkableHubOptions) {
    this.o = o
    const site = o.site ?? matchCitySite(o.faction)
    this.site = site
    this.ground = new HubGround(site.solids, site.decks)
    this.walker = new HubWalker(this.ground, site.spawn)
    this.view = new FollowCamera(this.ground, site.spawn.yaw)
    this.triggers = new ProximityTriggers(site.spots)
    this.dressing = new HubDressing(site, { gate: o.gate })
    o.scene.add(this.dressing.root)
    this.controls = new HubControls(o.element, o.captureMouse ?? false)
    this.prompts = new WalkupPrompts(o.element, site.faction, {
      onUse: () => (this.tapped = true),
      onClose: () => this.close(),
      onAction: (a) => {
        const open = this.triggers.open
        if (open) o.onAction(open.station, a.id)
      },
    })
    this.frame(0)
    this.ready = this.loadHero()
  }

  /** The station whose panel is open. */
  get open(): StationId | null {
    return this.triggers.open?.station ?? null
  }

  /** The station whose prompt is up. */
  get near(): StationId | null {
    return this.triggers.near?.station ?? null
  }

  get suspended(): boolean {
    return this.resting
  }

  /** Fetches the hero (the constructor does). Give it another go when `ready` came back false. */
  async loadHero(): Promise<boolean> {
    if (this.hero) return true
    const hero = await createBaseHero(this.site.faction, this.o.customization, { stage: this.o.stage })
    if (!hero) return false
    if (this.gone || this.hero) {
      hero.dispose()
      return this.hero !== null
    }
    this.hero = hero
    // the feet are planted on the stairs as on the street
    hero.state.groundAt = (x, z) => this.site.floorY + this.ground.heightAt(x, z, this.walker.base)
    this.stand()
    this.o.scene.add(hero.root)
    return true
  }

  /** Once a frame, before the scene is drawn. */
  update(dt: number): void {
    if (this.gone || !(dt > 0)) return
    const hands = this.controls.read(dt)
    const w = this.walker
    const use = hands.use || this.tapped
    this.tapped = false
    const pushed = Math.hypot(hands.moveX, hands.moveY) > 0.25 || hands.jump
    if (pushed) this.route = null
    w.update(dt, this.resting ? STILL : hands, this.view.yaw, this.resting ? null : this.heading(dt))
    this.steps()

    if (!this.resting) {
      if (this.triggers.open) {
        if (hands.close) this.close()
        else if (hands.choose) this.prompts.choose()
        else if (hands.step) this.prompts.step(hands.step)
      }
      for (const e of this.triggers.update({ x: w.x, y: w.feet, z: w.z, use: use && !this.triggers.open, passing: this.route !== null })) this.heard(e)
    }
    this.controls.panel = this.triggers.open !== null
    this.frame(dt, hands)
    this.dressing.update(dt, this.resting ? null : (this.triggers.near?.key ?? null))
    this.prompt()
    if (this.hero) {
      this.stand()
      w.fill(this.hero.state, this.view.yaw, this.site.floorY)
      this.hero.update(dt)
    }
  }

  /** Shuts the open panel, as Esc does. */
  close(): void {
    const e = this.triggers.close()
    if (e) this.heard(e)
  }

  /** The host shows a screen of its own (a shop, the arena's queue): hands off, prompts away, the city stays drawn. */
  suspend(): void {
    if (this.resting) return
    this.close()
    this.route = null
    this.resting = true
    this.controls.enable(false)
    this.prompts.show(null)
  }

  resume(): void {
    if (!this.resting || this.gone) return
    this.resting = false
    this.controls.enable(true)
  }

  /** Writes the open panel's status line anew (gold was spent). */
  refresh(): void {
    const s = this.triggers.open?.station
    if (s) this.prompts.status(this.o.status?.(s) ?? null)
  }

  /** Puts the hero down at a station, or at the spawn (back from a battle through the war gate, say). */
  placeAt(where: StationId | 'spawn'): void {
    const s = this.site.spots.find((p) => p.station === where)
    const to = s ?? { ...this.site.spawn, y: 0 }
    const e = this.triggers.moved()
    if (e) this.heard(e)
    this.route = null
    // (coming from a station one looks back into the city)
    const yaw = s ? s.yaw + Math.PI : to.yaw
    this.walker.place(to.x, to.z, to.y, yaw)
    this.view.reset(yaw)
    this.frame(0)
  }

  dispose(): void {
    if (this.gone) return
    this.close()
    this.gone = true
    this.controls.dispose()
    this.prompts.dispose()
    this.dressing.dispose()
    this.hero?.dispose()
    this.hero = null
  }

  // ---------- inside ----------

  private heard(e: TriggerEvent): void {
    if (e.kind === 'open') {
      const id = e.spot.station
      // a captured mouse could not press anything
      if (document.pointerLockElement) document.exitPointerLock()
      this.prompts.open(STATIONS[id], this.o.status?.(id) ?? null, this.o.panel?.(id) ?? null)
      this.o.onOpen?.(id)
    } else if (e.kind === 'close') {
      this.prompts.close()
      this.controls.panel = false
      this.o.onClose?.(e.spot.station, e.by)
    } else if (e.kind === 'route' && e.spot.route) this.route = { points: e.spot.route, i: 0, best: Infinity, since: 0 }
  }

  /** The way a walk by itself goes now (world, at most 1 long); null: the stick's. */
  private heading(dt: number): [number, number] | null {
    const r = this.route
    if (!r) return null
    const [x, z] = r.points[r.i]
    const dx = x - this.walker.x
    const dz = z - this.walker.z
    const d = Math.hypot(dx, dz)
    if (d < 0.35) {
      r.i++
      r.best = Infinity
      if (r.i >= r.points.length) {
        this.route = null
        return null
      }
      return this.heading(0)
    }
    r.since = d < r.best - 0.05 ? 0 : r.since + dt
    if (d < r.best - 0.05) r.best = d
    if (r.since > STUCK) {
      this.route = null
      return null
    }
    const last = r.i === r.points.length - 1
    const k = (last ? Math.min(1, d) : 1) / d
    return [dx * k, dz * k]
  }

  private frame(dt: number, hands: { lookX: number; lookY: number; wheel: number } | null = null): void {
    const w = this.walker
    const { vx, vz } = w.mv
    const c = this.view.update(dt, {
      x: w.x, z: w.z, base: w.base, lift: w.mv.y, speed: w.speed, runYaw: Math.atan2(vx, vz),
      lookX: hands?.lookX ?? 0, lookY: hands?.lookY ?? 0, wheel: hands?.wheel ?? 0,
      assist: this.route ? 'strong' : (this.o.follow ?? (this.controls?.device === 'touch' ? 'gentle' : 'off')),
      aside: this.triggers.open !== null && this.o.camera.aspect > 1,
    })
    const { camera } = this.o
    const y = this.site.floorY
    camera.position.set(c.x, y + c.y, c.z)
    camera.lookAt(c.aimX, y + c.aimY, c.aimZ)
    camera.updateMatrixWorld()
  }

  private prompt(): void {
    const s: StationSpot | null = this.triggers.near
    if (this.resting || !s || this.triggers.open || this.route) {
      this.prompts.show(null)
      return
    }
    const p = this.at.set(s.prompt.x, this.site.floorY + s.prompt.y, s.prompt.z).applyMatrix4(this.o.camera.matrixWorldInverse)
    const ahead = p.z < -0.05
    p.applyMatrix4(this.o.camera.projectionMatrix)
    const { element } = this.o
    const info = STATIONS[s.station]
    this.prompts.show({ ...promptPlace(p.x, p.y, ahead, element.clientWidth, element.clientHeight), key: this.controls.useName, name: info.name, verb: s.verb ?? info.verb })
  }

  /** The hero's feet where the walker's are. */
  private stand(): void {
    const w = this.walker
    this.hero?.root.position.set(w.x, this.site.floorY + w.feet, w.z)
    if (this.hero) this.hero.root.rotation.y = w.yaw
  }

  private steps(): void {
    const w = this.walker
    const { moves } = w
    if (moves.jumped) this.o.onJump?.('jump')
    if (moves.boosted) this.o.onJump?.('boost')
    if (moves.flipped) this.o.onJump?.('flip')
    if (moves.landed > 0) {
      this.stepAt = w.way
      this.fall('land')
      return
    }
    const k = Math.min(1, w.speed / HUB_PACE.sprint)
    if (!w.mv.grounded || w.way - this.stepAt < STRIDE.from + (STRIDE.to - STRIDE.from) * k) return
    this.stepAt = w.way
    this.fall(w.speed > (HUB_PACE.walk + HUB_PACE.sprint) / 2 ? 'sprint' : w.speed > HUB_PACE.walk * 0.6 ? 'run' : 'walk')
  }

  private fall(pace: HubStep['pace']): void {
    if (!this.o.onStep) return
    const w = this.walker
    this.foot = !this.foot
    this.o.onStep({
      x: w.x, y: this.site.floorY + w.feet, z: w.z, pace, side: this.foot ? 'left' : 'right',
      surface: this.ground.surfaceAt(w.x, w.z, w.feet) ?? this.site.surfaceAt(w.x, w.z),
    })
  }
}

/** Opens the home city on foot. The hero comes in as soon as their files are there (`hub.ready`). */
export function createWalkableHub(options: WalkableHubOptions): WalkableHub {
  return new WalkableHub(options)
}
