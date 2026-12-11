// Drawing the horde (Fortress Siege, "The horde" in docs/fortress-siege-plan.md): hundreds of ashigaru.
//
// The bodies are crowd soldiers (crowd.ts: one baked element captain, instanced, a few draws per part whatever
// their number) in the Hollow Legion's iron and bone, with NO violet glow: the glow marks the few real benders,
// so the player can tell at a glance whom to mow through. What makes them foot soldiers and not benders is
// what they carry, drawn as four more instanced meshes (four draws for the whole horde):
//   - a katana in the right fist (swordsmen) or a tall yumi in the left (archers), placed each frame on the
//     fist frames the crowd bakes with its clips (`Crowd.gripAt`);
//   - a jingasa, the ashigaru's flat lacquered war hat, on every head;
//   - arrows, in flight and stuck in the ground.
// One shared vertex-coloured material, no new lights, no textures. `warm` compiles it with the menu warm-up.

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Crowd } from './crowd.ts'
import type { ElementId } from './elements.ts'
import { bodySink } from './bodies.ts'
import { H_DEAD, H_FREE, HORDE, hordePose, type Horde } from './horde.ts'

export const HORDE_LOOK = {
  /** the baked captains the horde wears (two, so near soldiers fill two crowd bands, not one) */
  els: ['earth', 'water'] as readonly ElementId[],
  /** the Legion tint (legion-look.ts): 2 = black lacquer armour (Tim: "black samurai armor"; 1 would be iron and bone) */
  tint: 2,
  /** lacquer, steel, bone, wood (sRGB hex) */
  /** sashimono back banners: share of soldiers wearing one, pole and flag size (m), the flag's bow, where on the back */
  banner: { lean: 0.07, leanMax: 0.38, sway: 0.05, share: 0.6, pole: 1.25, w: 0.3, h: 0.78, bow: 0.05, down: 0.42, back: 0.17 },
  colours: { lacquer: 0x1d1b22, rim: 0x6b2a22, steel: 0xc9ced6, wrap: 0x221a18, tsuba: 0x8a7444, bow: 0x2a1a12, band: 0xd8d0bc, string: 0xe8e0cc, shaft: 0x8a6a44, fletch: 0xd8d0bc },
} as const

function coloured(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex)
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  const out = g.index ? g.toNonIndexed() : g
  if (out !== g) {
    const m = out.getAttribute('position').count
    const col2 = new Float32Array(m * 3)
    for (let i = 0; i < m; i++) { col2[i * 3] = c.r; col2[i * 3 + 1] = c.g; col2[i * 3 + 2] = c.b }
    out.setAttribute('color', new THREE.BufferAttribute(col2, 3))
    out.deleteAttribute('uv')
    return out
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.deleteAttribute('uv')
  return g
}

function at(g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0): THREE.BufferGeometry {
  if (rx) g.rotateX(rx)
  if (rz) g.rotateZ(rz)
  g.translate(x, y, z)
  return g
}

/** Katana along +y from the grip (the fist frame's origin): handle below, guard, a slightly curved blade. */
export function katanaGeometry(): THREE.BufferGeometry {
  const C = HORDE_LOOK.colours
  const parts = [
    coloured(at(new THREE.CylinderGeometry(0.017, 0.017, 0.26, 6), 0, -0.04, 0), C.wrap),
    coloured(at(new THREE.CylinderGeometry(0.038, 0.038, 0.01, 10), 0, 0.095, 0), C.tsuba),
  ]
  // the blade in three short boxes bending back a little (the curve of a katana)
  for (let k = 0; k < 3; k++) {
    const y0 = 0.1 + k * 0.23
    parts.push(coloured(at(new THREE.BoxGeometry(0.008, 0.24, 0.03 - k * 0.004), 0, y0 + 0.12, -0.004 * k * k, -0.03 * k), C.steel))
  }
  return mergeGeometries(parts)!
}

