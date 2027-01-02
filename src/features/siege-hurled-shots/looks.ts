// The shots of one fight's trebuchets and their pieces as they are drawn: two instanced meshes, one material, one program, made
// with the engines (behind the loading screen in a siege). What trails and bursts comes out of the game's own pool of cards.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { rockMaterial } from '../../game/earth-visuals.ts'
import { plumes } from '../../game/plumes.ts'
import { TREBUCHET, shotAt, tip, type Engine, type Shot } from '../siege-ram-catapult/rules.ts'
import { EACH, HURLED, LOOKS, P, Pieces, sunk } from './rules.ts'
import { pieceShape, shotShape } from './shapes.ts'

type Ground = (x: number, z: number) => number
type State = Shot['state']

/** Most shots drawn: as many as `ShotField` holds, and one in the sling of each engine. */
const SHOTS = 16

/** One program for all four: what differs is at the corners and in `uHurled` (x ice, y how bright it glows, z how rough). */
function material(f: FactionId): { mat: THREE.MeshStandardMaterial; now: THREE.Vector3 } {
  // (the scanned boulder's pictures are the game's: already in memory, and never let go of here)
  const own = rockMaterial()
  const mat = new THREE.MeshStandardMaterial({ name: 'siege-hurled', map: own.map, normalMap: own.normalMap, vertexColors: true, roughness: 1, metalness: 0 })
  mat.normalScale.setScalar(f === 'tide' ? 0.35 : 1.1)
  const now = new THREE.Vector3(f === 'tide' ? 1 : 0, 1, f === 'tide' ? 0.3 : f === 'flame' ? 0.78 : 0.95)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHurled = { value: now }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aHurled; varying vec2 vHurled;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHurled = aHurled;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHurled; uniform vec3 uHurled; float hurledGrain;')
      .replace('#include <map_fragment>', /* glsl */ `
      {
        vec3 t = texture2D(map, vMapUv).rgb;
        // (0.5: as light as the scan is on the whole)
        hurledGrain = clamp(dot(t, vec3(0.3, 0.59, 0.11)) * 1.9, 0.0, 1.0);
        // of the scan its light and dark, and a little of its colour; ice keeps only the finest of it, as frost and cracks
        vec3 rock = mix(vec3(hurledGrain), t * 1.9, 0.3) * 1.25;
        vec3 ice = mix(vec3(0.34, 0.56, 0.7), vec3(0.72), smoothstep(0.42, 0.78, hurledGrain));
        diffuseColor.rgb *= mix(rock, ice, uHurled.x) * mix(1.12, 0.62, smoothstep(0.35, 0.95, vHurled.x) * (1.0 - uHurled.x));
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(uHurled.z + (hurledGrain - 0.5) * 0.35, 0.06, 1.0);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      {
        // embers down in the cracks of the crust, whitest where they lie deepest
        float hot = smoothstep(0.1, 0.85, vHurled.y * (1.35 - hurledGrain * 1.2)) * uHurled.y;
        totalEmissiveRadiance += mix(vec3(0.9, 0.1, 0.01), vec3(2.6, 1.0, 0.24), hot * hot) * hot * 1.7;
        // light that has come through the ice
        float rim = 1.0 - abs(dot(normalize(vViewPosition), normal));
        totalEmissiveRadiance += uHurled.x * vec3(0.02, 0.06, 0.085) * (0.5 + rim * rim * 1.6);
      }`)
  }
  mat.customProgramCacheKey = () => 'siege-hurled'
  return { mat, now }
}

export class HurledShots {
  readonly group = new THREE.Group()
  readonly pieces = new Pieces()
  /** shots that broke on the ground so far */
  struck = 0
  private readonly shots: THREE.InstancedMesh
  private readonly bits: THREE.InstancedMesh
  private readonly mat: THREE.MeshStandardMaterial
  private readonly look: THREE.Vector3
  private readonly faction: FactionId
  private readonly ground: Ground
  private readonly was: { state: State; t: number }[] = []
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly lay = new THREE.Quaternion()
  private readonly axis = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly at = { x: 0, y: 0, z: 0 }
  private owed = 0
  private time = 0

