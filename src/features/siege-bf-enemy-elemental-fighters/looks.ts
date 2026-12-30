// How the enemy elemental fighters are seen: a person of the crowd's height in their guard, without the soldiers' arms, in the
// stole of their order, the element alight in their hands and drifting about them, a sigil under their feet; what they cast
// is told on the ground (the siege bosses' own marks, `BossGroundFx`), flies, and bursts where it was told. Near the camera the
// close-up bodies (`bodies.ts`) take the crowd's place. Everything is made with the siege, behind the loading screen, and
// compiled there: a fight changes only matrices, colours and counts. No light is added.
import * as THREE from 'three'
import { BossGroundFx } from '../../bases/city-expansion/faction-siege-bosses/bossGroundFx.ts'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import { gaitClip, gaitCycles, type CrowdClip } from '../../game/army.ts'
import type { AudioBus } from '../../game/audio.ts'
import { GRIPS, type Crowd } from '../../game/crowd.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { ElementId } from '../../game/elements.ts'
import type { FxBus } from '../../game/fx.ts'
import { MOST, type Cadre, type CadreEvent, type Fighter } from './cadre.ts'
import { DYES, boltGeometry, glowOf, haloTexture, moteGeometry, orbGeometry, sigilGeometry, stoleGeometry } from './shapes.ts'

/** What the looks need of the siege (`Stage3Host`'s). */
export interface LookHost {
  scene: THREE.Scene
  crowd: Crowd
  heightAt(x: number, z: number): number
  fx: FxBus
  audio: AudioBus
  tier(): Tier
  reduceMotion(): boolean
}

/** Close-up bodies for the fighters nearest the camera (`bodies.ts`), when there are any. */
export interface Closeups {
  /** A frame begins: who of them has a body this frame. */
  begin(cadre: Cadre, camera: THREE.PerspectiveCamera, tier: Tier, dt: number): void
  /** Draws `f` as a fighter's body; false: it has none now, and the crowd's figure is drawn. */
  draw(f: Fighter, y: number, sink: number, dt: number, hero: { x: number; z: number; up: boolean } | null): boolean
  /** Where its hands and its neck are, from its own bones (after `draw`). False: not known. */
  hand(f: Fighter, which: 0 | 1, out: THREE.Vector3): boolean
  neck(f: Fighter, out: THREE.Vector3, up: THREE.Vector3): boolean
  end(): void
  /** Into this siege's scene; out of it, kept for the next. */
  join(scene: THREE.Object3D): void
  detach(): void
  dispose(): void
  /** for the checks */
  info?(): Record<string, unknown>
}

export const LOOK = {
  /** Bits of the element about each fighter, by quality (none on Low). */
  motes: { low: 0, medium: 5, high: 8 } as Readonly<Record<Tier, number>>,
  /** The element in the hands: m across at rest and at the height of a wind-up; the elite's a little more. */
  orb: [0.075, 0.2] as readonly [number, number],
  elite: 1.25,
  /** How bright the sigil and the armour's glow are at rest and in a wind-up (linear). */
  sigil: [0.32, 1] as readonly [number, number],
  glow: [0.03, 0.16] as readonly [number, number],
  /** s between two puffs of the element at the hands of somebody winding up (fire; the others'); m from the camera past which there are none. */
  puff: 0.07,
  trail: 0.2,
  near: 45,
  /** Sounds within this of the camera (m): the warning only within the first. */
  heard: [28, 55] as readonly [number, number],
  /** The crowd's guard: this far into its blow, fists up; how deep the breath. */
  guard: 0.13,
  breath: 0.025,
  /** A bolt's arc over its flight, a share of the way. */
  arc: 0.12,
} as const

/** The sounds of each element's art: told, let go, landing. */
const CUES: Readonly<Record<FactionId, readonly [Cue, Cue, Cue]>> = {
  flame: ['ignite', 'flame', 'fireHit'],
  tide: ['pull', 'hiss', 'splash'],
  stone: ['groan', 'grind', 'quake'],
  gale: ['rustle', 'blade', 'thump'],
}