/** Yumi: 2.2 m, held a third of the way up (the grip at the origin), limbs curving forward (+z), and its string. */
export function yumiGeometry(): THREE.BufferGeometry {
  const C = HORDE_LOOK.colours
  const pts: THREE.Vector3[] = []
  const lo = -0.72, hi = 1.48
  for (let k = 0; k <= 10; k++) {
    const y = lo + ((hi - lo) * k) / 10
    const u = (y - lo) / (hi - lo)
    pts.push(new THREE.Vector3(0, y, 0.16 * Math.sin(Math.PI * u) - 0.04))
  }
  const limb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.015, 5, false)
  const len = hi - lo
  const string = at(new THREE.CylinderGeometry(0.003, 0.003, len, 3), 0, (hi + lo) / 2, -0.04)
  return mergeGeometries([coloured(limb, C.bow), coloured(string, C.string), coloured(at(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 6), 0, 0, 0.11), C.band)])!
}

/** Jingasa: a wide shallow cone sitting on the head frame's origin, a red rim. */
export function jingasaGeometry(): THREE.BufferGeometry {
  const C = HORDE_LOOK.colours
  const cone = at(new THREE.ConeGeometry(0.29, 0.11, 14, 1, false), 0, 0.015, 0)
  const rim = at(new THREE.CylinderGeometry(0.295, 0.295, 0.016, 14, 1, true), 0, -0.045, 0)
  return mergeGeometries([coloured(cone, C.lacquer), coloured(rim, C.rim)])!
}

/**
 * Sashimono: the back banner of a foot soldier. The pole stands from the origin (between the shoulder blades),
 * an L-frame holds a tall narrow flag, dyed the Hollow's dark red with a bone ring, bowed a little by the wind.
 * Both faces are drawn (two sheets), so the gear's one front-sided material can draw it.
 */
export function sashimonoGeometry(): THREE.BufferGeometry {
  const C = HORDE_LOOK.colours
  const F = HORDE_LOOK.banner
  const pole = at(new THREE.CylinderGeometry(0.011, 0.013, F.pole, 4), 0, F.pole / 2, 0)
  const bar = at(new THREE.CylinderGeometry(0.008, 0.008, F.w + 0.04, 3), F.w / 2, F.pole - 0.03, 0, 0, Math.PI / 2)
  const sheet = (face: number) => {
    const g = new THREE.PlaneGeometry(F.w, F.h, 1, 3)
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const v = (pos.getY(i) + F.h / 2) / F.h // 0 bottom .. 1 top
      pos.setZ(i, -F.bow * Math.sin(Math.PI * v) * face - 0.004 * face)
    }
    if (face < 0) g.rotateY(Math.PI)
    return coloured(at(g, F.w / 2 + 0.012, F.pole - 0.04 - F.h / 2, 0), C.rim)
  }
  // the mon: a bone ring on both faces, near the top
  const ring = (face: number) => coloured(at(new THREE.RingGeometry(0.06, 0.085, 10).rotateY(face < 0 ? Math.PI : 0), F.w / 2 + 0.012, F.pole - 0.04 - F.h * 0.24, -(F.bow + 0.012) * face), C.band)
  return mergeGeometries([coloured(pole, C.bow), coloured(bar, C.bow), sheet(1), sheet(-1), ring(1), ring(-1)])!
}

/** Arrow along +y with its point at the origin. */
export function arrowGeometry(): THREE.BufferGeometry {
  const C = HORDE_LOOK.colours
  return mergeGeometries([
    coloured(at(new THREE.CylinderGeometry(0.006, 0.006, 0.82, 4), 0, -0.41, 0), C.shaft),
    coloured(at(new THREE.ConeGeometry(0.012, 0.05, 4), 0, -0.02, 0), C.steel),
    coloured(at(new THREE.BoxGeometry(0.002, 0.12, 0.035), 0, -0.76, 0), C.fletch),
    coloured(at(new THREE.BoxGeometry(0.035, 0.12, 0.002), 0, -0.76, 0), C.fletch),
  ])!
}

const M = new Float32Array(16)
/** a bow's frame: the left fist's place, but standing nearly upright (the fist's own axis lies flat in the stance) */
const BOW = new Float32Array(16)
const BOW_TILT = 0.18
/** a back banner's frame: upright on the soldier's back below the head */
const BACK = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])
const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1)

