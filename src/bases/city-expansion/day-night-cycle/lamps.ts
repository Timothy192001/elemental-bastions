// One city's (or district's) lamps: their fittings, fires and light, stepped together.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { SPARKS_EACH, makeFlames, makeHalos, makePools, makeSparks, type FireLayer, type FireShared, type FireSpot, type PoolSpot } from './effects.ts'
import { FIRE_POINT, FITTINGS, dropFittings, holdFittings } from './fittings.ts'
import { LAMP_KINDS, lampLight, makeLamp, settleLamp, stepLamp, type Lamp, type LampKind } from './ignite.ts'
import { lampSeed, type LampSpot } from './spots.ts'
import { dropNoise, holdNoise } from './textures.ts'

export interface LampSetOptions {
  faction: FactionId
  /** The same seed: the same lamps catch in the same order, the same windows stay dark. */
  seed: number
  spots: readonly LampSpot[]
  /** Moves the whole set, so one plan can stand in several places. */
  x?: number
  y?: number
  z?: number
  yaw?: number
  /** Patches of light on ground and walls. false on uneven ground, where a flat patch would show. Default true. */
  pools?: boolean
}

/** Light of one lamp for the few real lights to borrow. World metres. */
export interface LampSource {
  x: number
  y: number
  z: number
  kind: LampKind
  color: THREE.Color
  power: number
}

/** Radius of the glow in the air and of the light on the ground (m), light on the wall, how strong it is and on the wall. */
const SHINE: Readonly<Record<LampKind, { halo: number; ground: number; wall: number; power: number; onWall: number }>> = {
  brazier: { halo: 1.7, ground: 5.2, wall: 0, power: 1, onWall: 0 },
  torch: { halo: 1.1, ground: 3.6, wall: 2.6, power: 0.85, onWall: 0.3 },
  lantern: { halo: 1.0, ground: 4.2, wall: 0, power: 0.8, onWall: 0 },
  window: { halo: 0.95, ground: 0, wall: 1.7, power: 0.3, onWall: 0.22 },
}

export class CityLampSet {
  readonly faction: FactionId
  readonly seed: number
  readonly group = new THREE.Group()
  readonly spots: readonly LampSpot[]
  readonly sources: readonly LampSource[]
  private readonly lamps: Lamp[]
  private readonly light: Float32Array
  /** What each lamp's brightness is copied into: which lamp stands behind every row. */
  private readonly feeds: { lit: THREE.InstancedBufferAttribute; lamps: readonly number[] }[] = []
  private readonly fittings: THREE.InstancedMesh[] = []
  private readonly layers: FireLayer[] = []
  private sparks: FireLayer | null = null
  private burning = 0
  private gone = false

