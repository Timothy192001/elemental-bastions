// The liquids of one walkable city: a trough and a basin on either side, laid out for each of its two views on what stands
// there, solid to whoever walks, away while the walls are defended, and gone with the city.
import * as THREE from 'three'
import { LiquidMaterials, createCityLiquids, type LiquidPiece, type LiquidQuality, type LiquidSurface } from '../../bases/city-expansion/city-water-reflections/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { buildShapes, type BaseCollider } from '../../bases/walker/index.ts'
import { BRIM, accentMaterial } from './accents.ts'
import { appendKerb, footOf, type KerbArrays, type Piece } from './kerbs.ts'
import { ACCENTS, BASIN, CALM, FILLS, KERB, TROUGH } from './looks.ts'
import { arrange, type LiquidView } from './place.ts'

type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'switchView' | 'dispose' | 'onColliders'>
interface Yard { pieces: readonly Piece[]; solids: readonly BaseCollider[]; group: THREE.Group; liquids: LiquidPiece | null; kerbs: THREE.BufferGeometry | null }

/** What lies in the pieces of a faction's city. */
export function surfacesOf(faction: FactionId, pieces: readonly Piece[]): LiquidSurface[] {
  const { trough, basin, sheet } = FILLS[faction]
  return pieces.flatMap(({ kind, x, z, yaw }, i): LiquidSurface[] => {
    if (kind === 'trough') return [{ liquid: trough, shape: 'channel', ...TROUGH, banks: 'all', shore: 0.5, x, y: KERB.level, z, yaw }]
    const pool: LiquidSurface = { liquid: basin, shape: 'pool', radius: BASIN.radius, shore: 0.6, x, y: KERB.level, z }
    return sheet ? [pool, { liquid: sheet.liquid, shape: 'pool', radius: sheet.radius, ragged: sheet.ragged, seed: i + 3, x, y: KERB.level + sheet.rise, z, yaw: i }] : [pool]
  })
}

export function kerbGeometry(pieces: readonly Piece[]): THREE.BufferGeometry {
  const all: KerbArrays = { position: [], normal: [], brim: [], index: [] }
  for (const p of pieces) appendKerb(all, p)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(all.position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(all.normal, 3))
  g.setAttribute(BRIM, new THREE.Float32BufferAttribute(all.brim, 1))
  g.setIndex(all.index)
  g.computeBoundingSphere()
  return g
}

export class CityLiquids {
  readonly world: World
  over = false
  private readonly yards = new Map<LiquidView, Yard>()
  private readonly liquids: LiquidMaterials
  private readonly stone: THREE.MeshStandardMaterial
  private readonly time = { value: 0 }
  private readonly pace: number
  private readonly bare: () => BaseCollider[]
  private readonly undo: (() => void)[] = []
  private readonly ended: () => void

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, o: { quality: LiquidQuality; calm: boolean }, ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    this.pace = o.calm ? CALM : 1
    this.liquids = new LiquidMaterials(o.quality)
    this.stone = accentMaterial(ACCENTS[world.plan.faction], o.quality === 'low', this.time)
    // Only this one city hears of it. Others wrap the same doors after us, and once we are gone ours only pass on.
    const { colliders, switchView, dispose } = world
    this.bare = () => colliders.call(world)
    const solid: World['colliders'] = () => (this.over ? this.bare() : [...this.bare(), ...(this.now()?.solids ?? [])])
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
      if (world.colliders === solid) world.colliders = colliders
      if (world.switchView === views) world.switchView = switchView
      if (world.dispose === ends) world.dispose = dispose
    })
    this.show()
  }

  /** What stands in the view that is shown, made the first time it is asked for; nothing while the walls are held. */
  now(): Yard | null {
    const { view, plan, scene } = this.world
    if (view === 'defend') return null
    let yard = this.yards.get(view)
    if (!yard) {
      const pieces = arrange(plan, view, buildShapes(this.bare()))
      const group = new THREE.Group()
      group.name = 'faction-liquids'
      let liquids: LiquidPiece | null = null
      let kerbs: THREE.BufferGeometry | null = null
      if (pieces.length) {
        liquids = createCityLiquids(surfacesOf(plan.faction, pieces), { materials: this.liquids })
        kerbs = kerbGeometry(pieces)
        const mesh = new THREE.Mesh(kerbs, this.stone)
        mesh.name = 'faction-kerbs'
        mesh.castShadow = CITY_QUALITY[this.world.quality].shadows
        mesh.receiveShadow = true
        group.add(mesh, liquids.group)
      }
      const solids = pieces.map((p): BaseCollider => ({ kind: 'poly', points: footOf(p).map((q) => [q.x, q.z] as const), height: KERB.height }))
      this.yards.set(view, (yard = { pieces, solids, group, liquids, kerbs }))
      scene.add(group)
    }
    return yard
  }

  private show(): void {
    if (this.over) return
    const yard = this.now()
    for (const y of this.yards.values()) y.group.visible = y === yard
  }

  /** Once a frame, in seconds: moves a few uniforms. */
  update(dt: number): void {
    if (this.over || this.world.view === 'defend') return
    // (sines whose speeds are whole hundredths, over 200 pi seconds: nothing jumps when it begins anew)
    this.time.value = (this.time.value + dt * this.pace) % (Math.PI * 200)
    this.liquids.update(dt * this.pace)
  }

  /** Away from a city that goes on: its walker is told that the ground is free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.over) return
    this.over = true
    for (const off of this.undo) off()
    for (const y of this.yards.values()) {
      y.liquids?.dispose()
      y.kerbs?.dispose()
      y.group.removeFromParent()
    }
    this.yards.clear()
    this.liquids.dispose()
    this.stone.dispose()
    this.ended()
    if (tell) this.world.onColliders?.()
  }
}