/** How the bits drift: turns a second, m out, from-to up (m), rises (0: hovers). */
const DRIFT: Readonly<Record<FactionId, { turn: number; out: number; low: number; high: number; rise: number }>> = {
  flame: { turn: 0.12, out: 0.55, low: 0.2, high: 2.0, rise: 0.45 },
  tide: { turn: 0.16, out: 0.62, low: 0.5, high: 1.6, rise: 0 },
  stone: { turn: 0.09, out: 0.7, low: 0.06, high: 0.5, rise: 0 },
  gale: { turn: 0.55, out: 0.7, low: 0.25, high: 1.9, rise: 0 },
}

/**
 * The ground fx's own parts (private there; the test says so if they change): to put out one mark only, and to tell when
 * nothing is on the ground, so that its frame, which allocates, need not run (`Looks.groundFrame`).
 */
interface Marks {
  next: number
  time: number
  when(slot: number, hit: number | undefined, gone: number): void
  slots?: readonly { gone: number }[]
  spikeList?: readonly unknown[]
  chunkList?: readonly unknown[]
  waves?: readonly { age: number }[]
  boltLeft?: number
}

const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0)
const Q = new THREE.Quaternion()
const P = new THREE.Vector3()
const A = new THREE.Vector3()
const B = new THREE.Vector3()
const U = new THREE.Vector3()
const F = new THREE.Vector3()
const R = new THREE.Vector3()
const Z = new THREE.Vector3(0, 0, 1)
const C = new THREE.Color()
const SPOT = { x: 0, y: 0, z: 0 }
/**
 * One instance, as numbers: where (0-2), its turn (3-6: a quaternion, or three angles before `turnT`), its size (7), how
 * bright (8). The hot paths write here and `lay` reads it: a number handed to a call that is not inlined is boxed, and a
 * picture of seven fighters makes some hundred such calls.
 */
const T = new Float64Array(9)
/** The camera's turn (a quaternion), for what faces it. */
const CQ = new Float64Array(4)
/** The fighter being drawn: its height (0), the frame's step (1), how far it has sunk (2), its element gathered (3). */
const NOW = new Float64Array(4)

/** T's three angles (3-5, about x, y, z in that order, as `THREE.Euler`'s 'XYZ') made into its quaternion (3-6). */
function turnT(): void {
  const hx = T[3] * 0.5
  const hy = T[4] * 0.5
  const hz = T[5] * 0.5
  const c1 = Math.cos(hx)
  const s1 = Math.sin(hx)
  const c2 = Math.cos(hy)
  const s2 = Math.sin(hy)
  const c3 = Math.cos(hz)
  const s3 = Math.sin(hz)
  T[3] = s1 * c2 * c3 + c1 * s2 * s3
  T[4] = c1 * s2 * c3 - s1 * c2 * s3
  T[5] = c1 * c2 * s3 + s1 * s2 * c3
  T[6] = c1 * c2 * c3 - s1 * s2 * s3
}

/** The camera's turn into T, for a halo. */
function facingT(): void {
  T[3] = CQ[0]
  T[4] = CQ[1]
  T[5] = CQ[2]
  T[6] = CQ[3]
}

/**
 * The camera's turn into CQ, from the world matrix the eye is read from too (`Quaternion.setFromRotationMatrix`, its
 * columns made unit first). `getWorldQuaternion` would compose, invert and take apart the camera's matrices once more.
 */
function cameraTurn(world: THREE.Matrix4): void {
  const e = world.elements
  const lx = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]) || 1
  const ly = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]) || 1
  const lz = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]) || 1
  const m11 = e[0] / lx
  const m21 = e[1] / lx
  const m31 = e[2] / lx
  const m12 = e[4] / ly
  const m22 = e[5] / ly
  const m32 = e[6] / ly
  const m13 = e[8] / lz
  const m23 = e[9] / lz
  const m33 = e[10] / lz
  const trace = m11 + m22 + m33
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1)
    CQ[3] = 0.25 / s
    CQ[0] = (m32 - m23) * s
    CQ[1] = (m13 - m31) * s
    CQ[2] = (m21 - m12) * s
  } else if (m11 > m22 && m11 > m33) {
    const s = 2 * Math.sqrt(1 + m11 - m22 - m33)
    CQ[3] = (m32 - m23) / s
    CQ[0] = 0.25 * s
    CQ[1] = (m12 + m21) / s
    CQ[2] = (m13 + m31) / s
  } else if (m22 > m33) {
    const s = 2 * Math.sqrt(1 + m22 - m11 - m33)
    CQ[3] = (m13 - m31) / s
    CQ[0] = (m12 + m21) / s
    CQ[1] = 0.25 * s
    CQ[2] = (m23 + m32) / s
  } else {
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22)
    CQ[3] = (m21 - m12) / s
    CQ[0] = (m13 + m31) / s
    CQ[1] = (m23 + m32) / s
    CQ[2] = 0.25 * s
  }
}

