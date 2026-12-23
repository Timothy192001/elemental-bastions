// Draws Earth's jump pillar (pillar-look.ts says how it moves, bending-earth-geo.ts cuts it): the column of layered
// rock that comes up under the feet, the collar of torn ground round it, and what flies off them. Two pillars at most,
// one a bender, made once and in the scene from the start, so a launch builds and compiles nothing.
import * as THREE from 'three'
import { collarShape, pillarBoardShape, pillarShape, triangles } from './bending-earth-geo.ts'
import { patchRock, rockMaterial, type EarthVisuals } from './earth-visuals.ts'
import type { FxBus } from './fx.ts'
import { BOOST } from './jump-boost.ts'
import { PILLAR_LENGTH, PILLAR_LOOK as L, collarUp, pillarStands, pillarTop } from './pillar-look.ts'
import { surfaceAt } from './terrain.ts'

interface Uniforms {
  /** the field's paint here (linear), and how far up it is splashed (m, from the ground) */
  uField: { value: THREE.Color }
  uFoot: { value: number }
}

/**
 * The layered rock: the scanned stone three ways round (`patchRock`), each bed's own colour, thin laminae that wander
 * and pinch out, a normal bent at every lamina so they catch the light, dull soil against glinting quartz, and the
 * ground's own paint splashed up from the foot.
 */
