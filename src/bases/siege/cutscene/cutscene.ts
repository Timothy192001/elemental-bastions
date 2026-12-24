// Plays the walk-up: moves the hero, the ranks, the camera and the page, and hands the hero over at the end. The game
// goes on posing and drawing the hero; the ranks are the game's own crowd, their banners its squad banners.
import * as THREE from 'three'
import type { ElementId } from '../../../game/elements.ts'
import { gaitClip, gaitCycles } from '../../../game/army.ts'
import type { Crowd } from '../../../game/crowd.ts'
import type { Mood } from '../../../game/score.ts'
import { SquadBanners } from '../../../game/squad-banner-visuals.ts'
import { SQUAD_BANNER, streamBack } from '../../../game/squad-banners.ts'
import type { BattleEvent } from '../../../game/voice-lines.ts'
import { FACTION_COLORS, toElement, type FactionId } from '../../core/index.ts'
import { showOverlay, type Overlay } from './overlay.ts'
import { WALK_UP, armySpots, hasBanner, marchLeft, marchSpeed, shotAt, shotShare, walkUpShots, walkUpTimes, wayTo, type Ground, type ShotId, type SiegeStage, type Times } from './plan.ts'

/** The soundtrack with its war drums and all the others in (audio/soundtrack-score.ts `DRUMS`). */
export const WAR_DRUMS: Mood = { tension: 0.9, state: 'even' }

/** The hero as the game holds them (its `Fighter` fits). */
export interface CutsceneHero extends Ground {
  yaw: number
  mv: { vx: number; vz: number }
  /** the ring at their feet and the bar over their head: hidden in the pictures */
  figure?: { ring?: THREE.Object3D | null; barGroup?: THREE.Object3D }
}

export interface CutsceneOptions {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  crowd: Pick<Crowd, 'prepare' | 'clipLengths' | 'add'>
  hero: CutsceneHero
  /** the attackers: whose armour and colours the army wears */
  faction: FactionId
  baseName: string
  stage: SiegeStage
  /** the ground's height under a point (`surfaceAt`) */
  ground: (x: number, z: number) => number
  /** soldiers in ranks behind the hero, or the spots where they stand at the end; default 30 */
  army?: number | readonly Ground[]
  /** seconds in all, 6-10 (`WALK_UP.time`) */
  seconds?: number
  audio?: { event(kind: BattleEvent): void }
  music?: { setMood(mood: Mood): void }
  /** the shots are cuts between still pictures */
  reduceMotion?: boolean
  /** where the game's own camera is when the hero stands at `stage.hero` facing the gate: the last shot ends there */
  gameCamera?: (eye: THREE.Vector3, look: THREE.Vector3) => void
  /** once: the player has the hero now */
  onEnd: (skipped: boolean) => void
  /** (tests) */
  overlay?: typeof showOverlay
}

const EYE = new THREE.Vector3()
const LOOK = new THREE.Vector3()
const END_EYE = new THREE.Vector3()
const END_LOOK = new THREE.Vector3()
/** the camera keeps this far over the ground (m) */
const CLEAR = 0.45

export class SiegeCutscene {
  /** The army's baked figures are there; before that the walk-up plays without them. */
  readonly ready: Promise<boolean>
  readonly times: Times
  /** seconds into it */
  t = 0
  private readonly o: CutsceneOptions
  private readonly way: ReturnType<typeof wayTo>
  private readonly shots: ReturnType<typeof walkUpShots>
  private readonly spots: readonly Ground[]
  private readonly element: ElementId
  private readonly banners: SquadBanners
  private readonly page: Overlay
  private readonly fov: number
  private stride = 0
  private skippable = false
  private walls = false
  private over = false

  constructor(o: CutsceneOptions) {
    this.o = o
    this.times = walkUpTimes(o.seconds)
    this.way = wayTo(o.stage)
    this.shots = walkUpShots(o.stage)
    this.spots = typeof o.army === 'object' ? o.army : armySpots(o.stage, o.army ?? 30)
    this.element = toElement(o.faction)
    this.ready = o.crowd.prepare(this.element)
    this.banners = new SquadBanners(o.scene)
    this.fov = o.camera.fov
    this.page = (o.overlay ?? showOverlay)(`Siege of ${o.baseName}`, () => this.skip(), !!o.reduceMotion)
    o.audio?.event('drums')
    o.music?.setMood(WAR_DRUMS)
    this.place()
    this.film()
  }

  get active(): boolean {
    return !this.over
  }

  get shot(): ShotId {
    return shotAt(this.t, this.times)
  }

  /** Seconds left of the hero's ready stance and what is before it: `FightClock.count` for `CharacterFlair.frame`. */
  get count(): number {
    return this.over ? 0 : Math.max(0, this.times.at.behind - this.t)
  }

  /** Once a frame, before the hero is posed. */
  update(dt: number): void {
    if (this.over || !(dt > 0)) return
    this.t = Math.min(this.times.total, this.t + dt)
    const { t, times } = this
    if (!this.skippable && t >= WALK_UP.skipAfter) {
      this.skippable = true
      this.page.canSkip()
    }
    if (!this.walls && t >= times.at.walls) {
      this.walls = true
      this.o.audio?.event('horn')
    }
    this.page.title(t >= times.at.walls - WALK_UP.title && t < times.at.stance)
    if (t >= times.total) return this.finish(false)
    const dur = this.o.crowd.clipLengths(this.element)
    if (dur) this.stride += gaitCycles(marchSpeed(t, times), dt, dur)
    this.place()
    this.film()
  }

