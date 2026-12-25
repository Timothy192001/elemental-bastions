// Runs the festival: whether there is one in the city that is on the screen, how much of it is left, and the chest.
import type * as THREE from 'three'
import type { Resources } from '../../bases/core/index.ts'
import type { BaseView, CityWorld } from '../../bases/integration/city-details/city.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import type { Point } from '../../bases/layout/index.ts'
import type { BaseWalker, InteractionPoint } from '../../bases/walker/index.ts'
import { Festival, type FestWorld } from './festival.ts'
import { Foothold, ZONE } from './foothold.ts'
import { holds, levelAt, openedText, welcomeText, type Book, type Page } from './rules.ts'
import { SITE, blocked, layOut, solidsOf, type YardView } from './site.ts'

export type RaidState = 'none' | 'fighting' | 'held' | 'lost'
export type FairWorld = FestWorld & Pick<CityWorld, 'quality' | 'view'>

export interface FairPort {
  /** Into the vault; what went in. */
  pay(gain: Resources): Resources
  phone(): boolean
  calm(): boolean
  /** the player's share of the particles, 0..1 */
  particles(): number
  /** A line for the player. False: there is nothing to be read yet (the loading screen), ask again. */
  say(text: string): boolean
}

/** Seconds between two notes of how much is left. */
const NOTE = 15

/** The townsfolk's ways through a yard. */
export function waysOf(plan: CityWorld['plan'], view: YardView): (readonly [Point, Point])[] {
  const all = view === 'city' ? plan.waypoints : outpostWaypoints(plan)
  const by = new Map(all.map((w) => [w.id, w]))
  return all.flatMap((w): (readonly [Point, Point])[] => [[w, w], ...(w.links ?? []).flatMap((id) => {
    const to = by.get(id)
    return to ? [[w, to] as const] : []
  })])
}

export class Fair {
  festival: Festival | null = null
  /** the raid on the walls, as it is now */
  raid: RaidState = 'none'
  private readonly book: Book
  private readonly port: FairPort
  private world: FairWorld | null = null
  private failed: FairWorld | null = null
  private page: Page = { left: 0, gold: 0, essence: 0 }
  private noted = 0
  private foot: Foothold | null = null
  private walker: BaseWalker | null = null
  private prompt: InteractionPoint | null = null
  private told = false

  constructor(book: Book, port: FairPort) {
    this.book = book
    this.port = port
  }

  /** Some walker takes a step: the city's comes right before the city itself. */
  walks(w: BaseWalker): void {
    this.walker = w
  }

  /** The book has changed: the city is dressed anew, in the next frame. */
  turn(): void {
    this.drop()
    if (this.world) this.page = this.book.page(this.world.plan.faction)
  }

  /** Every frame of the city, from inside its own. Never throws. */
  step(world: FairWorld, dt: number, player: Point, camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
    if (this.failed === world) return
    try {
      this.go(world, dt, player, camera, renderer)
    } catch (e) {
      console.error('city festival', e)
      this.end()
      this.failed = world
    }
  }

  private go(world: FairWorld, dt: number, player: Point, camera: THREE.Camera, renderer: THREE.WebGLRenderer): void {
    if (world !== this.world) {
      this.end()
      this.world = world
      this.page = this.book.page(world.plan.faction)
    }
    const { page, port } = this
    const yard = world.view !== 'defend'
    const shown = yard || this.raid === 'held'
    if (!this.festival) {
      if (!shown || !(page.left > 0 || holds(page))) return
      this.festival = new Festival(world, {
        party: page.left > 0, opened: !holds(page), calm: port.calm(), particles: port.particles(), quality: port.phone() ? 'low' : world.quality,
      })
    }
    const f = this.festival
    f.prepare(renderer, camera)
    const on = f.ready && shown
    if (f.root.visible !== on) f.root.visible = on
    if (!on) return
    if (yard) this.stand(f, world, player)
    if (f.party && yard && page.left > 0) {
      page.left = Math.max(0, page.left - dt)
      if (page.left === 0 || (this.noted += dt) > NOTE) this.note()
    }
    f.update(dt, levelAt(page.left), yard, player, camera)
    if (yard && !this.told) this.told = port.say(welcomeText(f.party, !f.opened))
  }

  /** The chest, the crowd and the poles stand somewhere, and can be walked into. */
  private stand(f: Festival, world: FairWorld, player: Point): void {
    const { walker } = this
    if (!walker || walker.state !== player) return
    if (this.foot?.walker !== walker) {
      this.foot?.end()
      this.foot = new Foothold(walker)
    }
    const { foot } = this
    const view: YardView = world.view === 'city' ? 'city' : 'outpost'
    const parts = { chest: true, party: f.party }
    const others = foot.changed()
    if (f.view !== view || (others && (!f.layout || blocked(f.layout, others, parts)))) {
      const { plan } = world
      const l = layOut({ view, seed: plan.seed, people: f.people, shapes: foot.others(), ways: waysOf(plan, view), points: foot.prompts(), player })
      f.place(l, view)
      this.prompt = { zoneId: ZONE, x: l.chest.x, z: l.chest.z, range: SITE.range, label: 'Open the victory chest' }
      foot.put(solidsOf(l, parts))
    } else if (others) foot.put()
    foot.offer(f.opened ? null : this.prompt)
  }

  /** A press or a tap on the walker's prompt. True: it was the chest's. */
  tap(zone: string | undefined): boolean {
    const { festival: f, world } = this
    if (zone !== ZONE) return false
    if (!f || !world || f.opened) return true
    const { faction } = world.plan
    const got = this.book.open(faction, (gain) => this.port.pay(gain))
    const { left } = this.page
    this.page = { ...this.book.page(faction), left }
    // (what found no room waits, under a shut lid; an empty one was emptied in another tab)
    if (!holds(this.page)) f.openChest()
    if (got) this.port.say(openedText(got))
    return true
  }

  private note(): void {
    this.noted = 0
    if (this.world) this.book.spend(this.world.plan.faction, this.page.left)
  }

  private drop(): void {
    this.foot?.end()
    this.foot = null
    this.festival?.dispose()
    this.festival = null
    this.prompt = null
    this.told = false
  }

  /** The city has emptied its scene, and us with it. */
  get orphaned(): boolean {
    return !!this.festival && !this.festival.root.parent
  }

  /** The city is left. */
  end(): void {
    if (this.festival?.party) this.note()
    this.drop()
    this.world = this.walker = this.failed = null
  }

  info(): { shows: BaseView | null; raid: RaidState; page: Page } & Partial<ReturnType<Festival['info']>> {
    return { ...this.festival?.info(), shows: this.world?.view ?? null, raid: this.raid, page: { ...this.page } }
  }
}
