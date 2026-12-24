// The stall in the walkable city. The city hands out neither its scene nor its walker, so both are met where they are
// moved, and only that one walker finds the stall: solid, and with a prompt of its own that E, a tap and the controller's
// button all serve. Everything is wrapped on the prototypes, and only passes on for anybody else.
import * as THREE from 'three'
import { createLivingCitizensSystem, type LivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, buildShapes, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import { Festoon } from './festoon.ts'
import { PROMPT, SOLID, SPOT, ZONE, toCity } from './place.ts'
import { DECK, StallModel, dyeOf, materials, type Mats } from './stall.ts'
import type { StallView } from './trade.ts'

export interface CityHost {
  /** the walkable city is on the screen */
  here(): boolean
  reduceMotion(): boolean
  view(faction: FactionId): StallView
  /** Somebody asks at the counter. */
  ask(): void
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

/** What stands in one visit's scene. */
export class CityStall {
  readonly faction: FactionId
  readonly group = new THREE.Group()
  readonly model: StallModel
  readonly festoon: Festoon
  private readonly mats: Mats
  private readonly keeper: LivingCitizensSystem

  constructor(faction: FactionId, calm: boolean, phone: boolean) {
    this.faction = faction
    this.mats = materials()
    this.group.name = 'marketplace-stalls'
    this.model = new StallModel(faction, this.mats, calm)
    this.model.group.position.set(SPOT.x, 0, SPOT.z)
    this.model.group.rotation.y = SPOT.yaw
    this.festoon = new Festoon(this.mats, dyeOf(faction), calm)
    const [x, z] = toCity(0, -0.12)
    this.keeper = createLivingCitizensSystem({
      faction, seed: 23, maxCount: 1, quality: phone ? 'low' : 'high', castShadow: true, workProps: false, sparks: false, groundAt: () => DECK,
      waypoints: [{ id: 'daily-stall', x, z, yaw: SPOT.yaw, role: 'merchant', activity: 'work', prop: false }],
    })
    this.group.add(this.model.group, this.festoon.group, this.keeper.group)
  }

  update(dt: number, view: View, at: { x: number; z: number }): void {
    // (the yard that is defended is a battlefield, and its walker knows of no stall)
    this.group.visible = view !== 'defend'
    if (view === 'defend') return
    this.festoon.show(view)
    this.model.update(dt)
    this.festoon.update(dt)
    this.keeper.update(dt, at)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.model.dispose()
    this.festoon.dispose()
    this.keeper.dispose()
    this.mats.dispose()
  }
}

const [SHAPE] = buildShapes([SOLID])

export class CityMarket {
  stall: CityStall | null = null
  /** at the counter: the walker stands, and nobody is in front of the wares */
  private asking = false
  private hero: BaseHero | null = null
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
      was.call(this, dt, me.asking && this === me.walker ? noInput() : input)
    })
    this.wrap(w, 'setColliders', (was) => function (this: BaseWalker, list) {
      // (first in the row: others look for their own at its end)
      was.call(this, me.at(this) ? [SOLID, ...list] : list)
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
      if (me.host.here()) me.poses(this, dt)
      was.call(this, dt, level)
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
    return !!this.stall && !!this.walker && (who === this.walker || who === this.walker.interactions)
  }

  /** The city's own layer on the page. */
  get root(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.ebct-root')
  }

  get player(): { x: number; z: number; yaw: number } | null {
    return this.walker && { x: this.walker.state.x, z: this.walker.state.z, yaw: this.walker.orbit.yaw }
  }

  private walks(w: BaseWalker): void {
    if (w === this.walker) return
    this.part()
    this.walker = w
    this.join()
  }

  /** The walker finds the stall in its way, whatever it has been told before. */
  private join(): void {
    const { walker } = this
    if (!walker || !this.stall) return
    walker['shapes'] = [SHAPE, ...walker['shapes'].filter((s) => s !== SHAPE)]
    walker.interactions.setPoints(walker.interactions['points'])
  }

  private part(): void {
    const { walker } = this
    if (!walker) return
    this.walker = null
    walker.interactions.setPoints(walker.interactions['points'].filter((p) => p.zoneId !== ZONE))
  }

  /** A hero is posed. Never throws: this runs inside the city's own frame. */
  private poses(h: BaseHero, dt: number): void {
    const scene = h.root.parent
    const view = viewOf(scene)
    if (h !== this.hero) {
      if (h === this.failed || !scene || !view) return
      this.leave()
      try {
        this.hero = h
        const { faction } = h.look
        this.stall = new CityStall(faction, this.host.reduceMotion(), matchMedia('(pointer: coarse)').matches)
        this.stall.model.stock(this.host.view(faction).offers)
        scene.add(this.stall.group)
        this.join()
      } catch (e) {
        console.error('marketplace-stalls', e)
        this.leave()
        this.failed = h
        return
      }
    }
    if (view) this.stall?.update(dt, view, h.root.position)
  }

  /** The buyer steps up to the counter, or away from it. */
  ask(on: boolean): void {
    this.asking = on
    if (this.hero) this.hero.root.visible = !on
  }

  leave(): void {
    this.ask(false)
    this.part()
    this.stall?.dispose()
    this.stall = this.hero = null
  }

  dispose(): void {
    this.leave()
    for (const off of this.undo.reverse()) off()
  }
}