  constructor(options: LampSetOptions, shared: FireShared) {
    this.faction = options.faction
    this.seed = options.seed
    this.spots = options.spots
    const noise = holdNoise()
    const shelf = holdFittings(options.faction, noise)
    const style = FITTINGS[options.faction]
    this.group.name = `city-lamps-${options.faction}-${options.seed}`
    this.group.position.set(options.x ?? 0, options.y ?? 0, options.z ?? 0)
    this.group.rotation.y = options.yaw ?? 0
    this.group.updateMatrixWorld()

    this.lamps = options.spots.map((s, i) => makeLamp(s.kind, s.order ?? 0.5, lampSeed(options.faction, options.seed, i)))
    this.light = new Float32Array(this.lamps.length)

    const fire = new THREE.Color(style.light)
    const room = new THREE.Color(style.window)
    const m = new THREE.Matrix4()
    const one = new THREE.Vector3(1, 1, 1)
    const up = new THREE.Vector3(0, 1, 0)
    const spin = new THREE.Quaternion()
    const at = new THREE.Vector3()

    for (const kind of LAMP_KINDS) {
      const mine = options.spots.flatMap((s, i) => (s.kind === kind ? [i] : []))
      if (!mine.length) continue
      // a view of the shared shape with this set's own rows beside it
      const shape = shelf.geometry(kind)
      const geometry = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(shape.attributes)) geometry.setAttribute(name, a)
      geometry.boundingSphere = shape.boundingSphere
      const lit = new THREE.InstancedBufferAttribute(new Float32Array(mine.length), 1)
      lit.setUsage(THREE.DynamicDrawUsage)
      geometry.setAttribute('aLit', lit)
      geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(mine, (i) => (this.lamps[i].phase * 0.137) % 1), 1))
      const mesh = new THREE.InstancedMesh(geometry, shelf.material, mine.length)
      mesh.name = `city-${kind}s`
      mine.forEach((i, k) => {
        const s = options.spots[i]
        m.compose(at.set(s.x, s.y, s.z), spin.setFromAxisAngle(up, s.yaw), one.setScalar(s.scale ?? 1))
        mesh.setMatrixAt(k, m)
      })
      mesh.castShadow = kind === 'brazier' || kind === 'lantern'
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      this.fittings.push(mesh)
      this.feeds.push({ lit, lamps: mine })
      this.group.add(mesh)
    }

    const fires: FireSpot[] = []
    const fireOf: number[] = []
    const sparky: FireSpot[] = []
    const sparkyOf: number[] = []
    const halos: FireSpot[] = []
    const haloColor: THREE.Color[] = []
    const pools: PoolSpot[] = []
    const poolColor: THREE.Color[] = []
    const sources: LampSource[] = []
    const ex = new THREE.Vector3()
    const ez = new THREE.Vector3()
    options.spots.forEach((s, i) => {
      const f = FIRE_POINT[s.kind]
      const k = s.scale ?? 1
      const shine = SHINE[s.kind]
      const color = s.kind === 'window' ? room : fire
      const out: [number, number] = [Math.sin(s.yaw), Math.cos(s.yaw)]
      const p = { x: s.x + out[0] * f.z * k, y: s.y + f.y * k, z: s.z + out[1] * f.z * k }
      const seed = (this.lamps[i].phase * 0.317) % 1
      if (f.size > 0) {
        fires.push({ ...p, size: f.size * k, seed })
        fireOf.push(i)
      }
      if (s.kind === 'brazier' || s.kind === 'torch') {
        sparky.push({ ...p, size: f.size * k, seed })
        sparkyOf.push(i)
      }
      const lift = s.kind === 'brazier' ? 0.35 : s.kind === 'torch' ? 0.16 : 0
      halos.push({ x: p.x, y: p.y + lift, z: p.z, size: shine.halo * k, seed })
      haloColor.push(color)
      if (options.pools !== false) {
        const patch = (x: THREE.Vector3, y: THREE.Vector3, n: THREE.Vector3, where: THREE.Vector3, strength: number): void => {
          pools.push({ lamp: i, matrix: new THREE.Matrix4().makeBasis(x, y, n).setPosition(where), strength })
          poolColor.push(color)
        }
        if (shine.ground) patch(ex.set(shine.ground, 0, 0), ez.set(0, 0, shine.ground), up, at.set(p.x, 0.035, p.z), shine.power)
        if (shine.wall) patch(ex.set(out[1] * shine.wall, 0, -out[0] * shine.wall), ez.set(0, shine.wall, 0), at.set(out[0], 0, out[1]).clone(), new THREE.Vector3(s.x + out[0] * 0.03, p.y + lift, s.z + out[1] * 0.03), shine.onWall)
      }
      // the light of a torch stands off its wall, or it would burn a white hole in it
      const off = s.kind === 'torch' ? 0.55 : 0
      const w = this.group.localToWorld(new THREE.Vector3(p.x + out[0] * off, p.y + lift + 0.1, p.z + out[1] * off))
      sources.push({ x: w.x, y: w.y, z: w.z, kind: s.kind, color, power: 0 })
    })
    this.sources = sources

    const lay = (l: FireLayer, lamps: readonly number[]): FireLayer => {
      this.layers.push(l)
      this.feeds.push({ lit: l.userData.lit, lamps })
      this.group.add(l)
      return l
    }
    if (pools.length) lay(makePools(pools, poolColor, shared), pools.map((p) => p.lamp))
    if (fires.length) lay(makeFlames(fires, style.flame, shared, noise), fireOf)
    if (sparky.length) this.sparks = lay(makeSparks(sparky, style.flame, shared, options.seed), sparkyOf)
    if (halos.length) lay(makeHalos(halos, haloColor, shared), halos.map((_, i) => i))
    this.group.traverse((o) => {
      // the game's own marks: at world height already, and nothing for the contact shading to look at
      o.userData.onTerrain = true
      if (o !== this.group) o.matrixAutoUpdate = false
    })
    for (const l of this.layers) l.userData.noAO = true
  }

  get lampCount(): number {
    return this.lamps.length
  }

  /** How many are burning. */
  get litCount(): number {
    return this.burning
  }

  /** Every lamp straight to where the hour wants it. */
  settle(darkness: number, hour: number): void {
    for (const l of this.lamps) settleLamp(l, darkness, hour)
  }

  step(darkness: number, hour: number, dt: number, time: number): void {
    let any = false
    this.burning = 0
    for (let i = 0; i < this.lamps.length; i++) {
      const lamp = this.lamps[i]
      stepLamp(lamp, darkness, hour, dt)
      if (lamp.on) this.burning++
      const v = lampLight(lamp, time)
      if (v !== this.light[i]) any = true
      this.light[i] = v
      this.sources[i].power = v * SHINE[lamp.kind].power
    }
    // by day nothing changes and nothing is sent
    if (!any) return
    for (const f of this.feeds) {
      const to = f.lit.array as Float32Array
      for (let k = 0; k < f.lamps.length; k++) to[k] = this.light[f.lamps[k]]
      f.lit.needsUpdate = true
    }
    const lit = this.light.some((v) => v > 0)
    for (const l of this.layers) l.visible = lit
  }

  /** 0..1 of the sparks. A count, so no shader is made. */
  setSparks(share: number): void {
    if (this.sparks) this.sparks.geometry.instanceCount = share > 0 ? this.sparks.userData.lit.count * SPARKS_EACH : 0
  }

  cost(): { calls: number; triangles: number } {
    let triangles = 0
    for (const f of this.fittings) triangles += (f.geometry.getAttribute('position').count / 3) * f.count
    for (const l of this.layers) triangles += l.geometry.instanceCount * 2
    return { calls: this.fittings.length + this.layers.length, triangles }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.group.removeFromParent()
    for (const f of this.fittings) {
      // the shape itself is shared: only this set's rows go
      for (const name of Object.keys(f.geometry.attributes)) if (name !== 'aLit' && name !== 'aSeed') f.geometry.deleteAttribute(name)
      f.geometry.dispose()
      f.dispose()
    }
    for (const l of this.layers) {
      l.geometry.dispose()
      l.material.dispose()
    }
    this.group.clear()
    dropFittings(this.faction)
    dropNoise()
  }
}