/** T, as the next instance of `m` (`Matrix4.compose`, an even scale), with its brightness. */
function lay(m: THREE.InstancedMesh): void {
  const i = m.count
  if (i >= m.instanceMatrix.count) return
  const te = m.instanceMatrix.array as Float32Array
  const o = i * 16
  const x = T[3]
  const y = T[4]
  const z = T[5]
  const w = T[6]
  const s = T[7]
  const x2 = x + x
  const y2 = y + y
  const z2 = z + z
  const xx = x * x2
  const xy = x * y2
  const xz = x * z2
  const yy = y * y2
  const yz = y * z2
  const zz = z * z2
  const wx = w * x2
  const wy = w * y2
  const wz = w * z2
  te[o] = (1 - (yy + zz)) * s
  te[o + 1] = (xy + wz) * s
  te[o + 2] = (xz - wy) * s
  te[o + 3] = 0
  te[o + 4] = (xy - wz) * s
  te[o + 5] = (1 - (xx + zz)) * s
  te[o + 6] = (yz + wx) * s
  te[o + 7] = 0
  te[o + 8] = (xz + wy) * s
  te[o + 9] = (yz - wx) * s
  te[o + 10] = (1 - (xx + yy)) * s
  te[o + 11] = 0
  te[o + 12] = T[0]
  te[o + 13] = T[1]
  te[o + 14] = T[2]
  te[o + 15] = 1
  shade(m, i)
  m.count = i + 1
}

/** The basis R, U, F at P as the next instance of `m` (`Matrix4.makeBasis`), T's brightness. */
function layBasis(m: THREE.InstancedMesh): void {
  const i = m.count
  if (i >= m.instanceMatrix.count) return
  const te = m.instanceMatrix.array as Float32Array
  const o = i * 16
  te[o] = R.x
  te[o + 1] = R.y
  te[o + 2] = R.z
  te[o + 3] = 0
  te[o + 4] = U.x
  te[o + 5] = U.y
  te[o + 6] = U.z
  te[o + 7] = 0
  te[o + 8] = F.x
  te[o + 9] = F.y
  te[o + 10] = F.z
  te[o + 11] = 0
  te[o + 12] = P.x
  te[o + 13] = P.y
  te[o + 14] = P.z
  te[o + 15] = 1
  shade(m, i)
  m.count = i + 1
}

function shade(m: THREE.InstancedMesh, i: number): void {
  const c = m.instanceColor!.array as Float32Array
  const b = T[8]
  c[i * 3] = b
  c[i * 3 + 1] = b
  c[i * 3 + 2] = b
}

function additive(color: THREE.Color, map: THREE.Texture | null = null): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })
}

function instanced(g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, n)
  mesh.name = name
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  for (let i = 0; i < n; i++) {
    mesh.setMatrixAt(i, NOWHERE)
    mesh.setColorAt(i, C.setRGB(1, 1, 1))
  }
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage)
  mesh.count = 0
  return mesh
}

export class Looks {
  readonly root = new THREE.Group()
  readonly faction: FactionId
  readonly el: ElementId
  readonly ground: BossGroundFx
  /** drawn this frame: as a body, as the crowd's figure (for the checks) */
  readonly drawn = { bodies: 0, crowd: 0, bolts: 0 }
  private readonly h: LookHost
  private readonly glow: THREE.Color
  private readonly orbs: THREE.InstancedMesh
  private readonly halos: THREE.InstancedMesh
  private readonly motes: THREE.InstancedMesh
  private readonly sigils: THREE.InstancedMesh
  private readonly stoles: THREE.InstancedMesh
  private readonly bolts: THREE.InstancedMesh
  private readonly meshes: THREE.InstancedMesh[]
  private readonly strides = new Float64Array(MOST)
  private readonly puffs = new Float64Array(MOST)
  private readonly eye = new THREE.Vector3()
  private closeups: Closeups | null = null
  private time = 0
  private moteCount = 0
  /** s the ground fx has not been stepped for, while nothing was on it */
  private groundLag = 0

