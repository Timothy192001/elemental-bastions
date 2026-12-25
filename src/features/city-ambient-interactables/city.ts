// The things in the walkable city, and the hero who uses them. The city hands out neither its scene, its walker nor its
// hero, so all three are met where they are moved, on the prototypes; for anybody else the wraps only pass on. Prompts are
// the city's own button, so E, a tap and the controller's button serve, and nothing new lies on the screen.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, buildShapes, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import type { MotionBody } from '../../game/motion-body.ts'
import { makePose, mixPose } from '../../game/motion-pose.ts'
import { DOING, Doing, passed } from './doing.ts'
import { SOLIDS, ZONE, pointsOf, standFor, type Kind, type Points } from './places.ts'
import { poseReach, poseSit } from './poses.ts'
import { AmbientScene } from './scene.ts'
import { AmbientSound } from './sound.ts'

export interface CityHost {
  /** the walkable city is on the screen */
  here(): boolean
  reduceMotion(): boolean
}

type View = 'outpost' | 'city' | 'defend'
/** Which yard the city shows; null when this is no city (the wardrobe's room). */
export function viewOf(scene: THREE.Object3D | null): View | null {
  let is = false
  let view: View = 'outpost'
  if (scene) for (const o of scene.children) {
    if (o.name === 'outpost') is = true
    else if ((o.name === 'city' || o.name === 'defend') && o.visible) view = o.name
  }
  return is ? view : null
}

const SHAPES = buildShapes(SOLIDS)
const isMine = (p: InteractionPoint): boolean => p.zoneId.startsWith(ZONE)
const FIG = makePose()

export class CityAmbience {
  scene: AmbientScene | null = null
  sound: AmbientSound | null = null
  doing: Doing | null = null
  private points: Points | null = null
  private hero: BaseHero | null = null
  private walker: BaseWalker | null = null
  private failed: BaseHero | null = null
  /** s on the bench, for the breath */
  private still = 0
  /** they are down on the bench */
  private sat = false
  private unpose: (() => void) | null = null
  private readonly input: WalkerInput = noInput()
  private readonly local: [number, number, number] = [0, 0, 0]
  private readonly host: CityHost
  private readonly undo: (() => void)[] = []

  constructor(host: CityHost) {
    this.host = host
    const me = this
    this.wrap(BaseWalker.prototype, 'update', (was) => function (this: BaseWalker, dt: number, input: WalkerInput) {
      if (me.host.here()) me.walks(this)
      if (this !== me.walker || !me.doing) return was.call(this, dt, input)
      const { doing } = me
      const mine = Object.assign(me.input, input)
      if (!doing.seated) mine.interact = false
      const before = doing.t
      doing.steer(dt, this.state, mine, this.orbit.yaw)
      was.call(this, dt, mine)
      doing.settle(dt, this.state)
      if (me.doing === doing) me.goes(doing, before, dt)
    })
    this.wrap(BaseWalker.prototype, 'setColliders', (was) => function (this: BaseWalker, list) {
      // (first in the row: others look for their own at its end)
      if (!me.at(this)) return was.call(this, list)
      was.call(this, [...SOLIDS, ...list])
      // (the very same ones, to be found again when they go)
      this['shapes'].splice(0, SHAPES.length, ...SHAPES)
    })
    this.wrap(Interactions.prototype, 'setPoints', (was) => function (this: Interactions, list: readonly InteractionPoint[]) {
      was.call(this, me.at(this) ? [...list.filter((p) => !isMine(p)), ...me.offers()] : list)
    })
    this.wrap(Interactions.prototype, 'tap', (was) => function (this: Interactions) {
      const { prompt } = this
      if (!me.at(this) || !prompt || !isMine(prompt)) return was.call(this)
      me.use(prompt.zoneId)
      return true
    })
    this.wrap(BaseHero.prototype, 'update', (was) => function (this: BaseHero, dt: number, level?: number) {
      if (me.host.here()) me.poses(this, dt)
      was.call(this, dt, level)
    })
    this.wrap(BaseHero.prototype, 'dispose', (was) => function (this: BaseHero) {
      if (this === me.failed) me.failed = null
      if (this === me.hero) me.leave()
      was.call(this)
    })
  }

  private wrap<T extends object, K extends keyof T>(proto: T, name: K, by: (was: T[K]) => T[K]): void {
    const was = proto[name]
    const mine = by(was)
    proto[name] = mine
    // (somebody may have wrapped it again after us: theirs stays, and ours only passes on)
    this.undo.push(() => {
      if (proto[name] === mine) proto[name] = was
    })
  }

  private at(who: BaseWalker | Interactions): boolean {
    return !!this.scene && !!this.walker && (who === this.walker || who === this.walker.interactions)
  }

  private walks(w: BaseWalker): void {
    if (w === this.walker) return
    this.part()
    this.walker = w
    this.join()
  }

  /** The walker finds the things in its way, whatever it has been told before. */
  private join(): void {
    const { walker } = this
    if (!walker || !this.scene) return
    walker['shapes'] = [...SHAPES, ...walker['shapes'].filter((s) => !SHAPES.includes(s))]
    this.offer()
  }

  private part(): void {
    const { walker } = this
    if (!walker) return
    this.walker = null
    walker['shapes'] = walker['shapes'].filter((s) => !SHAPES.includes(s))
    walker.interactions.setPoints(walker.interactions['points'].filter((p) => !isMine(p)))
  }

  /** What can be done now. */
  private offers(): InteractionPoint[] {
    const { points, doing, scene } = this
    if (!points || !scene) return []
    if (doing) return doing.seated ? [points.rise] : []
    return [points.bell, points.bird, points.sit, ...points.braziers.filter((_, i) => !scene.lit[i])]
  }

