// The practice dummy in the walkable city. The city hands out neither its scene nor its walker, so both are met where they
// are moved, as `marketplace-stalls` does: only that one walker finds the dummy, solid and with a prompt that E, a tap and
// the controller's button all serve. In a bout the walker stands before it, and the city's own hero throws the blows.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, buildShapes, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { easeYaw } from '../../game/smooth.ts'
import { Dummy } from './dummy.ts'
import { PROMPT, SOLID, SPOT, STAND, ZONE } from './place.ts'
import { Shade } from './shade.ts'

export interface CityHost {
  /** the walkable city is on the screen */
  here(): boolean
  reduceMotion(): boolean
  phone(): boolean
  /** the settings drawer's Shadows */
  shadows(): boolean
  /** Somebody steps up to the dummy. */
  ask(): void
  /** A frame of the bout: moves it on, tells the hero's body, and answers with the seconds the hero lives through. */
  fight(dt: number, hero: CaptainState): number
}

type View = 'outpost' | 'city' | 'defend'
/** Which yard the city shows; null when this is no city (the wardrobe's room). */
export function viewOf(scene: THREE.Object3D | null): View | null {
  let is = false
  let view: View = 'outpost'
  for (const o of scene?.children ?? []) {
    if (o.name === 'outpost') is = true
    else if ((o.name === 'city' || o.name === 'defend') && o.visible) view = o.name
  }
  return is ? view : null
}

const [SHAPE] = buildShapes([SOLID])
const STILL = noInput()
/** How fast the hero steps up to the mark (1/s), and turns (1/s); for `up` seconds that is a step at `pace` m/s, which also
 * ends whatever they did standing there (an emote). */
const STEP = { move: 9, turn: 12, up: 0.2, pace: 1.2 } as const

export class CityDummy {
  dummy: Dummy | null = null
  shade: Shade | null = null
  faction: FactionId = 'stone'
  fighting = false
  private hero: BaseHero | null = null
  private since = 0
  private walker: BaseWalker | null = null
  private failed: BaseHero | null = null
  private readonly host: CityHost
  private readonly undo: (() => void)[] = []

  constructor(host: CityHost) {
    this.host = host
    const me = this
    const w = BaseWalker.prototype
    const i = Interactions.prototype
    const h = BaseHero.prototype
    this.wrap(w, 'update', (was) => function (this: BaseWalker, dt: number, input: WalkerInput) {
      if (me.host.here()) me.walks(this)
      const mine = me.fighting && this === me.walker
      was.call(this, dt, mine ? STILL : input)
      if (mine) me.mark(this, dt)
    })
    this.wrap(w, 'setColliders', (was) => function (this: BaseWalker, list) {
      was.call(this, list)
      // (first in the row: others look for their own at its end)
      if (me.at(this)) this['shapes'] = [SHAPE, ...this['shapes']]
    })
    this.wrap(i, 'setPoints', (was) => function (this: Interactions, list: readonly InteractionPoint[]) {
      was.call(this, me.at(this) ? [...list.filter((p) => p.zoneId !== ZONE), PROMPT] : list)
    })
    this.wrap(i, 'tap', (was) => function (this: Interactions) {
      if (!me.at(this) || this.prompt?.zoneId !== ZONE) return was.call(this)
      me.host.ask()
      return true
    })
    this.wrap(h, 'update', (was) => function (this: BaseHero, dt: number, level?: number) {
      was.call(this, me.host.here() ? me.poses(this, dt) : dt, level)
    })
    this.wrap(h, 'dispose', (was) => function (this: BaseHero) {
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
    return !!this.dummy && !!this.walker && (who === this.walker || who === this.walker.interactions)
  }

  /** The city's own layer on the page. */
  get root(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.ebct-root')
  }

  private walks(w: BaseWalker): void {
    if (w === this.walker) return
    this.part()
    this.walker = w
    this.join()
  }

  /** The walker finds the dummy in its way, whatever it has been told before. */
  private join(): void {
    const { walker } = this
    if (!walker || !this.dummy) return
    walker['shapes'] = [SHAPE, ...walker['shapes'].filter((s) => s !== SHAPE)]
    walker.interactions.setPoints(walker.interactions['points'])
  }

  private part(): void {
    const { walker } = this
    if (!walker) return
    this.walker = null
    walker['shapes'] = walker['shapes'].filter((s) => s !== SHAPE)
    walker.interactions.setPoints(walker.interactions['points'].filter((p) => p.zoneId !== ZONE))
  }

  /** In a bout: up to the mark, eyes on the dummy. */
  private mark(w: BaseWalker, dt: number): void {
    const s = w.state
    const k = 1 - Math.exp(-STEP.move * dt)
    s.x += (STAND.x - s.x) * k
    s.z += (STAND.z - s.z) * k
    s.yaw = easeYaw(s.yaw, STAND.yaw, dt, STEP.turn)
    s.mv.vx = s.mv.vz = 0
    s.turnRate = 0
    s.speed = (this.since += dt) < STEP.up ? STEP.pace : 0
    // (the camera is behind them when they turn to go)
    w.orbit.yaw = STAND.yaw
  }

  /** A hero is posed; the seconds they live through. Never throws: this runs inside the city's own frame. */
  private poses(h: BaseHero, dt: number): number {
    const scene = h.root.parent
    const view = viewOf(scene)
    if (h !== this.hero) {
      if (h === this.failed || !scene || !view) return dt
      this.leave()
      try {
        this.hero = h
        this.faction = h.look.faction
        const d = (this.dummy = new Dummy(this.faction, { calm: this.host.reduceMotion(), light: this.host.phone() }))
        d.group.position.set(SPOT.x, 0, SPOT.z)
        d.group.rotation.y = SPOT.yaw
        const shade = (this.shade = new Shade(d.solid, h.root))
        d.onDraw = (renderer, s) => shade.look(renderer, s)
        scene.add(d.group, shade.mesh)
        this.join()
      } catch (e) {
        console.error('duel-practice-dummy', e)
        this.leave()
        this.failed = h
        return dt
      }
    }
    if (!this.dummy) return dt
    // (the yard that is defended is a battlefield, and its walker knows of no dummy)
    this.dummy.group.visible = view !== 'defend'
    if (this.shade) {
      this.shade.wanted = this.host.shadows()
      if (view === 'defend') this.shade.mesh.visible = false
    }
    if (this.fighting) return this.host.fight(dt, h.state)
    this.dummy.update(dt, null, false)
    return dt
  }

  fight(on: boolean): void {
    this.fighting = on
    this.since = 0
    const s = this.hero?.state
    if (s) Object.assign(s, { calm: !on, foeDist: on ? 1.3 : Infinity, comboStep: -1, comboT: 0, cast: '', castLead: 0 })
  }

  leave(): void {
    if (this.fighting) this.fight(false)
    this.part()
    this.dummy?.dispose()
    this.shade?.dispose()
    this.dummy = this.shade = this.hero = null
  }

  dispose(): void {
    this.leave()
    for (const off of this.undo.reverse()) off()
  }
}
