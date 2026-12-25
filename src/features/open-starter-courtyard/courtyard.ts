// The open courtyard in one walkable base: what the outpost's yard is made of instead of the market in its middle. It is
// put together while the city builds itself, so the moon's edge, other features and the shaders' warm-up find it there
// like everything else, and it goes with the city.
import * as THREE from 'three'
import { createLivingCitizensSystem } from '../../bases/city-details/living-citizens/index.ts'
import { StreetPropCluster, propColliders } from '../../bases/city-details/street-props/index.ts'
import { Mason, construct } from '../../bases/integration/city-details/architecture.ts'
import { CityWorld, type BaseView } from '../../bases/integration/city-details/city.ts'
import { LivingCity } from '../../bases/integration/city-details/living-city.ts'
import { CITY_QUALITY, outpostLots } from '../../bases/integration/city-details/plan.ts'
import { zoneOf } from '../../bases/layout/index.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { YardGround, type EarthScan } from './ground.ts'
import { Skyline } from './skyline.ts'
import { PEOPLE, oldMarket, planYard } from './yard-plan.ts'

type District = ReturnType<CityWorld['makeDistrict']>

const middle = (c: BaseCollider): { x: number; z: number } => {
  if (c.kind === 'box') return { x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 }
  const n = c.points.length
  return { x: c.points.reduce((s, p) => s + p[0], 0) / n, z: c.points.reduce((s, p) => s + p[1], 0) / n }
}

export class OpenCourtyard {
  readonly world: CityWorld
  private readonly ground: YardGround
  private skyline: Skyline | null = null
  private level: number
  /** the city's own floor under ours: shown in the Giant City alone */
  private floor: THREE.Mesh | null = null
  private readonly undo: (() => void)[] = []
  private gone = false

  /** Before the city's districts are made, once its stone is cut (`world['kit']`). */
  constructor(world: CityWorld, level: number, scan: EarthScan | null) {
    this.world = world
    this.level = level
    const { layout, faction } = world.plan
    this.ground = new YardGround({ layout, kit: world['kit'], faction, quality: world.quality, scan })
    world.scene.add(this.ground.mesh)
    world.scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.PlaneGeometry && o.geometry.parameters.width === 78 && o !== this.ground.mesh) this.floor ??= o
    })
    this.show()
  }

  /** The outpost's yard as it was made, or the one that is defended: the market goes to its corner. */
  open(d: District, view: Exclude<BaseView, 'city'>): District {
    const { world } = this
    const { plan, quality, scene } = world
    const { layout, faction, seed } = plan
    const q = CITY_QUALITY[quality]
    const kit = world['kit']
    const library = world['library']
    const yard = planYard(plan, this.level)

    // The stalls, tents and tables were joined with the walls' own fittings: those are made again without them.
    const old = d.root.children.find((o) => o.children.some((c) => c.name === 'architectural-fittings'))
    old?.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
    old?.removeFromParent()
    const mason = new Mason(library)
    const { gateOpening, thickness, inner } = layout.walls
    if (d.walls) mason.detail.perimeter(d.walls.modules, 5, gateOpening.maxX - gateOpening.minX, thickness)
    for (const lot of outpostLots(plan)) if (lot.prefab === 'barracks-lodge') mason.detail.at(lot.x, 0, lot.z, () => mason.detail.barracks(), lot.yaw)
    for (const p of yard.props) if (p.kind === 'market-stall') mason.detail.at(p.x, 0, p.z, () => mason.detail.stall(p.scale ?? 1, p.variant ?? 0), p.yaw)
    const fittings = mason.finish(kit, q.shadows)
    d.root.add(fittings.root)
    this.undo.push(fittings.dispose)

    // the forge's and the drill ground's own goods stay; the old market's give way to the corners'
    const forge = Math.sign(zoneOf(layout, 'workshop').centre.x)
    const kept = plan.props.filter((p) => p.kind === 'barrel'
      ? p.variant === 1 && Math.sign(p.x) === forge
      : p.z < 17 && ['anvil', 'quench-trough', 'weapon-rack', 'armor-rack', 'bench'].includes(p.kind))
    d.props.dispose()
    const props = d.props = new StreetPropCluster({ library, placements: [...kept, ...yard.props], near: quality === 'low' ? 11 : 20, shadows: q.shadows })
    d.root.add(props.group)
    this.undo.push(() => props.dispose())

    d.solids = d.solids.filter((c) => {
      const at = middle(c)
      return !oldMarket(layout, at.x, at.z)
    })
    d.solids.push(...fittings.solids, ...propColliders(yard.props))
    for (const { at, building } of yard.watch) {
      const made = construct(at, building, kit, library, q.shadows)
      d.root.add(made.root)
      d.solids.push(...made.solids)
      this.undo.push(made.dispose)
    }

    if (d.life && d.citizens && d.walls) {
      d.citizens.dispose()
      d.life.dispose()
      const life = d.life = new LivingCity({
        faction, seed, quality, height: 5, waypoints: yard.waypoints, shadows: q.shadows, walkways: d.walls.walkways, inner,
        buildings: d.houses.buildings, fires: plan.places.fires, stalls: yard.props.filter((p) => p.kind === 'market-stall'), smoke: world['air'].smoke,
      })
      const citizens = d.citizens = createLivingCitizensSystem({
        faction, seed, maxCount: PEOPLE[quality], waypoints: yard.waypoints, onSpark: life.strike, sparks: false,
        quality: quality === 'low' ? 'low' : 'high', castShadow: q.shadows,
      })
      d.root.add(citizens.group, life.group)
      this.undo.push(() => life.dispose(), () => citizens.dispose())
    }
    if (view === 'outpost') {
      this.skyline = new Skyline({ faction, seed, quality, kit, library })
      d.root.add(this.skyline.group)
      scene.updateMatrixWorld()
    }
    return d
  }

  /** The view has changed: whose ground is seen, with what stands on it now. */
  show(): void {
    const city = this.world.view === 'city'
    this.ground.mesh.visible = !city
    if (this.floor) this.floor.visible = city
  }

  /** Lays the ground out for what stands about, and for the base's level (its stone grows with it). */
  lay(level = this.level): void {
    if (this.gone || this.world.view === 'city') return
    this.level = level
    this.ground.lay(level, buildShapes(this.world.colliders()))
  }

  /** Each frame; allocates nothing. */
  update(): void {
    this.skyline?.setNight(Math.min(1, this.world['air'].look.lamps))
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo.reverse()) off()
    this.skyline?.dispose()
    this.ground.dispose()
    if (this.floor) this.floor.visible = true
  }
}
