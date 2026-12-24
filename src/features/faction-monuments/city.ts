// The monument in the walkable city. The city hands out neither its scene nor its walker, so both are met where they are
// moved: `BaseWalker.update` and `BaseHero.update` tell of them (as `hero-wardrobe` does), and from there on only that one
// walker is changed. Its own prompt serves the monument too: E, a tap and the controller's button all work.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseWalker, Interactions, buildShapes, type BaseCollider, type InteractionPoint, type Shape } from '../../bases/walker/index.ts'
import { buildMonument, type Monument } from './monuments.ts'
import { SPOT, ZONE, footing, promptAt } from './place.ts'

export interface CityHost {
  held(): FactionId | null
  /** Somebody asks for the blessing of this city's monument. */
  ask(faction: FactionId): void
  reduceMotion(): boolean
}

/** What is needed of a `BaseHero`. */
export interface Visitor {
  readonly root: THREE.Object3D
  readonly look: { readonly faction: FactionId }
}

/** The walkable city's scene has its views as groups by these names; the wardrobe's room has none. */
const isCity = (o: THREE.Object3D | null): o is THREE.Object3D => !!o?.children.some((c) => c.name === 'outpost')

/** The monument as this one walker finds it: solid, and with a prompt. */
class Visit {
  private readonly walker: BaseWalker
  private shape: Shape
  private point: InteractionPoint

  constructor(walker: BaseWalker, solid: BaseCollider, point: InteractionPoint, use: () => void) {
    this.walker = walker
    this.point = point
    ;[this.shape] = buildShapes([solid])
    const i = walker.interactions
    walker.setColliders = (all) => {
      BaseWalker.prototype.setColliders.call(walker, [...all, solid])
      this.shape = walker['shapes'].at(-1)!
    }
    i.setPoints = (all) => Interactions.prototype.setPoints.call(i, [...all.filter((p) => p.zoneId !== ZONE), this.point])
    i.tap = () => {
      if (i.prompt?.zoneId !== ZONE) return Interactions.prototype.tap.call(i)
      use()
      return true
    }
    // (what it was given before we met it)
    walker['shapes'] = [...walker['shapes'], this.shape]
    i.setPoints(i['points'])
  }

  /** Another word on the prompt: the walker sees a new point and shows it. */
  say(point: InteractionPoint): void {
    if (point.label === this.point.label) return
    this.point = point
    this.walker.interactions.setPoints(this.walker.interactions['points'])
  }

  end(): void {
    const { walker } = this
    const i = walker.interactions
    delete (walker as Partial<BaseWalker>).setColliders
    for (const k of ['setPoints', 'tap'] as const) delete (i as Partial<Interactions>)[k]
    i.setPoints(i['points'].filter((p) => p.zoneId !== ZONE))
    walker['shapes'] = walker['shapes'].filter((s) => s !== this.shape)
  }
}

export class CityMonument {
  monument: Monument | null = null
  private readonly host: CityHost
  private walker: BaseWalker | null = null
  private hero: Visitor | null = null
  private faction: FactionId = 'stone'
  private visit: Visit | null = null
  private failed: Visitor | null = null

  constructor(host: CityHost) {
    this.host = host
  }

  /** The city's walker takes a step. */
  walks(w: BaseWalker): void {
    if (w === this.walker) return
    this.visit?.end()
    this.visit = null
    this.walker = w
    this.enter()
  }

  /** A hero is posed. Never throws: this runs inside the city's own frame. */
  poses(h: Visitor, dt: number): void {
    if (h !== this.hero) {
      const scene = h.root.parent
      if (h === this.failed || !isCity(scene)) return
      this.leave()
      try {
        this.build(h, scene)
      } catch (e) {
        console.error('faction-monuments', e)
        this.leave()
        this.failed = h
        return
      }
    }
    const m = this.monument!
    // (the yard that is defended is a battlefield, and its walker knows of no monument)
    m.group.visible = !h.root.parent?.children.some((c) => c.name === 'defend' && c.visible)
    if (m.group.visible) m.update(dt)
  }

  private build(h: Visitor, scene: THREE.Object3D): void {
    this.hero = h
    this.faction = h.look.faction
    const m = (this.monument = buildMonument(this.faction, this.host.reduceMotion()))
    m.group.position.set(SPOT.x, 0, SPOT.z)
    m.group.rotation.y = SPOT.yaw
    m.setHeld(this.host.held() === this.faction)
    scene.add(m.group)
    this.enter()
  }

  private enter(): void {
    if (!this.walker || !this.monument || this.visit) return
    this.visit = new Visit(this.walker, footing(this.monument.height), promptAt(this.faction, this.host.held()), () => this.host.ask(this.faction))
  }

  /** What is held has changed. `now`: it was just taken here. */
  refresh(now = false): void {
    const held = this.host.held()
    this.monument?.setHeld(held === this.faction)
    if (now) this.monument?.bless()
    this.visit?.say(promptAt(this.faction, held))
  }

  /** The hero leaves for good, before their own `dispose`. */
  gone(h: Visitor): void {
    if (h === this.failed) this.failed = null
    if (h === this.hero) this.leave()
  }

  leave(): void {
    this.visit?.end()
    this.monument?.dispose()
    this.visit = this.monument = this.walker = this.hero = null
  }
}
