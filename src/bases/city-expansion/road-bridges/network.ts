// The network drawn: `CityRoadNetwork` holds the meshes of one city's roads, and rebuilds them when it grows.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import type { Rect } from '../../layout/index.ts'
import { bridgeKey, buildBridge } from './bridge.ts'
import { channelRocks, drawChannels } from './channel.ts'
import { drainSpots, LAMP_RADIUS, lampSpots, type Placed } from './furniture.ts'
import { returnRoadMaterial, takeRoadMaterial, type RoadMaterial } from './material.ts'
import { boulder, drain, newel, streetLamp } from './parts.ts'
import { drawPaving } from './paving.ts'
import { gapCuts, planCityRoads } from './plan.ts'
import { Shape } from './shape.ts'
import { drawSquares, newelSpots } from './square.ts'
import type { CityRoadConfig, CityRoadPlan, RoadBridge, RoadSolid, RoadTier } from './types.ts'
import { makeHeightAt, ROAD_Y, roadSolids } from './walk.ts'

export interface RoadNetworkOptions {
  /** `low` for phones: smaller textures and fewer facets. */
  quality?: 'low' | 'high'
  shadows?: boolean
  /** Draw the channels' banks and what is in them; false where the city already has its own. */
  channels?: boolean
  /** Draw street lamps and the lights at the squares' steps; the bridges keep theirs. */
  lamps?: boolean
  /** Where the network's middle goes in the scene. */
  offset?: { x?: number; y?: number; z?: number; yaw?: number }
}

export interface RoadNetworkInfo {
  tier: RoadTier
  /** Of everything now drawn, before what lies off the screen is left out. */
  triangles: number
  /** Meshes, so draw calls at most (shadows aside). */
  meshes: number
  bridges: number
  lamps: number
  metres: number
}

/** How far off each kind of piece is still drawn, in metres, on a phone and on a computer. */
const FAR: Readonly<Record<string, readonly [number, number]>> = {
  drains: [32, 60], lamps: [100, 200], newels: [80, 160], boulders: [80, 160], bridges: [190, 420],
}
/** The view moves this far before what is drawn is picked again. */
const REPICK = 3

const live = new Set<CityRoadNetwork>()
const UP = new THREE.Vector3(0, 1, 0)

export class CityRoadNetwork {
  readonly root = new THREE.Group()
  plan!: CityRoadPlan
  private readonly config: CityRoadConfig
  private readonly options: Required<Omit<RoadNetworkOptions, 'offset'>>
  private readonly shared: RoadMaterial
  private readonly meshes: THREE.Mesh[] = []
  private height: (x: number, z: number) => number | null = () => null
  private lamps: Placed[] = []
  private crowds: { mesh: THREE.InstancedMesh; at: readonly THREE.Matrix4[]; far: number }[] = []
  private readonly picked = new THREE.Vector3(Infinity, 0, 0)
  private gone = false
  /** World to the network's own ground. */
  private readonly inverse = new THREE.Matrix4()
  private readonly spot = new THREE.Vector3()

  constructor(config: CityRoadConfig, options: RoadNetworkOptions = {}) {
    if (!FACTION_IDS.includes(config.faction)) throw new Error(`no such faction: ${config.faction}`)
    this.config = { ...config }
    this.options = { quality: options.quality ?? 'high', shadows: options.shadows ?? true, channels: options.channels ?? true, lamps: options.lamps ?? true }
    // Plan first: a config that cannot be planned must not leave textures behind.
    const plan = planCityRoads(this.config)
    this.shared = takeRoadMaterial(config.faction, this.options.quality === 'low' ? 256 : 512)
    this.root.name = `roads-${config.faction}`
    const { x = 0, y = 0, z = 0, yaw = 0 } = options.offset ?? {}
    this.root.position.set(x, y, z)
    this.root.rotation.y = yaw
    this.root.updateMatrix()
    this.inverse.copy(this.root.matrix).invert()
    this.build(plan)
    live.add(this)
  }

  get faction(): FactionId {
    return this.config.faction
  }

  get tier(): RoadTier {
    return this.plan.tier
  }

  /** Grows (or shrinks) the network. Roads of a lower tier stay where they are; read `solids()` again afterwards. */
  setTier(tier: RoadTier): void {
    if (this.gone || tier === this.plan.tier) return
    const plan = planCityRoads({ ...this.config, tier })
    this.clear()
    this.build(plan)
  }

