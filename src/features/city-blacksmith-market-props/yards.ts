// The goods in one walkable city: arranged for each of its two views on what stands there, solid to whoever walks, away
// while the walls are defended, and gone with the city.
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { YardGoods } from './goods.ts'
import { arrange, solidOf, type Placed, type YardView } from './place.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'switchView' | 'dispose' | 'onColliders'>
interface Yard { goods: readonly Placed[]; solids: readonly BaseCollider[] }
const NONE: Yard = { goods: [], solids: [] }

export class CityYards {
  readonly world: World
  readonly goods: YardGoods
  private readonly yards = new Map<YardView, Yard>()
  private readonly bare: () => BaseCollider[]
  private readonly undo: (() => void)[] = []
  private readonly ended: () => void
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, calm: boolean, ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    this.goods = new YardGoods(world.plan.faction, world.plan.seed, { shadows: CITY_QUALITY[world.quality].shadows, calm })
    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { colliders, switchView, dispose } = world
    this.bare = () => colliders.call(world)
    const solid: World['colliders'] = () => (this.gone ? this.bare() : [...this.bare(), ...this.now().solids])
    const views: World['switchView'] = (next, player) => {
      switchView.call(world, next, player)
      this.show()
    }
    const ends: World['dispose'] = () => {
      this.end(false)
      dispose.call(world)
    }
    Object.assign(world, { colliders: solid, switchView: views, dispose: ends })
    this.undo.push(() => {
      // (they were the prototype's, or another feature's own)
      if (world.colliders === solid) world.colliders = colliders
      if (world.switchView === views) world.switchView = switchView
      if (world.dispose === ends) world.dispose = dispose
    })
    this.show()
    world.scene.add(this.goods.group)
  }

  /** What stands in the view that is shown, looked for the first time it is asked for. */
  now(): Yard {
    const { view, plan } = this.world
    if (view === 'defend') return NONE
    let yard = this.yards.get(view)
    if (!yard) {
      const goods = arrange(plan, view, buildShapes(this.bare()))
      this.yards.set(view, (yard = { goods, solids: goods.map(solidOf) }))
    }
    return yard
  }

  private show(): void {
    if (this.gone) return
    const { goods } = this.now()
    this.goods.group.visible = goods.length > 0
    if (goods.length) this.goods.set(goods)
  }

  update(dt: number): void {
    if (this.goods.group.visible) this.goods.update(dt)
  }

  /** Away with the goods in a city that goes on: its walker is told that the ground is free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo) off()
    this.goods.dispose()
    this.yards.clear()
    this.ended()
    if (tell) this.world.onColliders?.()
  }
}