  constructor(h: LookHost, faction: FactionId) {
    this.h = h
    this.faction = faction
    this.el = toElement(faction)
    this.glow = glowOf(faction)
    this.root.name = 'siege-bf-enemy-elemental-fighters'
    const tier = h.tier()
    this.ground = new BossGroundFx(faction, (x, z) => h.heightAt(x, z), tier)
    const halo = haloTexture()
    this.orbs = instanced(orbGeometry(faction), additive(this.glow), MOST * 2, 'ebef-orbs')
    this.halos = instanced(new THREE.PlaneGeometry(1, 1), additive(this.glow, halo), MOST * 2, 'ebef-halos')
    this.motes = instanced(moteGeometry(faction), additive(this.glow), MOST * LOOK.motes.high, 'ebef-motes')
    this.sigils = instanced(sigilGeometry(), new THREE.MeshBasicMaterial({ color: this.glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MOST, 'ebef-sigils')
    this.stoles = instanced(stoleGeometry(faction), new THREE.MeshStandardMaterial({ name: 'ebef-stole', vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide, emissive: new THREE.Color(DYES[faction].hem), emissiveIntensity: 0.06 }), MOST, 'ebef-stoles')
    this.stoles.castShadow = tier !== 'low'
    this.bolts = instanced(boltGeometry(faction), additive(this.glow), MOST, 'ebef-bolts')
    this.sigils.renderOrder = 2
    for (const m of [this.orbs, this.halos, this.motes, this.bolts]) m.renderOrder = 4
    this.meshes = [this.orbs, this.halos, this.motes, this.sigils, this.stoles, this.bolts]
    this.root.add(this.ground.root, ...this.meshes)
    h.scene.add(this.root)
  }

  /** The bodies for the fighters near the camera, once they are made. */
  useCloseups(c: Closeups | null): void {
    this.closeups?.dispose()
    this.closeups = c
  }

  /** The bodies are kept for a rematch: taken out of the scene, not freed. */
  keepCloseups(): Closeups | null {
    const c = this.closeups
    this.closeups = null
    c?.detach()
    return c
  }

  /** Compiled as the match draws it (into a picture of the game's own kind, not onto the page), behind the loading screen. */
  async ready(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    for (const m of this.meshes) m.count = 1
    const sheet = this.ground.root.children
    const was = sheet.map((o) => o.visible)
    for (const o of sheet) o.visible = true
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    const done = renderer.compileAsync(scene, camera)
    renderer.setRenderTarget(before)
    sheet.forEach((o, i) => (o.visible = was[i]))
    for (const m of this.meshes) m.count = 0
    await done.finally(() => target.dispose())
  }

  /**
   * One picture: what happened since the last, then every fighter, what flies, the ground. `shadow` puts the soft shadow under
   * somebody (the siege's own). Allocates nothing.
   */
  draw(cadre: Cadre, dt: number, camera: THREE.PerspectiveCamera, hero: { x: number; z: number; up: boolean } | null, shadow: (x: number, z: number, size: number, up: number) => void): void {
    const { h, closeups } = this
    const still = h.reduceMotion()
    this.time += dt * (still ? 0.25 : 1)
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    if (camera.parent) cameraTurn(camera.matrixWorld)
    else {
      // (on its own, its world turn is its own: the frame has just made its matrix of it)
      const q = camera.quaternion
      CQ[0] = q.x
      CQ[1] = q.y
      CQ[2] = q.z
      CQ[3] = q.w
    }
    NOW[1] = dt
    const tier = h.tier()
    this.moteCount = LOOK.motes[tier]
    this.drawn.bodies = this.drawn.crowd = this.drawn.bolts = 0
    for (let e = cadre.next(); e; e = cadre.next()) this.happened(e)
    const meshes = this.meshes
    for (let i = 0; i < meshes.length; i++) meshes[i].count = 0
    closeups?.begin(cadre, camera, tier, dt)
    const dur = h.crowd.clipLengths(this.el)
    const all = cadre.fighters
    for (let i = 0; i < all.length; i++) {
      const f = all[i]
      if (!cadre.shown(f)) continue
      const sink = f.up ? 0 : Math.max(0, f.deadT - 3.8) * 1.1
      NOW[0] = h.heightAt(f.x, f.z) + f.lift - sink
      NOW[2] = sink
      NOW[3] = this.charge(f)
      let body = false
      try {
        body = !!closeups && closeups.draw(f, NOW[0], NOW[2], NOW[1], hero)
      } catch (err) {
        console.warn('siege-bf-enemy-elemental-fighters: close-up bodies are left out.', err)
        this.useCloseups(null)
      }
      if (body) this.drawn.bodies++
      else if (dur) this.crowd(f, dur)
      else continue
      if (f.up) {
        shadow(f.x, f.z, 1, f.lift)
        this.dress(f, body, still)
      }
    }
    closeups?.end()
    this.flights(cadre, dt, still)
    this.groundFrame(dt)
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].instanceMatrix.needsUpdate = true
      meshes[i].instanceColor!.needsUpdate = true
    }
  }