function strataMaterial(): { mat: THREE.MeshStandardMaterial; u: Uniforms } {
  const mat = rockMaterial().clone()
  mat.color.setHex(0xa39a8c)
  mat.normalScale.set(1.7, 1.7)
  mat.vertexColors = true
  const u: Uniforms = { uField: { value: new THREE.Color(0.2, 0.17, 0.1) }, uFoot: { value: 0 } }
  patchRock(mat)
  const rock = mat.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => {
    rock.call(mat, sh, r)
    Object.assign(sh.uniforms, u)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGround;\nvarying float vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vGround;
        uniform vec3 uField;
        uniform float uFoot;
        float ebLam(vec3 p) {
          float w = sin(p.x * 3.1 + p.z * 2.3) * 0.045 + sin(p.z * 5.7 - p.x * 4.3 + p.y) * 0.02;
          float y = p.y + w;
          float a = sin(y * 31.0) * 0.5 + 0.5;
          float b = sin(y * 73.0 + sin(p.x * 2.0) * 2.0) * 0.5 + 0.5;
          return a * a * 0.62 + b * b * b * 0.38;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lam = ebLam(vRockP);
        float upright = 1.0 - smoothstep(0.45, 0.85, abs(vRockN.y));
        float stone = 1.0 - clamp(vRock.z, 0.0, 1.0);
        float px = 1.0 - smoothstep(0.012, 0.05, fwidth(vRockP.y)); // (gone before it can shimmer)
        diffuseColor.rgb *= mix(1.0, 0.74 + 0.46 * lam, upright * stone * px);
        // rust that has run down from the iron beds
        float run = smoothstep(0.62, 0.95, sin(vRockP.x * 9.0 + sin(vRockP.z * 7.0) * 1.6) * 0.5 + 0.5) * smoothstep(0.2, 0.9, sin(vRockP.y * 1.7 + 0.8) * 0.5 + 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.22, 0.74, 0.5), run * upright * stone * 0.5);
        // the field: whatever the ground is painted here, worked into the rock from the foot up
        float grain = fract(sin(dot(floor(vRockP * 26.0), vec3(12.99, 78.23, 37.72))) * 43758.5);
        float foot = 1.0 - smoothstep(0.0, 0.85, vRockP.y - uFoot + (lam - 0.5) * 0.35 + (grain - 0.5) * 0.12);
        float field = clamp(max(vGround, foot * 0.8), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uField * (0.72 + 0.5 * grain + 0.25 * lam), field);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(0.97 - 0.3 * vRock.y - 0.16 * lam * upright, 1.0, max(field, clamp(vRock.z, 0.0, 1.0))), 0.45, 1.0);
        if (grain > 0.985) roughnessFactor = 0.34;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // each lamina stands out a little over the one under it
          vec3 upv = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float d = ebLam(vRockP + vec3(0.0, 0.012, 0.0)) - lam;
          normal = normalize(normal - upv * d * 0.85 * upright * stone * px * (1.0 - field));
        }`)
  }
  mat.customProgramCacheKey = () => 'eb-strata'
  return { mat, u }
}

class Pillar {
  readonly root = new THREE.Group()
  readonly column: THREE.Mesh
  readonly collar: THREE.Mesh
  /** the fighter it threw (-1 = nobody: free) */
  by = -1
  t = 0
  high = 0
  top = 0
  /** seconds since it was all the way up, and since it was gone */
  full = -1
  gone = 0
  ground = 0
  acc = 0
  tint = 0
  /** the second jump's surge of rock: a pillar that is soon gone again; how long it and its collar take (s) */
  surge = false
  stand: number = L.stand
  sink: number = L.sink
  collarStay: number = L.collarStay
  collarSink: number = L.collarSink

  /** How much of the column stands (0..1). */
  get stands(): number {
    return this.full < 0 ? 1 : pillarStands(this.full, this.stand, this.sink)
  }

  constructor(column: THREE.BufferGeometry, collar: THREE.BufferGeometry, readonly look: ReturnType<typeof strataMaterial>, flat: THREE.Material) {
    this.column = new THREE.Mesh(column, look.mat)
    this.collar = new THREE.Mesh(collar, flat)
    for (const m of [this.column, this.collar]) {
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      this.root.add(m)
    }
    this.root.visible = false
  }
}

export class PillarVisuals {
  private readonly pool: Pillar[] = []
  private readonly flats: ReturnType<typeof strataMaterial>[] = []
  private readonly board: ReturnType<typeof strataMaterial>
  readonly slab: THREE.Mesh
  readonly made = { pillars: 0, surges: 0, tris: 0 }

  constructor(scene: THREE.Scene, private readonly earth: EarthVisuals, private readonly dust: FxBus) {
    const column = pillarShape()
    const collar = collarShape()
    this.made.tris = triangles(column) + triangles(collar)
    for (let i = 0; i < 3; i++) {
      const flat = strataMaterial()
      this.flats.push(flat)
      const p = new Pillar(column, collar, strataMaterial(), flat.mat)
      // (the collar and the slab have the paint where their own corners say)
      flat.u.uFoot.value = -9
      this.pool.push(p)
      scene.add(p.root)
    }
    this.board = strataMaterial()
    this.board.u.uFoot.value = -9
    this.slab = new THREE.Mesh(pillarBoardShape(), this.board.mat)
    this.slab.castShadow = this.slab.receiveShadow = true
    this.slab.visible = false
    scene.add(this.slab)
  }

  /** The slab torn out of the field at (x, z). */
  tear(x: number, z: number): void {
    this.board.u.uField.value.setHex(this.earth.groundTint(x, z))
  }

  /** The ground throws `by` up: a pillar `high` m tall at (x, z), leaning the way (vx, vz) they go. */
  launch(by: number, x: number, z: number, high: number, vx: number, vz: number): void {
    this.raise(by, x, z, high, vx, vz, L.lean, 1)
    this.made.pillars++
    // the burst: the ground cracks, stones and gravel go out all round, sand after them
    const g = surfaceAt(x, z)
    const e = this.earth
    e.crack(x, z, 6.4, Math.random() * 6)
    e.crater(x, z, 4.6)
    e.chunksAt(x, g + 0.35, z, L.boulders, 0.32, 4.2, 5.4)
    e.chunksAt(x, g + 0.3, z, L.pebbles, 0.1, 6.2, 6.4)
    e.grit(x, g + 0.2, z, 34, 5.6, 5.5)
    e.dustBurst(x, z, L.burst, 2.6, 1.25)
  }

  /** The second jump: the ground kicks up under `by` once, `high` m, and is gone again right after. */
  surge(by: number, x: number, z: number, high: number, vx: number, vz: number): void {
    const S = BOOST.surge
    const p = this.raise(by, x, z, high, vx, vz, S.lean, S.girth)
    p.surge = true
    p.stand = S.stand
    p.sink = S.sink
    p.collarStay = S.collarStay
    p.collarSink = S.collarSink
    this.made.surges++
    const g = surfaceAt(x, z)
    const e = this.earth
    e.crack(x, z, 4.6, Math.random() * 6)
    e.crater(x, z, 3.2)
    // slabs and stones fly up beside it, gravel and sand go out along the ground
    e.chunksAt(x, g + 0.5, z, 7, 0.26, 2.6, 7)
    e.chunksAt(x, g + 0.3, z, 18, 0.1, 4.2, 6.6)
    e.grit(x, g + 0.2, z, 24, 4.4, 5)
    e.dustBurst(x, z, 12, 2.4, 1)
  }

  private raise(by: number, x: number, z: number, high: number, vx: number, vz: number, lean: number, girth: number): Pillar {
    // one column a bender: what still stands of the one before goes back at once
    for (const q of this.pool) {
      if (q.by !== by || q.gone > 0) continue
      q.stand = 0
      q.sink = 0.16
      q.high = q.top
      q.full = Math.min(Math.max(0, q.full), 0.1)
      q.collarStay = 0
      q.collarSink = 0.4
    }
    const p = this.pool.find((q) => q.by < 0) ?? this.pool.reduce((a, b) => (a.t > b.t ? a : b))
    const g = surfaceAt(x, z)
    Object.assign(p, { by, t: 0, high, top: 0, full: -1, gone: 0, ground: g, acc: 0, tint: this.earth.groundTint(x, z), surge: false, stand: L.stand, sink: L.sink, collarStay: L.collarStay, collarSink: L.collarSink })
    p.root.position.set(x, g, z)
    p.root.scale.set(girth, 1, girth)
    p.root.visible = true
    const run = Math.min(1, Math.hypot(vx, vz) / 10) * lean
    const d = Math.hypot(vx, vz) || 1
    p.column.rotation.set((vz / d) * run, 0, (-vx / d) * run)
    // another side of it each time
    p.column.rotateY(Math.random() * Math.PI * 2)
    p.collar.rotation.y = Math.random() * Math.PI * 2
    p.look.u.uField.value.setHex(p.tint)
    this.flats[this.pool.indexOf(p)].u.uField.value.setHex(p.tint)
    this.place(p)
    return p
  }

  private place(p: Pillar): void {
    const stands = p.top * p.stands
    // (its foot goes down into the ground as it comes up: it is as long as it is, only more or less of it shows)
    const c = p.column
    c.position.set(0, 0, 0)
    c.visible = stands > 0.02
    c.translateY(stands - PILLAR_LENGTH)
    p.look.u.uFoot.value = PILLAR_LENGTH - stands
    const k = collarUp(p.t, p.gone, p.collarStay, p.collarSink)
    p.collar.visible = k > 0.01
    p.collar.position.y = -0.62 * (1 - k)
    p.collar.scale.set(0.62 + 0.38 * k, Math.max(0.05, k), 0.62 + 0.38 * k)
  }

  /** Warm dust going up along the column (or down with it). */
  private plume(p: Pillar, dt: number, rate: number, up: number, at: number): void {
    p.acc += this.earth.count(rate) * dt
    for (; p.acc >= 1; p.acc--) {
      const a = Math.random() * Math.PI * 2
      const r = 0.8 + Math.random() * 0.5
      const x = p.root.position.x + Math.cos(a) * r
      const z = p.root.position.z + Math.sin(a) * r
      // sand out of the warm beds, not the grey of a road
      const sand = Math.random() < 0.6 ? 0xc9a06a : 0xb58a5c
      this.dust.dust(x, p.ground + 0.2 + Math.random() * at, z, Math.cos(a) * (0.7 + Math.random() * 1.3), up * (0.5 + Math.random() * 0.8), Math.sin(a) * (0.7 + Math.random() * 1.3), 1.2 + Math.random() * 1.1, 24 + Math.random() * 26, sand, p.ground)
    }
  }

  /** `feet(by)`: how high the one it threw is now (m above the ground), or null when that is nobody's business any more. */
  update(dt: number, feet: (by: number) => number | null): void {
    for (const p of this.pool) {
      if (p.by < 0) continue
      p.t += dt
      const { x, z } = p.root.position
      if (p.full < 0) {
        const was = p.top
        p.top = pillarTop(p.top, feet(p.by) ?? p.high, p.high, dt)
        this.plume(p, dt, L.plume, 4.2, p.top * 0.8)
        // gravel shaken off its ledges while it grinds upward
        if (Math.random() < dt * 26) this.earth.chunksAt(x, p.ground + p.top * (0.4 + Math.random() * 0.5), z, 1, 0.09, 2.6, 0.6)
        if (p.top >= p.high && was < p.high) {
          p.full = 0
          this.earth.grit(x, p.ground + p.top, z, 12, 2.6, 1.6)
        }
      } else {
        const was = p.stands
        p.full += dt
        const now = p.stands
        if (now < 1 && now > 0) {
          this.plume(p, dt, L.crumble, 0.9, 0.4)
          if (Math.random() < dt * 20) this.earth.chunksAt(x, p.ground + p.top * now * Math.random(), z, 1, 0.2, 2, 0.4)
        }
        if (now <= 0) {
          if (was > 0) this.earth.dustBurst(x, z, 10, 1.9, 1.1)
          p.gone += dt
        }
      }
      this.place(p)
      if (p.gone > p.collarStay + p.collarSink) this.free(p)
    }
  }

  private free(p: Pillar): void {
    p.by = -1
    p.root.visible = false
  }

  clear(): void {
    for (const p of this.pool) this.free(p)
    this.slab.visible = false
  }

  /** Columns that stand now, by whom, and how high the highest is (the test hook). */
  info(): { up: number; by: number[]; high: number; made: number; surges: number; tris: number } {
    const up = this.pool.filter((p) => p.by >= 0 && p.column.visible)
    return { up: up.length, by: up.map((p) => p.by), high: Math.max(0, ...up.map((p) => p.top * p.stands)), made: this.made.pillars, surges: this.made.surges, tris: this.made.tris }
  }
}
