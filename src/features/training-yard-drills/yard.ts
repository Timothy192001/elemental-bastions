// The sparring captain in the walkable starter base. The city hands out neither its scene nor its walker, so both are met
// where they are moved, as `duel-practice-dummy` does: that one walker finds the captain solid and with a prompt, which E, a
// tap and the controller's button all serve. In a drill the walker stands before it and the city's own hero does the moves.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, buildShapes, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { easeYaw } from '../../game/smooth.ts'
import { Captain } from './captain.ts'
import { GAP, PROMPT, PROMPT_END, SOLID, SPOT, STAND, ZONE } from './drill.ts'

export interface YardHost {
  /** the walkable base is on the screen */
  here(): boolean
  reduceMotion(): boolean
  phone(): boolean
  /** The prompt is used: begin, or end what is on. */
  use(): void
  /** The yard is no longer there (another view, another screen). */
  gone(): void
  /** A frame of the drill: moves it on, tells the hero's body, and answers with the seconds the hero lives through. */
  drill(dt: number, hero: CaptainState): number
}

const [SHAPE] = buildShapes([SOLID])
const STILL = noInput()
/** How fast the hero steps up to the mark and turns (1/s); for `up` seconds that is a step at `pace` m/s, which also ends
 *  whatever they did standing there (an emote). */
const STEP = { move: 9, turn: 12, up: 0.2, pace: 1.2 } as const

/** The starter base's yard is what is seen: not the Giant City, not the walls being defended. Null: this is no city. */
export function yardShown(scene: THREE.Object3D | null): boolean | null {
  let city = false
  let other = false
  if (scene) for (const o of scene.children) {
    if (o.name === 'outpost') city = true
    else if ((o.name === 'city' || o.name === 'defend') && o.visible) other = true
  }
  return city ? !other : null
}

export class Yard {
  captain: Captain | null = null
  faction: FactionId = 'stone'
  drilling = false
  private shown = false
  private hero: BaseHero | null = null
  private failed: BaseHero | null = null
  private walker: BaseWalker | null = null
  private since = 0
  private readonly host: YardHost
  private readonly undo: (() => void)[] = []

  constructor(host: YardHost) {
    this.host = host
    const me = this
    const w = BaseWalker.prototype
    const i = Interactions.prototype
    const h = BaseHero.prototype
    this.wrap(w, 'update', (was) => function (this: BaseWalker, dt: number, input: WalkerInput) {
      if (me.host.here() && this !== me.walker) {
        me.part()
        me.walker = this
        me.join()
      }
      const mine = me.drilling && this === me.walker
      was.call(this, dt, mine ? STILL : input)
      if (mine) me.mark(this, dt)
    })
    this.wrap(w, 'setColliders', (was) => function (this: BaseWalker, list) {
      was.call(this, list)
      // (first in the row: others look for their own at its end)
      if (me.at(this)) this['shapes'] = [SHAPE, ...this['shapes']]
    })
    this.wrap(i, 'setPoints', (was) => function (this: Interactions, list: readonly InteractionPoint[]) {
      was.call(this, me.at(this) ? [...list.filter((p) => p.zoneId !== ZONE), me.drilling ? PROMPT_END : PROMPT] : list)
    })
    this.wrap(i, 'tap', (was) => function (this: Interactions) {
      if (!me.at(this) || this.prompt?.zoneId !== ZONE) return was.call(this)
      me.host.use()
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
    return this.shown && !!this.captain && !!this.walker && (who === this.walker || who === this.walker.interactions)
  }

  /** The city's own layer on the page. */
  get root(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.ebct-root')
  }

  /** The walker finds the captain in its way and its prompt, whatever it has been told before. */
  private join(): void {
    const { walker } = this
    if (!walker || !this.at(walker)) return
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

  /** In a drill: up to the mark, eyes on the captain. */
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
    const shown = yardShown(scene)
    if (h !== this.hero) {
      if (h === this.failed || !scene || shown === null) return dt
      const { walker } = this
      this.leave()
      try {
        this.hero = h
        this.faction = h.look.faction
        const c = (this.captain = new Captain(this.faction, { calm: this.host.reduceMotion(), light: this.host.phone() }))
        c.group.position.set(SPOT.x, 0, SPOT.z)
        c.group.rotation.y = SPOT.yaw
        c.group.visible = false
        scene.add(c.group)
        this.walker = walker
      } catch (e) {
        console.error('training-yard-drills', e)
        this.leave()
        this.failed = h
        return dt
      }
    }
    if (!this.captain) return dt
    if (shown !== this.shown) this.show(!!shown)
    if (this.drilling) return this.host.drill(dt, h.state)
    if (shown) this.captain.update(dt, -1, false)
    return dt
  }

  private show(on: boolean): void {
    if (!on) this.host.gone()
    this.shown = on
    this.captain!.group.visible = on
    const { walker } = this
    if (on) return this.join()
    this.part()
    this.walker = walker
  }

  drill(on: boolean): void {
    this.drilling = on
    this.since = 0
    const s = this.hero?.state
    if (s) Object.assign(s, { calm: !on, foeDist: on ? GAP : Infinity, comboStep: -1, comboT: 0, comboDur: 0, blocking: false, cast: '', castLead: 0 })
    this.join()
  }

  leave(): void {
    if (this.drilling) this.drill(false)
    this.part()
    this.captain?.dispose()
    this.captain = this.hero = null
    this.shown = false
  }

  dispose(): void {
    this.leave()
    for (const off of this.undo.reverse()) off()
  }
}