  private offer(): void {
    this.walker?.interactions.setPoints(this.walker.interactions['points'])
  }

  /** The prompt of one of the things was pressed. */
  private use(zone: string): void {
    const { walker, doing, scene, sound } = this
    if (!walker || !scene) return
    if (doing) {
      if (doing.seated) this.rise(doing)
      return
    }
    const [kind, n] = zone.slice(ZONE.length).split('-') as [Kind, string | undefined]
    const i = Number(n ?? 0)
    if (kind === 'brazier' && scene.lit[i]) return
    sound?.ready()
    this.doing = new Doing(kind, i, standFor(kind, i, walker.state.x, walker.state.z))
    this.still = 0
    this.offer()
  }

  private rise(doing: Doing): void {
    this.sat = false
    doing.stop()
    this.sound?.cue('rise')
    this.offer()
  }

  /** What a step of it sets off. */
  private goes(doing: Doing, was: number, dt: number): void {
    const { scene, sound } = this
    if (!scene || !sound) return
    const { kind, t } = doing
    if (doing.over) {
      this.doing = null
      return this.offer()
    }
    if (doing.phase === 'leave') {
      // (they walked off the bench without the button)
      if (this.sat) this.rise(doing)
      return
    }
    if (doing.phase !== 'do') return
    const at = (s: number): boolean => passed(was, t, s)
    if (kind === 'bell') {
      DOING.strikes.forEach((s, n) => {
        if (at(s - 0.3)) sound.cue('rope')
        if (!at(s)) return
        scene.strike(n === 0)
        sound.cue('bell')
      })
    } else if (kind === 'brazier') {
      if (at(DOING.catches - 0.28)) {
        scene.flint(doing.index)
        sound.cue('flint')
      }
      if (at(DOING.catches)) {
        const last = scene.light(doing.index)
        sound.cue('catch')
        if (last) sound.cue('all-lit')
      }
    } else if (kind === 'bird') {
      if (at(DOING.strokes[1]) || at(DOING.seconds.bird - 0.4)) sound.cue('bird')
      if (at(DOING.seconds.bird - 0.4)) scene.please()
    } else {
      if (!this.sat) this.offer()
      this.sat = true
      if (at(DOING.seconds.bench * 0.8)) sound.cue('sit')
      this.still += dt
    }
  }

  /** A hero is posed. Never throws: this runs inside the city's own frame. */
  private poses(h: BaseHero, dt: number): void {
    const parent = h.root.parent
    const view = viewOf(parent)
    if (h !== this.hero) {
      if (h === this.failed || !parent || !view) return
      this.leave()
      try {
        this.hero = h
        this.enter(parent, h.look.faction)
        this.lead(h)
      } catch (e) {
        console.error('city-ambient-interactables', e)
        this.leave()
        this.failed = h
        return
      }
    }
    const { scene, doing } = this
    if (!view || !scene) return
    // (the yard that is defended is a battlefield, and its walker knows of none of this)
    scene.group.visible = view !== 'defend'
    if (view === 'defend') {
      if (doing) {
        this.doing = null
        this.sat = false
        this.offer()
      }
      return
    }
    // the eyes are on the thing, not where the camera looks
    if (doing) h.state.lookYaw *= 1 - doing.weight
    const { fog } = parent as THREE.Scene
    const t = doing?.phase === 'do' ? doing.t : null
    scene.update(dt, h.root.position, fog instanceof THREE.FogExp2 ? fog.density : 0, doing?.kind === 'bell' ? t : null, doing?.kind === 'bird' ? t : null)
  }

  private enter(parent: THREE.Object3D, faction: FactionId): void {
    this.scene = new AmbientScene(faction, this.host.reduceMotion())
    this.sound = new AmbientSound(faction)
    this.points = pointsOf(faction)
    parent.add(this.scene.group)
    this.join()
  }

  /** This one hero's body goes along: over what the library and the stances have written, before the boots are set down. */
  private lead(h: BaseHero): void {
    const { stance } = h
    const had = Object.hasOwn(stance, 'update')
    const own = stance.update
    const mine = (stance.update = (dt: number, body: MotionBody, busy: boolean): boolean => {
      const changed = own.call(stance, dt, body, busy)
      return this.lay(h, body) || changed
    })
    this.unpose = () => {
      if (stance.update !== mine) return
      if (had) stance.update = own
      else delete (stance as { update?: unknown }).update
    }
  }

  private lay(h: BaseHero, body: MotionBody): boolean {
    const { doing, scene, local } = this
    if (!doing || !scene || h !== this.hero || doing.weight <= 0) return false
    const { pose } = body.graph
    const { kind, t, weight } = doing
    if (kind === 'bench') poseSit(FIG, pose, body.rest, t, this.still)
    else {
      const [x, y, z] = scene.hand(kind, doing.index, t, doing.spot)
      const { position: p, rotation } = h.root
      const [sin, cos] = [Math.sin(rotation.y), Math.cos(rotation.y)]
      local[0] = (x - p.x) * cos - (z - p.z) * sin
      local[1] = y - p.y
      local[2] = (x - p.x) * sin + (z - p.z) * cos
      poseReach(FIG, pose, body.rest, kind, t, local)
    }
    body.write(mixPose(FIG, pose, FIG, weight))
    return true
  }

  leave(): void {
    this.part()
    this.unpose?.()
    this.scene?.dispose()
    this.sound?.dispose()
    this.scene = this.sound = this.doing = this.points = this.hero = this.unpose = null
    this.sat = false
  }

  dispose(): void {
    this.leave()
    this.failed = null
    for (const off of this.undo.reverse()) off()
  }
}
