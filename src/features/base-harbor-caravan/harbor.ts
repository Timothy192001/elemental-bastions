// The landing and the skiff in one walkable base. Shown in the starter base and the Giant City alike, for both have the
// quarter outside the gate; put away while the walls are defended, when raiders cross that ground. Made behind the base's
// loading page, so its shaders are compiled there; no light, and nothing is allocated in a frame.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { grain } from '../faction-monuments/carving.ts'
import { BERTH, POLES, SKIFF, Voyage } from './rules.ts'
import { LOAD_TOP, landing, load, skiff } from './shapes.ts'

export type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'update' | 'dispose' | 'onColliders'>

export interface HarborHost {
  /** Is a bundle waiting to be brought? */
  owed(): boolean
  /** A load has touched ground. */
  landed(): void
  /** The base goes, or this failed in it. */
  ended(): void
  calm: boolean
}

const octagon = (x: number, z: number, r: number, height: number): BaseCollider => ({
  kind: 'poly', height,
  points: Array.from({ length: 8 }, (_, i) => [x + Math.sin(((i + 0.5) / 8) * Math.PI * 2) * r, z + Math.cos(((i + 0.5) / 8) * Math.PI * 2) * r] as const),
})
/** Always the same, load or none: nobody is shut in as one comes down. */
export const solids = (): BaseCollider[] => [octagon(BERTH.x, BERTH.z, BERTH.foot, BERTH.height), ...POLES.map((p) => octagon(p.x, p.z, p.r, 4))]

/** Cloth in the wind: each corner moves as far as it hangs loose. */
function windy(m: THREE.MeshStandardMaterial, time: { value: number }): void {
  m.onBeforeCompile = (s) => {
    s.uniforms.uHarbor = time
    s.vertexShader = `attribute float aLoose;\nuniform float uHarbor;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += objectNormal * aLoose * (sin(uHarbor * 2.3 + dot(position, vec3(1.7, 1.3, 1.9))) + 0.45 * sin(uHarbor * 4.1 + dot(position, vec3(-2.6, 3.1, 2.2))));`)
  }
  m.customProgramCacheKey = () => 'eb-harbor-cloth'
}

/** The shader's clock starts again after so long: every wave is back where it began, the calm ones too. */
const LOOP = Math.PI * 200

export class Harbor {
  readonly group = new THREE.Group()
  readonly voyage: Voyage
  private readonly world: World
  private readonly host: HarborHost
  private readonly solids = solids()
  private readonly ship = new THREE.Group()
  private readonly cargo: THREE.Mesh
  private readonly rope: THREE.Mesh
  private readonly time = { value: 0 }
  private readonly freed: { dispose(): void }[] = []
  private readonly undo: () => void
  private t = 0
  private gone = false

  constructor(world: World, host: HarborHost) {
    this.world = world
    this.host = host
    this.voyage = new Voyage(host.owed())
    const { faction } = world.plan
    const { shadows } = CITY_QUALITY[world.quality]
    const map = grain()
    const wood = new THREE.MeshStandardMaterial({ name: 'harbor-wood', vertexColors: true, map, bumpMap: map, bumpScale: 0.8, roughness: 0.82 })
    const cloth = new THREE.MeshStandardMaterial({ name: 'harbor-cloth', vertexColors: true, map, roughness: 0.95, side: THREE.DoubleSide })
    const glow = new THREE.MeshBasicMaterial({ name: 'harbor-glow', vertexColors: true })
    windy(cloth, this.time)
    this.freed.push(map, wood, cloth, glow)
    const mesh = (name: string, g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D): THREE.Mesh => {
      const o = new THREE.Mesh(g, m)
      o.name = `harbor-${name}`
      o.castShadow = shadows && m !== glow
      o.receiveShadow = m !== glow
      this.freed.push(g)
      to.add(o)
      return o
    }
    const { group, ship } = this
    group.name = 'base-harbor-caravan'
    const pad = landing(faction)
    mesh('landing', pad.wood, wood, group)
    mesh('banners', pad.cloth, cloth, group)
    const parts = skiff(faction)
    mesh('hull', parts.wood, wood, ship)
    mesh('sails', parts.cloth, cloth, ship)
    mesh('lights', parts.glow, glow, ship)
    this.cargo = mesh('load', load(faction), wood, group)
    this.rope = mesh('rope', painted(new THREE.CylinderGeometry(0.022, 0.022, 1, 5, 1, true).translate(0, 0.5, 0), 0x8d7650), wood, group)
    ship.rotation.order = 'YXZ'
    group.add(ship)
    this.lay()
    world.scene.add(group)
    this.undo = this.stand()
  }

  private stand(): () => void {
    const { world } = this
    const { colliders, update, dispose } = world
    const solid: World['colliders'] = () => (this.gone || world.view === 'defend' ? colliders.call(world) : [...colliders.call(world), ...this.solids])
    const runs: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      if (this.gone) return
      try {
        this.update(dt, player)
      } catch (e) {
        // (this is the base's own frame, which must never stop)
        console.error('base harbor', e)
        this.dispose()
        this.host.ended()
      }
    }
    const ends: World['dispose'] = () => {
      if (!this.gone) {
        this.clear()
        this.host.ended()
      }
      dispose.call(world)
    }
    Object.assign(world, { colliders: solid, update: runs, dispose: ends })
    return () => {
      // (whoever wrapped them after this keeps them: ours only pass on from here)
      if (world.colliders === solid) world.colliders = colliders
      if (world.update === runs) world.update = update
      if (world.dispose === ends) world.dispose = dispose
    }
  }

  /** Each walked frame. The skiff waits while the walls are defended. */
  update(dt: number, player: { x: number; z: number }): void {
    const here = this.world.view !== 'defend'
    if (this.group.visible !== here) this.group.visible = here
    if (!here) return
    this.t = (this.t + dt) % LOOP
    this.time.value = this.host.calm ? this.t * 0.3 : this.t
    const dx = player.x - BERTH.x
    const dz = player.z - BERTH.z
    const landed = this.voyage.step(dt, Math.sqrt(dx * dx + dz * dz))
    this.lay()
    if (landed) this.host.landed()
  }

  private lay(): void {
    const { voyage: v, ship, cargo, rope } = this
    const up = v.phase !== 'away'
    ship.visible = up
    const sway = this.host.calm ? 0 : 1
    const y = v.y + sway * 0.07 * Math.sin(this.t * 1.3)
    if (up) {
      ship.position.set(v.x, y, v.z)
      ship.rotation.set(-v.pitch, v.yaw, sway * 0.025 * Math.sin(this.t * 0.9))
      ship.scale.setScalar(Math.max(0.001, v.size))
    }
    cargo.visible = v.load !== 'none'
    const slung = v.load === 'slung'
    if (slung) {
      const held = y - SKIFF.slung * v.size
      cargo.position.set(v.x, held + (BERTH.top - held) * v.drop, v.z)
      cargo.rotation.y = v.yaw
      cargo.scale.setScalar(Math.max(0.001, v.size))
    }
    rope.visible = slung && v.size === 1
    if (rope.visible) {
      const foot = cargo.position.y + LOAD_TOP
      rope.position.set(v.x, foot, v.z)
      rope.scale.y = Math.max(0.01, y + 0.1 - foot)
    }
  }

  /** The base goes on without it, the ground free again. */
  dispose(): void {
    if (this.gone) return
    this.clear()
    this.world.onColliders?.()
  }

  private clear(): void {
    this.gone = true
    this.undo()
    this.group.removeFromParent()
    for (const o of this.freed) o.dispose()
  }
}

function painted(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex)
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: g.getAttribute('position').count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3))
  return g
}
