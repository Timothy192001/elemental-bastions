// The lanterns and lit windows of one walkable city: one set for each of its two districts, of which only the one that is
// walked is drawn. By day it is one draw call (two with sun shadows), after dusk one more.
import * as THREE from 'three'
import { measureGate, type GateColliders } from '../../bases/city-expansion/faction-emblem-banners-3d/index.ts'
import type { CityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { glowGeometry, glowMaterial, type GlowUniforms } from './glow.ts'
import { ironMaterial, ironwork } from './ironwork.ts'
import { findPanes, towerPanes } from './panes.ts'
import { FlickerPool, LIGHTING, planLanterns, type Bracket } from './rules.ts'

/** What is used of a `CityWorld`. */
export type LanternWorld = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'floor'>

/** Its own parts that no method hands out. */
interface Inside {
  air: Pick<CityAtmosphere, 'look'>
  districts: Partial<Record<string, { root: THREE.Object3D; houses: THREE.Object3D; walls: { group: THREE.Object3D; colliders: GateColliders } | null }>>
}

const VIEWS = ['outpost', 'city'] as const

/** By the War Gate: how far from its opening (m), clear of the carved piers outside and of the brazier in the middle of each
 *  block in the yard, and how high, by the arch. */
const GATE = { outside: 2.35, yard: 1.4, high: 0.92 } as const

/** Where lanterns can hang by the War Gate, inside and out: on whatever the wall's face really is there. */
export function gateBrackets(root: THREE.Object3D, colliders: GateColliders): Bracket[] {
  const gate = measureGate(colliders)
  const out: Bracket[] = []
  const ray = new THREE.Raycaster()
  const y = Math.min(gate.deck - 0.9, Math.max(3.1, gate.spring * GATE.high))
  root.updateMatrixWorld(true)
  for (const outside of [false, true]) for (const side of [-1, 1]) {
    const x = gate.x + side * (gate.half + (outside ? GATE.outside : GATE.yard))
    const way = outside ? -1 : 1
    // (in the yard the blocks that carry the great braziers stand out from the wall)
    const off = outside ? 5 : 13
    ray.set(new THREE.Vector3(x, y, (outside ? gate.outerZ : gate.innerZ) - way * off), new THREE.Vector3(0, 0, way))
    ray.far = off + 2
    const hit = ray.intersectObject(root, true)[0]
    if (hit) out.push({ x, y, z: hit.point.z, yaw: outside ? 0 : Math.PI })
  }
  return out
}

export class CityLanterns {
  readonly group = new THREE.Group()
  readonly flicker: FlickerPool
  private readonly world: LanternWorld
  private readonly sets = new Map<string, { group: THREE.Group; glow: THREE.Mesh; lanterns: number; panes: number }>()
  private readonly iron: THREE.MeshStandardMaterial
  private readonly shine: THREE.ShaderMaterial
  private readonly uniforms: GlowUniforms
  private gone = false

  constructor(world: LanternWorld, calm: boolean) {
    this.world = world
    const { faction, seed, places } = world.plan
    this.flicker = new FlickerPool(calm)
    this.iron = ironMaterial(faction)
    const { material, uniforms } = glowMaterial(faction, this.flicker.level)
    this.shine = material
    this.uniforms = uniforms
    this.group.name = 'city-warm-lantern-glow'
    const { districts } = world as unknown as Inside
    for (const view of VIEWS) {
      const d = districts[view]
      if (!d) continue
      const brackets = d.walls ? gateBrackets(d.walls.group, d.walls.colliders) : []
      const plan = planLanterns(places.fires, brackets, seed)
      const panes = [...findPanes(d.houses), ...(view === 'city' ? towerPanes(seed) : [])]
      const group = new THREE.Group()
      group.name = `warm-lanterns-${view}`
      const cages = new THREE.Mesh(ironwork(faction, plan), this.iron)
      cages.name = 'warm-lantern-iron'
      cages.castShadow = CITY_QUALITY[world.quality].shadows
      const glow = new THREE.Mesh(glowGeometry(faction, plan, panes, seed, world.floor.drawn), this.shine)
      glow.name = 'warm-lantern-glow'
      // (its cards are laid out in the shader: its bounds say nothing)
      glow.frustumCulled = false
      glow.renderOrder = 6
      group.add(cages, glow)
      this.group.add(group)
      this.sets.set(view, { group, glow, lanterns: plan.lanterns.length, panes: panes.length })
    }
    // a city that is taken down empties its scene, and this goes with it
    this.group.addEventListener('removed', this.free)
    world.scene.add(this.group)
    this.update(0)
  }

  /** Once a frame. Allocates nothing. */
  update(dt: number): void {
    if (this.gone) return
    const { world, uniforms } = this
    const { look } = (world as unknown as Inside).air
    const { view } = world
    this.flicker.update(dt)
    uniforms.uLamps.value = look.lamps
    uniforms.uFogK.value = look.fogDensity
    // (the yard that is defended has ramparts of its own, and no draw call to spare)
    for (const v of VIEWS) {
      const set = this.sets.get(v)
      if (!set) continue
      set.group.visible = v === view
      set.glow.visible = look.lamps > LIGHTING.first
    }
  }

  info() {
    const set = this.sets.get(this.world.view)
    return { view: this.world.view, lanterns: set?.lanterns ?? 0, panes: set?.panes ?? 0, lamps: this.uniforms.uLamps.value }
  }

  private readonly free = (): void => {
    if (this.gone) return
    this.gone = true
    this.group.removeEventListener('removed', this.free)
    for (const { group } of this.sets.values()) for (const m of group.children) (m as THREE.Mesh).geometry.dispose()
    this.sets.clear()
    this.iron.dispose()
    this.shine.dispose()
  }

  /** The city goes on without it. */
  dispose(): void {
    this.group.removeFromParent()
    this.free()
  }
}