  // ---- the body ----

  private readonly pose = { clip: 'idle' as CrowdClip, t: 0 }

  /** The crowd's figure: their guard at rest, the art drawn back and let go, a stride when they walk, a fall. */
  private crowd(f: Fighter, dur: Record<CrowdClip, number>): void {
    const p = this.pose
    this.posed(f, dur)
    const k = NOW[3]
    const flash = f.up && f.hitT < 0.12 ? 0.3 : 0
    const g = (LOOK.glow[0] + (LOOK.glow[1] - LOOK.glow[0]) * k) * (f.elite ? 1.3 : 1) + flash
    const c = this.glow
    if (this.h.crowd.add(this.el, f.x, NOW[0], f.z, f.yaw, 1, p.clip, p.t, c.r * g, c.g * g, c.b * g, 0, 0.5, 0)) this.drawn.crowd++
  }

  private posed(f: Fighter, dur: Record<CrowdClip, number>): void {
    const p = this.pose
    const dt = NOW[1]
    if (!f.up) {
      p.clip = 'death'
      p.t = f.deadT * 1.3
      return
    }
    if (f.state === 'windup') {
      // (drawn back as long as the sign stands)
      p.clip = 'punch'
      p.t = (LOOK.guard + (0.38 - LOOK.guard) * f.charge) * dur.punch
      return
    }
    if (f.state === 'recover' && f.t < 0.5 && f.charge > 0) {
      p.clip = 'punch'
      p.t = (0.38 + 0.62 * Math.min(1, f.t / 0.5)) * dur.punch
      return
    }
    if (f.hitT < 0.3 && f.stun > 0) {
      p.clip = 'hit'
      p.t = f.hitT
      return
    }
    if (f.pace > 0.6) {
      if (dt > 0) this.strides[f.i] += gaitCycles(f.pace, dt, dur)
      p.clip = gaitClip(f.pace)
      const s = this.strides[f.i]
      p.t = (s - Math.floor(s)) * dur[p.clip]
      return
    }
    // their guard: fists up, ready, breathing (a soldier stands easy with what he carries)
    p.clip = 'punch'
    p.t = (LOOK.guard + LOOK.breath * Math.sin(this.time * 1.7 + f.seed * 6.3)) * dur.punch
  }

  /** 0..1 of the element gathered in the hands. */
  private charge(f: Fighter): number {
    if (!f.up) return 0
    if (f.state === 'windup') return f.charge
    // (spent when it is let go, and gathered again over the next seconds)
    if (f.state === 'recover' && f.charge > 0) return Math.max(0, 1 - f.t * 4) * 0.6
    return 0
  }

  // ---- what they wear and hold ----

