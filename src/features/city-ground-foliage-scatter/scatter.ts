// The scatter of one walkable city: one InstancedMesh with a fixed pool of places. The nearest spots to the eye are in it;
// as the eye moves on the same places are filled anew, and what is far shrinks into the ground before it is let go.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { getSettings } from '../../game/settings.ts'
import { WIND_GLSL } from '../../game/wind.ts'
import { LOOKS, POOL } from './looks.ts'
import { findSpots, groundOf, type Spot } from './places.ts'
import { scatterModel } from './shapes.ts'

/** Metres the eye moves before the pool is filled anew, and the width of the rings the spots are counted in. */
const MOVE = 2
const RING = 0.5
/** How shiny each faction's things are at most: ice and dry stone. */
const ROUGH: Readonly<Record<FactionId, number>> = { flame: 0.85, tide: 0.5, stone: 0.95, gale: 0.92 }

interface Uniforms {
  gfTime: THREE.IUniform<number>
  /** 1, or 0 for people who asked for less motion */
  gfSway: THREE.IUniform<number>
  /** the eye on the ground (x, z), and how far the things reach (m) */
  gfEye: THREE.IUniform<THREE.Vector3>
}

export function scatterMaterial(faction: FactionId, uniforms: Uniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: 'city-ground-scatter', vertexColors: true, roughness: ROUGH[faction], side: THREE.DoubleSide,
    // (patches a few millimetres over the paving)
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aPart;
        attribute vec2 aSpot;
        uniform float gfTime, gfSway;
        uniform vec3 gfEye;
        ${WIND_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 gfAt = instanceMatrix[3].xz;
        transformed *= step(abs(aPart.x - aSpot.x), 0.5) * (1.0 - smoothstep(gfEye.z * 0.8, gfEye.z, distance(gfAt, gfEye.xy)));
        float gfPush = 0.012 + 0.03 * ebGust(gfAt, gfTime) + 0.014 * ebWave(gfAt, gfTime) + 0.007 * sin(gfTime * (3.0 + aSpot.y * 2.0) + aSpot.y * 40.0);
        vec3 gfWind = vec3(EB_WIND_DIR.x, 0.0, EB_WIND_DIR.y) * gfPush * aPart.y * aPart.y * gfSway;
        transformed.xz += vec2(dot(gfWind, instanceMatrix[0].xyz), dot(gfWind, instanceMatrix[2].xyz)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);`)
    // a blade is lit the same from both sides
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;')
  }
  m.customProgramCacheKey = () => 'city-ground-scatter'
  return m
}

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'floor' | 'view' | 'colliders' | 'switchView' | 'place' | 'update' | 'dispose'>

export class Scatter {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  spots: readonly Spot[] = []
  private readonly world: World
  private readonly uniforms: Uniforms = { gfTime: { value: 0 }, gfSway: { value: 1 }, gfEye: { value: new THREE.Vector3() } }
  private readonly spotData: THREE.InstancedBufferAttribute
  private readonly rings: Uint16Array
  private readonly filledAt = new THREE.Vector2(Infinity, 0)
  /** how far the pool is full round where it was last filled (m) */
  private full = 0
  private readonly undo: (() => void)[] = []
  private readonly ended: () => void
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, ended: () => void = () => undefined) {
    this.world = world
    this.ended = ended
    const { faction } = world.plan
    const { most, far } = POOL[world.quality]
    const model = scatterModel(faction)
    this.spotData = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2)
    model.setAttribute('aSpot', this.spotData)
    const mesh = (this.mesh = new THREE.InstancedMesh(model, scatterMaterial(faction, this.uniforms), most))
    mesh.name = 'city-ground-scatter'
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)
    for (const a of [mesh.instanceMatrix, mesh.instanceColor, this.spotData]) a.setUsage(THREE.DynamicDrawUsage)
    mesh.count = 0
    mesh.castShadow = false
    mesh.receiveShadow = world.quality !== 'low'
    // (it lies all round the eye)
    mesh.frustumCulled = false
    // nobody's click or camera ray ends at a pebble
    mesh.raycast = () => undefined
    this.rings = new Uint16Array(Math.ceil(far / RING) + 1)
    this.find()
    const { spawn } = world.plan.layout
    this.fill(spawn.x, spawn.z)
    this.look(spawn.x, spawn.z, Infinity)
    world.scene.add(mesh)
    this.follow()
  }

  /** The spots again: something was built, or another view has other walls in it. */
  find(): void {
    this.spots = findSpots(groundOf(this.world), LOOKS[this.world.plan.faction], this.world.plan.seed)
    this.filledAt.x = Infinity
  }

  /** A frame: `dt` seconds on, seen from (x, z). */
  step(dt: number, x: number, z: number): void {
    this.uniforms.gfTime.value += dt
    this.uniforms.gfSway.value = getSettings().reduceMotion ? 0 : 1
    if (!(Math.hypot(x - this.filledAt.x, z - this.filledAt.y) <= MOVE)) this.fill(x, z)
    this.look(x, z, dt)
  }

  /** No further than the pool is full, so nothing is ever seen to come or go. */
  private look(x: number, z: number, dt: number): void {
    const eye = this.uniforms.gfEye.value
    const most = Math.max(0.01, this.full - Math.hypot(x - this.filledAt.x, z - this.filledAt.y))
    eye.set(x, z, Math.min(most, eye.z + dt * 8))
  }

  /** The nearest spots into the pool. Nothing is made here: it runs while somebody walks. */
  private fill(x: number, z: number): void {
    const { mesh, rings, spots, spotData } = this
    const { most } = POOL[this.world.quality]
    rings.fill(0)
    for (const s of spots) {
      const ring = Math.floor(Math.hypot(s.x - x, s.z - z) / RING)
      if (ring < rings.length) rings[ring]++
    }
    let sum = 0
    let full = 0
    while (full < rings.length && sum + rings[full] <= most) sum += rings[full++]
    this.full = full * RING
    this.filledAt.set(x, z)
    const m = mesh.instanceMatrix.array
    const c = mesh.instanceColor!.array
    let n = 0
    for (const s of spots) {
      if (n >= most || Math.floor(Math.hypot(s.x - x, s.z - z) / RING) >= full) continue
      const cos = Math.cos(s.yaw) * s.size
      const sin = Math.sin(s.yaw) * s.size
      const at = n * 16
      m[at] = cos; m[at + 1] = 0; m[at + 2] = -sin; m[at + 3] = 0
      m[at + 4] = 0; m[at + 5] = s.size * (0.85 + s.tone * 0.3); m[at + 6] = 0; m[at + 7] = 0
      m[at + 8] = sin; m[at + 9] = 0; m[at + 10] = cos; m[at + 11] = 0
      m[at + 12] = s.x; m[at + 13] = 0; m[at + 14] = s.z; m[at + 15] = 1
      const shade = 0.78 + 0.34 * s.tone
      const warm = ((s.tone * 7) % 1) * 0.1 - 0.05
      c[n * 3] = shade * (1 + warm)
      c[n * 3 + 1] = shade
      c[n * 3 + 2] = shade * (1 - warm)
      spotData.setXY(n, s.sort, s.tone)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
    spotData.needsUpdate = true
  }

  /** Hears of this one city's changes, and goes with it. */
  private follow(): void {
    const { world, undo } = this
    const { switchView, place, update, dispose } = world
    const views: World['switchView'] = (next, player) => {
      const before = world.view
      switchView.call(world, next, player)
      if (!this.gone && world.view !== before) this.find()
    }
    const places: World['place'] = (index, b, player) => {
      const said = place.call(world, index, b, player)
      if (!this.gone) this.find()
      return said
    }
    const turns: World['update'] = (dt, player, camera, renderer) => {
      if (!this.gone) this.step(dt, camera.position.x, camera.position.z)
      update.call(world, dt, player, camera, renderer)
    }
    const ends: World['dispose'] = () => {
      this.dispose()
      dispose.call(world)
    }
    Object.assign(world, { switchView: views, place: places, update: turns, dispose: ends })
    undo.push(() => {
      if (world.switchView === views) world.switchView = switchView
      if (world.place === places) world.place = place
      if (world.update === turns) world.update = update
      if (world.dispose === ends) world.dispose = dispose
    })
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const off of this.undo.reverse()) off()
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
    this.spots = []
    this.ended()
  }
}