  constructor(parent: THREE.Object3D, faction: FactionId, ground: Ground) {
    this.faction = faction
    this.ground = ground
    const { mat, now } = material(faction)
    this.mat = mat
    this.look = now
    this.group.name = 'siege-hurled-shots'
    const make = (name: string, g: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, n)
      o.name = name
      // (never left out, so that its shader is ready before the first shot; with none of them it draws nothing)
      o.count = 0
      o.frustumCulled = false
      o.castShadow = o.receiveShadow = true
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(o)
      return o
    }
    this.shots = make('siege-hurled', shotShape(faction, HURLED.detail), SHOTS)
    this.bits = make('siege-hurled-pieces', pieceShape(faction, HURLED.chip), HURLED.most)
    parent.add(this.group)
  }

  update(dt: number, engines: readonly Engine[], shots: readonly Shot[]): void {
    this.time += dt
    this.owed = Math.min(3, this.owed + dt * HURLED.trail)
    const puffs = Math.floor(this.owed)
    this.owed -= puffs
    // (coals breathe)
    this.look.y = 0.86 + Math.sin(this.time * 7.3) * 0.09 + Math.sin(this.time * 17.9) * 0.05
    this.shots.count = 0
    for (let i = 0; i < engines.length; i++) {
      const e = engines[i]
      if (e.kind === 'trebuchet' && e.shot && e.state === 'working') this.sling(e, puffs)
    }
    for (let i = 0; i < shots.length; i++) this.shot(shots[i], i, dt, puffs)
    if (this.shots.count) this.shots.instanceMatrix.needsUpdate = true
    this.pieces.step(dt)
    this.lie()
  }

  /** In the sling, while the ground is marked. */
  private sling(e: Engine, puffs: number): void {
    tip(e, this.at)
    const y = (this.at.y += this.ground(e.x, e.z) + HURLED.lies * (1 - e.arm))
    this.lay.setFromAxisAngle(this.up, e.yaw)
    this.put()
    if (puffs && this.faction === 'flame') plumes()?.flame(this.at.x, y + 0.2, this.at.z, 0, 0.6, 0, 0.45, 0.8, y - 5)
  }

  private shot(s: Shot, i: number, dt: number, puffs: number): void {
    const was = (this.was[i] ??= { state: 'idle', t: 0 })
    // (struck, not called off in the air: the fight says neither, but the first only comes at the end of its flight)
    if (was.state === 'air' && s.state !== 'air' && was.t + dt * 1.5 + 0.05 >= TREBUCHET.flight) this.strike(s)
    was.state = s.state
    was.t = s.t
    if (s.state !== 'air') return
    const { at } = this
    shotAt(s, at)
    const dx = s.x - s.fromX, dz = s.z - s.fromZ
    const far = Math.sqrt(dx * dx + dz * dz) || 1
    const wx = dx / far, wz = dz / far
    // over its own front, as a thing thrown by a long arm goes
    this.lay.setFromAxisAngle(this.up, Math.atan2(wx, wz))
    this.q.setFromAxisAngle(this.axis.set(wz, 0, -wx), s.t * LOOKS[this.faction].spin * Math.PI * 2)
    this.lay.premultiply(this.q)
    this.put()
    if (puffs) this.trail(at.x, at.y, at.z, dx / TREBUCHET.flight, dz / TREBUCHET.flight)
  }

  /** What comes off it: it hangs where it came off, while the shot goes on. */
  private trail(x: number, y: number, z: number, vx: number, vz: number): void {
    const cards = plumes()
    if (!cards) return
    const a = (Math.random() - 0.5) * 0.7, b = (Math.random() - 0.5) * 0.7, floor = y - 40
    if (this.faction === 'flame') {
      cards.flame(x + a, y + b, z - a, vx * 0.45, 0.4, vz * 0.45, 0.42, 1.15, floor, 2.1)
      cards.smoke(x + b, y + 0.2, z + a, vx * 0.1, 0.5, vz * 0.1, 1.5, 1.2, floor, 0x3a322d, 0.5, 0.5)
    } else if (this.faction === 'gale') {
      cards.wisp(x + a, y + b, z - a, vx * 0.55, b, vz * 0.55, 0.6, 0.9, floor, 5, 0xf2ead8, 0.8)
      cards.smoke(x - a, y - b, z + a, vx * 0.12, 0.1, vz * 0.12, 1, 1.1, floor, 0xd2b98a, 0.45, 0.1)
    } else if (this.faction === 'tide') cards.smoke(x + a, y + b, z - a, vx * 0.15, -0.3, vz * 0.15, 0.8, 0.85, floor, 0xe6f5fb, 0.4, -0.5)
    // (crumbs of the field it was torn from)
    else cards.smoke(x + a, y + b, z - a, vx * 0.12, -0.4, vz * 0.12, 0.95, 0.8, floor, 0x86745c, 0.42, -0.8)
  }

  private strike(s: Shot): void {
    this.struck++
    const y = s.y + this.ground(s.x, s.z)
    const dx = s.x - s.fromX, dz = s.z - s.fromZ
    const far = Math.sqrt(dx * dx + dz * dz) || 1
    const cards = plumes()
    const { pieces } = LOOKS[this.faction]
    // (fewer on a slow device, as with every burst; never less than half)
    this.pieces.shatter(this.faction, s.x, y, s.z, dx / far, dz / far, s.y > 1, cards ? Math.max(pieces >> 1, cards.count(pieces)) : pieces, this.ground, Math.random)
    if (cards && this.faction === 'stone') for (let i = cards.count(9); i > 0; i--) {
      const a = Math.random() * Math.PI * 2, v = 2.5 + Math.random() * 3
      cards.smoke(s.x + Math.sin(a) * 0.5, y + 0.4, s.z + Math.cos(a) * 0.5, Math.sin(a) * v, 0.6 + Math.random() * 1.4, Math.cos(a) * v, 1.3, 1.6, y, 0x9a8769, 0.5)
    }
  }

  /** One at `at`, turned as `lay` (not handed about: that would leave numbers behind in every picture). */
  private put(): void {
    const o = this.shots
    if (o.count >= SHOTS) return
    o.setMatrixAt(o.count, this.m.compose(this.p.copy(this.at as THREE.Vector3), this.lay, this.s.setScalar(HURLED.size)))
    o.count++
  }

  private lie(): void {
    const { d, count } = this.pieces
    this.bits.count = count
    if (!count) return
    // (written out: a vector or a broken number handed about is garbage for each piece in each picture)
    const m = this.bits.instanceMatrix.array
    for (let i = 0; i < count; i++) {
      const o = i * EACH, k = i * 16
      const x = d[o + P.ax], y = d[o + P.ay], z = d[o + P.az]
      const sin = Math.sin(d[o + P.turn]), cos = Math.cos(d[o + P.turn]), t = 1 - cos
      const r = d[o + P.size]
      const w = r * d[o + P.wide], h = r * 0.85, l = r * d[o + P.long]
      m[k] = (t * x * x + cos) * w
      m[k + 1] = (t * x * y + sin * z) * w
      m[k + 2] = (t * x * z - sin * y) * w
      m[k + 4] = (t * x * y - sin * z) * h
      m[k + 5] = (t * y * y + cos) * h
      m[k + 6] = (t * y * z + sin * x) * h
      m[k + 8] = (t * x * z + sin * y) * l
      m[k + 9] = (t * y * z - sin * x) * l
      m[k + 10] = (t * z * z + cos) * l
      m[k + 12] = d[o + P.x]
      m[k + 13] = d[o + P.y] - sunk(d[o + P.age]) * r * 1.8
      m[k + 14] = d[o + P.z]
      m[k + 3] = m[k + 7] = m[k + 11] = 0
      m[k + 15] = 1
    }
    this.bits.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.shots, this.bits]) {
      o.geometry.dispose()
      o.dispose()
    }
    this.mat.dispose()
  }
}