  /** Allocates nothing: every number goes through T and the vectors above (see `T`). */
  private dress(f: Fighter, body: boolean, still: boolean): void {
    const y = NOW[0]
    const k = NOW[3]
    const big = f.elite ? LOOK.elite : 1
    const cy = Math.cos(f.yaw)
    const sy = Math.sin(f.yaw)
    // the hands and the neck: from the body's bones, else from the crowd's baked grips
    const ok = body
      ? this.closeups!.hand(f, 0, A) && this.closeups!.hand(f, 1, B) && this.closeups!.neck(f, P, U)
      : this.crowdFrame(f)
    if (!ok) {
      A.x = f.x + cy * 0.25
      A.y = y + 1.1
      A.z = f.z - sy * 0.25
      B.x = f.x - cy * 0.25
      B.y = y + 1.1
      B.z = f.z + sy * 0.25
      P.x = f.x
      P.y = y + 1.48
      P.z = f.z
      U.x = 0
      U.y = 1
      U.z = 0
    }
    // the stole: up along the back, forward the way they face
    {
      const along = sy * U.x + cy * U.z
      let fx = sy - U.x * along
      let fy = -U.y * along
      let fz = cy - U.z * along
      const n = Math.sqrt(fx * fx + fy * fy + fz * fz)
      if (n > 1e-9) {
        fx /= n
        fy /= n
        fz /= n
      }
      F.x = fx
      F.y = fy
      F.z = fz
      R.x = U.y * fz - U.z * fy
      R.y = U.z * fx - U.x * fz
      R.z = U.x * fy - U.y * fx
      T[8] = 1
      layBasis(this.stoles)
    }

    // the element in each hand, and its glow
    const flicker = still ? 1 : 0.88 + 0.12 * Math.sin(this.time * 13 + f.seed * 20)
    const size = (LOOK.orb[0] + (LOOK.orb[1] - LOOK.orb[0]) * k) * big * flicker
    const flame = this.faction === 'flame'
    for (let hand = 0; hand < 2; hand++) {
      const at = hand ? B : A
      T[0] = at.x
      T[1] = at.y
      T[2] = at.z
      T[3] = flame ? 0 : this.time * (1.3 + hand)
      T[4] = flame ? this.time * 3 + hand : this.time * 2.1 + f.seed * 6
      T[5] = flame ? 0 : this.time * 0.7
      turnT()
      T[7] = size
      T[8] = 0.8 + 0.6 * k
      lay(this.orbs)
      // a soft light round it, turned to the camera
      facingT()
      T[7] = size * (3.2 + 2.4 * k)
      T[8] = (0.3 + 0.7 * k) * (f.elite ? 1.2 : 1)
      lay(this.halos)
    }
    if (k > 0.05 && NOW[1] > 0 && this.near(f)) this.puff(f)

    // the sigil under their feet
    T[0] = f.x
    T[1] = y + 0.045
    T[2] = f.z
    T[3] = 0
    T[4] = this.time * 0.35 + f.seed * 6.28
    T[5] = 0
    turnT()
    T[7] = big * (1 + 0.15 * k)
    T[8] = LOOK.sigil[0] + (LOOK.sigil[1] - LOOK.sigil[0]) * k
    lay(this.sigils)

    // the bits of their element drifting about them
    const d = DRIFT[this.faction]
    for (let i = 0; i < this.moteCount; i++) {
      const own = (i * 0.618034 + f.seed) % 1
      const a = (i / this.moteCount + this.time * d.turn * (0.8 + 0.4 * own) * (1 + k)) * Math.PI * 2
      const up = d.rise ? (own + this.time * d.rise * (0.7 + 0.6 * own)) % 1 : own + 0.06 * Math.sin(this.time * 1.3 + i)
      const r = d.out * big * (0.85 + 0.3 * ((i * 0.37) % 1)) * (1 - 0.25 * k)
      T[0] = f.x + Math.sin(a) * r
      T[1] = y + d.low + (d.high - d.low) * up
      T[2] = f.z + Math.cos(a) * r
      T[3] = d.turn > 0.3 ? 0 : this.time * 0.5 + i
      T[4] = a + Math.PI / 2
      T[5] = 0
      turnT()
      T[7] = Math.max(1e-3, (d.rise ? Math.sin(Math.PI * up) : 1) * (0.75 + 0.5 * own) * big)
      T[8] = 0.55 + 0.45 * k
      lay(this.motes)
    }
  }