  /**
   * Each frame, in seconds: water, embers and mist. With the camera it also leaves out lamps, drains and bridges too far
   * off to matter. Networks of one faction and quality share a clock, so pass 0 for all but one of them.
   */
  update(dt: number, camera?: THREE.Camera): void {
    if (this.gone) return
    // Kept small, so that the flow stays smooth after hours of play.
    this.shared.time.value = (this.shared.time.value + dt) % 3600
    if (!camera) return
    this.spot.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse)
    if (this.spot.distanceToSquared(this.picked) < REPICK * REPICK) return
    this.picked.copy(this.spot)
    for (const c of this.crowds) {
      let n = 0
      for (const m of c.at) {
        const e = m.elements
        if (Math.hypot(e[12] - this.spot.x, e[13] - this.spot.y, e[14] - this.spot.z) < c.far) c.mesh.setMatrixAt(n++, m)
      }
      c.mesh.count = n
      c.mesh.visible = n > 0
      c.mesh.instanceMatrix.needsUpdate = true
    }
  }

  /** How bright lamps, embers and magma are: about 0.8 by day, 2 at night. Shared like the clock. */
  setGlow(k: number): void {
    this.shared.glow.value = k
  }

  /** Height of the paving, a bridge's deck or a step under a point of the scene; null off the network. */
  heightAt(x: number, z: number): number | null {
    // Straight up and down, a turn about y leaves heights alone.
    this.spot.set(x, 0, z).applyMatrix4(this.inverse)
    const h = this.height(this.spot.x, this.spot.z)
    return h === null ? null : h + this.root.position.y
  }

  /** What stops a walker, in the scene: channels, parapets, low walls and lamps. */
  solids(): RoadSolid[] {
    return roadSolids(this.plan, this.lamps.map((l) => ({ x: l.x, z: l.z, radius: LAMP_RADIUS }))).map((s) => ({
      ...s,
      height: s.height + this.root.position.y,
      area: s.area.map((p) => {
        this.spot.set(p.x, 0, p.z).applyMatrix4(this.root.matrix)
        return { x: this.spot.x, z: this.spot.z }
      }),
    }))
  }

  /** Rectangles, in the network's own frame, where the host must leave out its ground so that the channels show. */
  groundCuts(): Rect[] {
    return gapCuts(this.plan)
  }

  info(): RoadNetworkInfo {
    let triangles = 0
    for (const m of this.meshes) if (m.visible) triangles += ((m.geometry.index?.count ?? 0) / 3) * (m instanceof THREE.InstancedMesh ? m.count : 1)
    return {
      tier: this.plan.tier, triangles, meshes: this.meshes.length, bridges: this.plan.bridges.length, lamps: this.lamps.length,
      metres: Math.round(this.plan.runs.reduce((sum, r) => sum + r.to - r.from, 0)),
    }
  }

  /** Takes it out of the scene and gives everything back. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.clear()
    this.root.removeFromParent()
    returnRoadMaterial(this.shared)
    live.delete(this)
  }

  private clear(): void {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry.dispose()
      if (m instanceof THREE.InstancedMesh) m.dispose()
    }
    this.meshes.length = 0
    this.crowds = []
    this.picked.x = Infinity
  }

  private build(plan: CityRoadPlan): void {
    this.plan = plan
    const { faction, seed } = this.config
    const high = this.options.quality === 'high'
    this.height = makeHeightAt(plan)

    const paving = new Shape()
    drawPaving(paving, plan, high)
    this.add('paving', paving, false)
    if (this.options.channels && plan.gaps.length) {
      const channels = new Shape()
      drawChannels(channels, plan, high)
      this.add('channels', channels, false)
      const rnd = makeRng(Math.imul(seed, 2654435) + 5)
      const rocks = channelRocks(plan, rnd)
      const all = rocks.map((r) => place(r.x, r.y, r.z, r.yaw, r.size))
      for (const k of [0, 1]) this.scatter(`boulders-${k}`, boulder(rnd, high), all.filter((_, i) => i % 2 === k), false)
    }
    if (plan.plazas.length) {
      const squares = new Shape()
      drawSquares(squares, plan)
      this.add('squares', squares, true)
    }

    const kinds = new Map<string, RoadBridge[]>()
    for (const b of plan.bridges) kinds.set(bridgeKey(b), [...(kinds.get(bridgeKey(b)) ?? []), b])
    for (const list of kinds.values()) {
      this.scatter(list[0].stepped ? 'bridges-stepped' : 'bridges', buildBridge(faction, list[0], high), list.map((b) => place(b.x, 0, b.z, b.yaw)), true)
    }

    this.lamps = this.options.lamps ? lampSpots(plan) : []
    if (this.options.lamps) {
      this.scatter('lamps', streetLamp(faction, high), this.lamps.map((l) => place(l.x, 0, l.z, l.yaw)), true)
      this.scatter('newels', newel(faction, high), newelSpots(plan).map((n) => place(n.x, n.y, n.z)), true)
    }
    this.scatter('drains', drain(), drainSpots(plan).map((d) => place(d.x, ROAD_Y - 0.004, d.z, d.yaw)), false)
  }

  private add(name: string, shape: Shape, casts: boolean): void {
    this.put(name, new THREE.Mesh(shape.geometry(), this.shared.material), casts)
  }

  private scatter(name: string, shape: Shape, at: readonly THREE.Matrix4[], casts: boolean): void {
    if (!at.length) return
    const mesh = new THREE.InstancedMesh(shape.geometry(), this.shared.material, at.length)
    at.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.computeBoundingSphere()
    this.crowds.push({ mesh, at, far: FAR[name.split('-')[0]][this.options.quality === 'high' ? 1 : 0] })
    this.put(name, mesh, casts)
  }

  private put(name: string, mesh: THREE.Mesh, casts: boolean): void {
    mesh.name = name
    mesh.castShadow = casts && this.options.shadows
    mesh.receiveShadow = this.options.shadows
    mesh.matrixAutoUpdate = false
    this.root.add(mesh)
    this.meshes.push(mesh)
  }
}

function place(x: number, y: number, z: number, yaw = 0, scale = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(scale, scale, scale))
}

/** The roads, squares, channels and bridges of a city at a tier. Leave the sites out for the built-in city. */
export function buildCityRoadsAndBridges(config: CityRoadConfig, options?: RoadNetworkOptions): CityRoadNetwork {
  return new CityRoadNetwork(config, options)
}

/** Disposes every network still standing. */
export function dispose(): void {
  for (const n of [...live]) n.dispose()
}