  /** Draws the army: once a frame between `crowd.begin` and `crowd.end`. */
  draw(): void {
    if (this.over) return
    const { crowd, ground, faction } = this.o
    this.marks(false)
    const dur = crowd.clipLengths(this.element)
    this.banners.begin()
    if (dur) {
      const speed = marchSpeed(this.t, this.times)
      const left = marchLeft(this.t, this.times)
      const walks = speed > 0.6
      const clip = walks ? gaitClip(speed) : 'idle'
      const color = FACTION_COLORS[faction].main
      for (let i = 0; i < this.spots.length; i++) {
        const x = this.spots[i].x - this.way.x * left
        const z = this.spots[i].z - this.way.z * left
        const y = ground(x, z)
        const own = (i * 0.6180339) % 1
        // (nearly in step: a drilled army, not one figure copied)
        const time = walks ? ((this.stride + own * 0.16) % 1) * dur[clip] : this.t + own * 3
        crowd.add(this.element, x, y, z, this.way.yaw, 1, clip, time, 0, 0, 0, 0, own)
        if (hasBanner(i)) this.banners.add(x, y, z, this.way.yaw, 1, i < WALK_UP.ranks.files * 2 ? SQUAD_BANNER.officerPole : SQUAD_BANNER.pole, color, streamBack(speed))
      }
    }
    this.banners.end(this.t)
  }

  /** To the end at once. Nothing in its first second (a tap left over from the menu is no answer). */
  skip(): void {
    if (this.skippable) this.finish(true)
  }

  /** Take it down without handing over (the match was left). */
  dispose(): void {
    if (this.over) return
    this.over = true
    this.page.remove()
    for (const m of [this.banners.poles, this.banners.flags]) {
      m.removeFromParent()
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
    this.lens(this.fov)
    this.marks(true)
  }

  private finish(skipped: boolean): void {
    if (this.over) return
    this.t = this.times.total
    this.place()
    this.film()
    this.dispose()
    this.o.onEnd(skipped)
  }

  private marks(on: boolean): void {
    const f = this.o.hero.figure
    if (f?.ring) f.ring.visible = on
    if (f?.barGroup) f.barGroup.visible = on
  }

  /** The hero on the way. */
  private place(): void {
    const { hero, stage } = this.o
    const left = marchLeft(this.t, this.times)
    const speed = marchSpeed(this.t, this.times)
    hero.x = stage.hero.x - this.way.x * left
    hero.z = stage.hero.z - this.way.z * left
    hero.yaw = this.way.yaw
    hero.mv.vx = this.way.x * speed
    hero.mv.vz = this.way.z * speed
  }

  private film(): void {
    const { camera, ground, reduceMotion } = this.o
    const { at, total } = this.times
    const id = this.shot
    let fov: number = WALK_UP.fov
    if (id === 'behind') {
      this.gameCamera()
      const k = reduceMotion ? 1 : shotShare(this.t, at.behind, total)
      this.world('hero', -10.5, 4.4, 0, EYE).lerp(END_EYE, k)
      this.world('hero', 6, 1.8, 0, LOOK).lerp(END_LOOK, k)
      fov += (this.fov - fov) * k
    } else {
      const s = this.shots[id]
      const end = id === 'march' ? at.banners : id === 'banners' ? at.walls : id === 'walls' ? at.stance : at.behind
      const k = shotShare(this.t, at[id], end, reduceMotion)
      s.eye.getPoint(k, EYE)
      this.world(s.from, EYE.x, EYE.y, EYE.z, EYE)
      s.look.getPoint(k, LOOK)
      this.world(s.from, LOOK.x, LOOK.y, LOOK.z, LOOK)
      EYE.y = Math.max(EYE.y, ground(EYE.x, EYE.z) + CLEAR)
    }
    this.lens(fov)
    camera.position.copy(EYE)
    camera.lookAt(LOOK)
    camera.updateMatrixWorld()
  }

  /** The game's own camera at the hand-over, into END_EYE and END_LOOK. */
  private gameCamera(): void {
    if (this.o.gameCamera) return this.o.gameCamera(END_EYE, END_LOOK)
    const { back, up, look } = WALK_UP.camera
    this.world('hero', -back, up, 0, END_EYE)
    this.world('hero', 0, look, 0, END_LOOK)
  }

  /** A point of the march's frame in the world. */
  private world(from: 'hero' | 'gate', along: number, up: number, side: number, out: THREE.Vector3): THREE.Vector3 {
    const o = from === 'hero' ? this.o.hero : this.o.stage.gate
    const { x, z } = this.way
    return out.set(o.x + x * along - z * side, this.o.ground(o.x, o.z) + up, o.z + z * along + x * side)
  }

  private lens(fov: number): void {
    const { camera } = this.o
    if (camera.fov === fov) return
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
}