  /** The crowd's figure's hands and neck, from the frames baked with its clips (`GRIPS`). */
  private crowdFrame(f: Fighter): boolean {
    const y = NOW[0]
    const crowd = this.h.crowd
    const grips = crowd.grips(this.el)
    if (!grips) return false
    const p = this.pose
    const c = Math.cos(f.yaw)
    const s = Math.sin(f.yaw)
    for (let w = 0; w < GRIPS; w++) {
      const o = crowd.gripAt(this.el, p.clip, p.t, w)
      if (o < 0) return false
      const lx = grips[o + 12]
      const ly = grips[o + 13]
      const lz = grips[o + 14]
      const out = w === 0 ? A : w === 1 ? B : P
      // (the figure's own turn about y: as `Crowd.add` lays it)
      out.x = f.x + c * lx + s * lz
      out.y = y + ly
      out.z = f.z - s * lx + c * lz
      if (w === 2) {
        // from the top of the head down to the neck, along the head's own up
        const ux = grips[o + 4]
        const uy = grips[o + 5]
        const uz = grips[o + 6]
        out.x -= (c * ux + s * uz) * 0.27
        out.y -= uy * 0.27
        out.z -= (-s * ux + c * uz) * 0.27
        // the back's up: from the hips to the neck
        const bx = out.x - f.x
        const by = out.y - (y + 0.98)
        const bz = out.z - f.z
        const n = Math.sqrt(bx * bx + by * by + bz * bz) || 1
        U.x = bx / n
        U.y = by / n
        U.z = bz / n
      }
    }
    return true
  }

  /** A puff of the element at the hands of somebody winding up. */
  private puff(f: Fighter): void {
    const k = NOW[3]
    if ((this.puffs[f.i] -= NOW[1]) > 0) return
    const fx = this.h.fx
    const at = f.i % 2 ? A : B
    if (this.faction === 'flame') {
      this.puffs[f.i] = LOOK.puff * (this.h.reduceMotion() ? 2.5 : 1)
      fx.flame(at.x, at.y, at.z, 0, 0.9 + k, 0, 0.3, 9 + 10 * k)
      return
    }
    // (the bus's water, stone and air bits are big: few of them, sent off the hands toward the art, never up the body)
    this.puffs[f.i] = LOOK.trail * (this.h.reduceMotion() ? 2.5 : 1)
    const v = 1.4 + 1.6 * k
    const sx = Math.sin(f.yaw)
    const sz = Math.cos(f.yaw)
    fx.trail(this.el, at.x + sx * 0.3, at.y, at.z + sz * 0.3, sx * v, 0.25, sz * v)
  }

  private near(f: Fighter): boolean {
    const dx = f.x - this.eye.x
    const dz = f.z - this.eye.z
    return dx * dx + dz * dz < LOOK.near * LOOK.near
  }

  // ---- what they cast ----

  private flights(cadre: Cadre, dt: number, still: boolean): void {
    const all = cadre.fighters
    for (let i = 0; i < all.length; i++) {
      const f = all[i]
      const s = f.shot
      if (!s.on || !f.art) continue
      const u = Math.min(1, s.t / Math.max(1e-3, s.dur))
      const gy = this.h.heightAt(s.x1, s.z1) + 0.35
      const dx = s.x1 - s.x0
      const dz = s.z1 - s.z0
      const far = Math.sqrt(dx * dx + dz * dz)
      const lift = LOOK.arc * far * 4 * u * (1 - u)
      T[0] = s.x0 + dx * u
      T[1] = s.y0 + (gy - s.y0) * u + lift
      T[2] = s.z0 + dz * u
      // (along its way: the arc's slope too)
      const fy = gy - s.y0 + LOOK.arc * far * 4 * (1 - 2 * u)
      const n = Math.sqrt(dx * dx + fy * fy + dz * dz) || 1
      F.x = dx / n
      F.y = fy / n
      F.z = dz / n
      Q.setFromUnitVectors(Z, F)
      T[3] = Q.x
      T[4] = Q.y
      T[5] = Q.z
      T[6] = Q.w
      if (this.faction === 'gale') {
        // (spun about its own way: Q times a turn about z)
        const h = this.time * 9
        const sz = Math.sin(h)
        const cz = Math.cos(h)
        T[3] = Q.x * cz + Q.y * sz
        T[4] = Q.y * cz - Q.x * sz
        T[5] = Q.z * cz + Q.w * sz
        T[6] = Q.w * cz - Q.z * sz
      }
      T[7] = f.elite ? 1.3 : 1
      T[8] = 1.6
      lay(this.bolts)
      // and a halo round it
      facingT()
      T[7] = f.elite ? 1.6 : 1.2
      T[8] = 0.9
      lay(this.halos)
      this.drawn.bolts++
      if (dt > 0 && (!still || f.i % 2 === 0)) {
        const v = f.art.travel * 0.08
        this.h.fx.trail(this.el, T[0], T[1], T[2], -F.x * v, -F.y * v + 0.2, -F.z * v)
      }
    }
  }