/** out[o..o+16] = A (soldier matrix, `M`) x the grip frame g[go..go+16] (both column-major). */
function mulInto(out: Float32Array, o: number, a: Float32Array, g: Float32Array, go: number): void {
  for (let c = 0; c < 4; c++) {
    const b0 = g[go + c * 4], b1 = g[go + c * 4 + 1], b2 = g[go + c * 4 + 2], b3 = g[go + c * 4 + 3]
    for (let r = 0; r < 4; r++) out[o + c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3
  }
}

export class HordeVisuals {
  readonly sword: THREE.InstancedMesh
  readonly bow: THREE.InstancedMesh
  readonly hat: THREE.InstancedMesh
  readonly arrow: THREE.InstancedMesh
  readonly banner: THREE.InstancedMesh
  private crowd: Crowd
  private group = new THREE.Group()
  private ready = false
  /** soldiers drawn last frame */
  drawn = 0

  constructor(scene: THREE.Scene, crowd: Crowd, slots: number = HORDE.cap.desktop) {
    this.crowd = crowd
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 })
    mat.name = 'horde-gear'
    const make = (g: THREE.BufferGeometry, n: number, name: string, shadow: boolean) => {
      const m = new THREE.InstancedMesh(g, mat, n)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.count = 0
      m.frustumCulled = false // culled one by one with the crowd soldier carrying it
      m.castShadow = shadow
      m.receiveShadow = false
      m.name = name
      this.group.add(m)
      return m
    }
    this.sword = make(katanaGeometry(), slots, 'horde-swords', true)
    this.bow = make(yumiGeometry(), slots, 'horde-bows', true)
    this.hat = make(jingasaGeometry(), slots, 'horde-hats', true)
    this.arrow = make(arrowGeometry(), HORDE.arrows, 'horde-arrows', false)
    this.banner = make(sashimonoGeometry(), slots, 'horde-banners', false)
    this.group.name = 'horde'
    scene.add(this.group)
  }

  /** Bake the horde's crowd soldiers (once; the menu warm-up can start it). */
  async prepare(): Promise<boolean> {
    const ok = await Promise.all(HORDE_LOOK.els.map((e) => this.crowd.prepare(e)))
    this.ready = ok.every(Boolean)
    return this.ready
  }

  /**
   * Draw the horde this frame: call between `crowd.begin(camera)` and `crowd.end()`. `ground(x, z)` is the
   * drawn ground's height (`surfaceAt`).
   */
  draw(h: Horde, ground: (x: number, z: number) => number): void {
    let ns = 0, nb = 0, nh = 0, nf = 0
    const F = this.banner.instanceMatrix.array as Float32Array
    const LB = HORDE_LOOK.banner
    const now = performance.now() / 1000
    this.drawn = 0
    const S = this.sword.instanceMatrix.array as Float32Array
    const B = this.bow.instanceMatrix.array as Float32Array
    const H = this.hat.instanceMatrix.array as Float32Array
    if (this.ready) {
      const els = HORDE_LOOK.els
      for (let i = 0; i < h.n; i++) {
        const st = h.state[i]
        if (st === H_FREE) continue
        const el = els[i % els.length]
        const dur = this.crowd.clipLengths(el)
        const grips = this.crowd.grips(el)
        if (!dur || !grips) continue
        const pose = hordePose(h, i)
        const t = pose.share ? pose.t * dur[pose.clip] : pose.t
        const x = h.x[i], z = h.z[i]
        const y = ground(x, z) - (st === H_DEAD ? bodySink(h.deadT[i]) : 0)
        const bow = h.kind[i] === 1
        const sc = bow ? HORDE.stats.bow.size : HORDE.stats.sword.size
        const yaw = h.yaw[i]
        // a pale flash while staggered, as the crowd does for hits; never the benders' violet
        const flash = h.stagger[i] > 0 ? 0.25 * (h.stagger[i] / HORDE.stagger) : 0
        if (!this.crowd.add(el, x, y, z, yaw, sc, pose.clip, t, flash, flash, flash, HORDE_LOOK.tint)) continue
        this.drawn++
        const c = Math.cos(yaw) * sc, s = Math.sin(yaw) * sc
        M[0] = c; M[1] = 0; M[2] = -s; M[3] = 0
        M[4] = 0; M[5] = sc; M[6] = 0; M[7] = 0
        M[8] = s; M[9] = 0; M[10] = c; M[11] = 0
        M[12] = x; M[13] = y; M[14] = z; M[15] = 1
        const hand = this.crowd.gripAt(el, pose.clip, t, bow ? 1 : 0)
        if (bow) {
          // upright, leaning out to the soldier's left (-x) a little, string toward the soldier (+z... the bow faces ahead)
          const ct = Math.cos(BOW_TILT), st2 = Math.sin(BOW_TILT)
          BOW[0] = ct; BOW[1] = st2; BOW[2] = 0; BOW[3] = 0
          BOW[4] = -st2; BOW[5] = ct; BOW[6] = 0; BOW[7] = 0
          BOW[8] = 0; BOW[9] = 0; BOW[10] = 1; BOW[11] = 0
          BOW[12] = grips[hand + 12]; BOW[13] = grips[hand + 13]; BOW[14] = grips[hand + 14]; BOW[15] = 1
          mulInto(B, nb++ * 16, M, BOW, 0)
        }
        else mulInto(S, ns++ * 16, M, grips, hand)
        const head = this.crowd.gripAt(el, pose.clip, t, 2)
        mulInto(H, nh++ * 16, M, grips, head)
        // the back banner hangs off the head's place, upright (not every soldier wears one; never the fallen)
        if (st !== H_DEAD && ((i * 0.618034) % 1) < LB.share) {
          // trailing back as he runs, swaying a little (the pole pivots on his back)
          const lean = Math.min(LB.leanMax, h.speed[i] * LB.lean) + LB.sway * Math.sin(now * 2.6 + i * 1.7)
          const lc = Math.cos(lean), ls = Math.sin(lean)
          BACK[5] = lc; BACK[6] = -ls
          BACK[9] = ls; BACK[10] = lc
          BACK[12] = grips[head + 12]
          BACK[13] = grips[head + 13] - LB.down
          BACK[14] = grips[head + 14] - LB.back
          mulInto(F, nf++ * 16, M, BACK, 0)
        }
      }
    }
    // arrows: point along the flight (a stuck one keeps the way it came in, its point in the ground)
    const A = this.arrow.instanceMatrix.array as Float32Array
    let na = 0
    const up = _up, dir = _dir, q = _q, m = _m, p = _p, one = _one
    for (let a = 0; a < HORDE.arrows; a++) {
      if (h.aAge[a] < 0) continue
      dir.set(h.avx[a], h.avy[a], h.avz[a])
      if (dir.lengthSq() < 1e-6) continue
      dir.normalize()
      q.setFromUnitVectors(up, dir)
      p.set(h.ax[a], h.ay[a], h.az[a])
      if (h.aStuck[a]) p.addScaledVector(dir, 0.22)
      m.compose(p, q, one)
      m.toArray(A, na++ * 16)
    }
    for (const [mesh, n] of [[this.sword, ns], [this.bow, nb], [this.hat, nh], [this.arrow, na], [this.banner, nf]] as const) {
      mesh.count = n
      mesh.visible = n > 0
      if (n === 0) continue
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, n * 16)
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  clear(): void {
    for (const m of [this.sword, this.bow, this.hat, this.arrow, this.banner]) {
      m.count = 0
      m.visible = false
    }
  }

  /** Compile the gear's shaders now (menu warm-up), so the first horde does not stall a phone. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const meshes = [this.sword, this.bow, this.hat, this.arrow, this.banner]
    for (const m of meshes) { m.count = Math.max(1, m.count); m.visible = true }
    try {
      await renderer.compileAsync(scene, camera)
    } finally {
      for (const m of meshes) { m.count = 0; m.visible = false }
    }
  }

  info(): { drawn: number; swords: number; bows: number; hats: number; arrows: number; banners: number; draws: number } {
    return { drawn: this.drawn, swords: this.sword.count, bows: this.bow.count, hats: this.hat.count, arrows: this.arrow.count, banners: this.banner.count, draws: [this.sword, this.bow, this.hat, this.arrow, this.banner].filter((m) => m.visible).length }
  }
}
