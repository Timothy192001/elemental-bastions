// The board in the walkable city. The city hands out neither its scene nor its walker, so both are met where they are
// moved (as `marketplace-stalls` does), and only that one walker finds the board: solid, and with a prompt of its own that
// E, a tap and the controller's button all serve. The wraps on the prototypes only pass on for anybody else.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { BaseHero } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, buildShapes, noInput, type InteractionPoint, type WalkerInput } from '../../bases/walker/index.ts'
import { BoardModel } from './board.ts'
import { PROMPT, SOLID, SPOT, ZONE } from './place.ts'

export interface CityHost {
  /** the walkable city is on the screen */
  here(): boolean
  found(): ReadonlySet<string>
  /** Somebody wants to read. */
  ask(): void
}

/** The walkable city's scene has its views as groups by these names; the wardrobe's room has none. */
const isCity = (o: THREE.Object3D | null): o is THREE.Object3D => !!o?.children.some((c) => c.name === 'outpost')
const [SHAPE] = buildShapes([SOLID])

export class CityBoard {
  board: BoardModel | null = null
  faction: FactionId = 'stone'
  /** at the board: the walker stands, and nobody is in front of it */
  private reading = false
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
      was.call(this, dt, me.reading && this === me.walker ? noInput() : input)
    })
    this.wrap(w, 'setColliders', (was) => function (this: BaseWalker, list) {
      was.call(this, list)
      // (always the same shape, or it could not be taken out again; first in the row, for others look for theirs at its end)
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
      if (me.host.here()) me.poses(this)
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
    return !!this.board && !!this.walker && (who === this.walker || who === this.walker.interactions)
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

  /** The walker finds the board in its way, whatever it has been told before. */
  private join(): void {
    const { walker } = this
    if (!walker || !this.board) return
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

  /** A hero is posed. Never throws: this runs inside the city's own frame. */
  private poses(h: BaseHero): void {
    const scene = h.root.parent
    if (h !== this.hero) {
      if (h === this.failed || !isCity(scene)) return
      this.leave()
      try {
        this.hero = h
        this.faction = h.look.faction
        this.board = new BoardModel(this.faction, this.host.found())
        this.board.group.position.set(SPOT.x, 0, SPOT.z)
        this.board.group.rotation.y = SPOT.yaw
        scene.add(this.board.group)
        this.join()
      } catch (e) {
        console.error('city-tavern-lore', e)
        this.leave()
        this.failed = h
        return
      }
    }
    // (the yard that is defended is a battlefield, and its walker knows of no board)
    this.board!.group.visible = !scene?.children.some((c) => c.name === 'defend' && c.visible)
  }

  /** The reader steps up to the board, or away from it. */
  read(on: boolean): void {
    this.reading = on
    if (this.hero) this.hero.root.visible = !on
  }

  leave(): void {
    this.read(false)
    this.part()
    this.board?.dispose()
    this.board = this.hero = null
  }

  dispose(): void {
    this.leave()
    for (const off of this.undo.reverse()) off()
  }
}