  /**
   * The ground fx's frame, only while something is on it: a mark, a spike, a chunk, a wave or a bolt. With nothing there
   * everything of it is already hidden; the time is kept and given it before anything is laid (`groundNow`).
   */
  private groundFrame(dt: number): void {
    const g = this.ground as unknown as Marks
    const t = g.time
    let busy = !(t >= 0.5) || !g.slots || !g.spikeList || !g.chunkList || !g.waves || g.spikeList.length > 0 || g.chunkList.length > 0 || (g.boltLeft ?? 0) > 0
    if (!busy) for (let i = 0; i < g.slots!.length; i++) if (g.slots![i].gone > t) busy = true
    if (!busy) for (let i = 0; i < g.waves!.length; i++) if (g.waves![i].age < 1) busy = true
    if (!busy) {
      this.groundLag += dt
      return
    }
    this.ground.update(dt + this.groundLag)
    this.groundLag = 0
  }

  /** The ground fx brought up to now, before a mark is laid or put out. */
  private groundNow(): void {
    if (this.groundLag <= 0) return
    this.ground.update(this.groundLag)
    this.groundLag = 0
  }

  /** Something happened in the siege: marks on the ground, bursts, sounds. */
  private happened(e: CadreEvent): void {
    const f = e.f
    const a = f.art
    const g = this.ground as unknown as Marks
    if (e.type === 'warn' || e.type === 'cancel' || e.type === 'impact') this.groundNow()
    if (e.type === 'warn' && a) {
      f.slot = g.next
      this.ground.warn(f.zones, f.landsAt)
      this.sound(0, f.x, f.lift + 1.2, f.z, f.elite ? 0.7 : 0.45, true)
    } else if (e.type === 'cancel') {
      // (its mark goes out: the others' stay)
      if (f.slot >= 0 && typeof g.when === 'function') g.when(f.slot, undefined, g.time + 0.3)
      f.slot = -1
    } else if (e.type === 'release' && a) {
      if (a.from === 'self') this.h.fx.cast(this.el, f.x, f.z, f.yaw)
      this.sound(1, f.x, f.lift + 1.3, f.z, f.elite ? 0.85 : 0.6, false)
    } else if (e.type === 'impact' && a) {
      const q = f.zone
      this.ground.burst(q, f.elite ? 1 : 0.7)
      if (q.shape === 'disc' && a.from === 'target') this.h.fx.cast(this.el, q.x, q.z, q.yaw)
      this.sound(2, q.x, 0.6, q.z, f.elite ? 1.1 : 0.75, false)
      f.slot = -1
    } else if (e.type === 'enter') {
      // the elite steps out of the gate in a burst of its element
      this.h.fx.cast(this.el, f.x, f.z, f.yaw)
      this.sound(2, f.x, 1, f.z, 1.2, false)
    } else if (e.type === 'fell') {
      this.h.fx.cast(this.el, f.x, f.z, f.yaw)
      this.sound(2, f.x, f.lift + 1, f.z, f.elite ? 1.1 : 0.5, false)
    }
  }

  private sound(which: 0 | 1 | 2, x: number, y: number, z: number, size: number, warning: boolean): void {
    const dx = x - this.eye.x
    const dz = z - this.eye.z
    const far = LOOK.heard[warning ? 0 : 1]
    if (dx * dx + dz * dz > far * far) return
    SPOT.x = x
    SPOT.y = y
    SPOT.z = z
    this.h.audio.element(CUES[this.faction][which], size, SPOT)
  }

  info(): Record<string, unknown> {
    return { ...this.drawn, closeups: this.closeups?.info?.() ?? null, orbs: this.orbs.count, motes: this.motes.count, stoles: this.stoles.count, sigils: this.sigils.count }
  }

  dispose(): void {
    this.closeups?.dispose()
    this.closeups = null
    this.root.removeFromParent()
    this.ground.dispose()
    const halo = (this.halos.material as THREE.MeshBasicMaterial).map
    for (const m of this.meshes) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
    halo?.dispose()
  }
}
