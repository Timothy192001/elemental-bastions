// A wall cannon firing: its barrel thrown back along the bore and run out again, the flash at its mouth, the smoke that is
// driven out and hangs, dust shaken off the platform, and a thread of smoke while the mouth is hot. It draws no cannon.
import * as THREE from 'three'
import { Pool } from '../../../game/earth-debris.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../../game/element-glsl.ts'
import type { Plumes } from '../../../game/plume-visuals.ts'
import { plumes } from '../../../game/plumes.ts'
import { type FactionId, type Rng, makeRng } from '../../core/index.ts'
import { KIND, type LookTier, TIER_SHARE, Timed } from './looks.ts'
import type { Vec3 } from './plungingArcSolver.ts'
import { RECOIL, type RecoilPose, recoilPose } from './recoil.ts'

export const MUZZLE = {
  /** Seconds of flash, and its length at a kick of 1 (m). */
  flash: 0.17,
  length: 4.4,
  flashes: 10,
} as const

/** Parts of a cannon to be moved. Each one's own +z is the bore; aim their parent, not them. */
export interface CannonParts {
  barrel?: THREE.Object3D
  carriage?: THREE.Object3D
}

interface Part {
  o: THREE.Object3D
  at: THREE.Vector3
  turn: THREE.Quaternion
}

interface Gun {
  since: number
  kick: number
  faction: FactionId
  mouth: Vec3
  dir: Vec3
  due: number
  pose: RecoilPose
  barrel: Part | null
  carriage: Part | null
}

interface Smoke {
  tint: number
  thin: number
  glow: number
}

const SMOKE: Readonly<Record<FactionId, Smoke>> = {
  flame: { tint: 0x8a7a6e, thin: 0x9c9088, glow: 0xffa850 },
  tide: { tint: 0xdcecf3, thin: 0xe8f4f8, glow: 0xa8e6ff },
  stone: { tint: 0xb5a184, thin: 0xb8ab98, glow: 0xffc27a },
  gale: { tint: 0xe3e8e6, thin: 0xe8eeee, glow: 0xe6f4ff },
}

const FLASH_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 iA, iB, iC; // mouth + born; the bore + length; seed, kind, life
  varying vec3 vQ; // across, along (or up), which sheet
  varying vec3 vS; // age, seed, kind
  void main() {
    float t = uTime - iA.w, k = t / max(iC.z, 1e-3);
    vec3 f = normalize(iB.xyz);
    vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0));
    vec3 u = cross(r, f);
    float len = iB.w * (0.55 + 0.6 * sqrt(max(k, 0.0)));
    vec3 p = iA.xyz;
    if (position.z < 1.5) p += f * position.y * len + (position.z < 0.5 ? r : u) * position.x * len * 0.34;
    else p += f * 0.08 + (r * position.x + u * position.y) * len * 0.42;
    vQ = position;
    vS = vec3(k, iC.x, iC.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    if (t < 0.0 || k >= 1.0 || iC.z <= 0.0) gl_Position = vec4(3.0, 3.0, 3.0, 1.0);
  }`

const FLASH_FRAG = /* glsl */ `
  varying vec3 vQ, vS;
  ${FLOW_GLSL}
  void main() {
    float age = vS.x, seed = vS.y, body;
    if (vQ.z < 1.5) {
      // a tongue: narrow at the mouth, wide a third of the way out, torn at its tip
      float h = vQ.y;
      vec4 n = ebNoise(vec2(vQ.x * 0.12 + seed * 7.0, h * 0.3 - age * 0.35 + seed));
      float wide = 1.7 * pow(h + 0.015, 0.45) * pow(max(0.0, 1.0 - h), 0.75);
      body = 1.0 - abs(vQ.x + (n.g - 0.5) * 0.5 * h) / max(wide, 0.02);
      body += (n.r - 0.5) * (0.5 + 1.2 * h) - h * 0.25;
    } else {
      // the star seen from ahead and from the side of the barrel
      float d = length(vQ.xy), a = atan(vQ.x, vQ.y);
      float ray = pow(abs(cos(a * 2.5 + seed * 6.0)), 6.0);
      body = 1.0 - d / (0.34 + 0.6 * ray) - 0.05;
    }
    body -= age * age * 0.9;
    float a = smoothstep(0.0, 0.3, body) * (1.0 - smoothstep(0.55, 1.0, age));
    if (a < 0.01) discard;
    float heat = clamp(body * 1.1 + 0.3 - age * 0.4, 0.0, 1.0);
    vec3 col = ebFire(heat) * 1.15;
    if (vS.z > 0.5 && vS.z < 1.5) col = mix(vec3(0.08, 0.38, 0.8), vec3(1.5, 1.9, 2.1), heat);
    else if (vS.z > 2.5) col = mix(vec3(0.5, 0.62, 0.68), vec3(1.7, 1.8, 1.8), heat);
    gl_FragColor = vec4(col * a, a * 0.55);
  }`

function flashShape(): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  for (const sheet of [0, 1, 2]) {
    const o = pos.length / 3
    const low = sheet === 2 ? -1 : 0
    pos.push(-1, low, sheet, 1, low, sheet, 1, 1, sheet, -1, 1, sheet)
    index.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  return g
}

const X = new THREE.Vector3(1, 0, 0)

export class CannonRecoilVfx {
  private readonly timed = new Timed()
  private readonly flashes: Pool
  private readonly guns = new Map<string, Gun>()
  private readonly soft: () => Plumes | null
  private readonly rnd: Rng = makeRng(85)
  private readonly v = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private share = 1

  constructor(scene: THREE.Scene, soft: () => Plumes | null = plumes) {
    this.soft = soft
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.timed.uTime, uNoise: noiseUniform() }, vertexShader: FLASH_VERT, fragmentShader: FLASH_FRAG,
      side: THREE.DoubleSide, ...OVER_AND_GLOW,
    })
    mat.customProgramCacheKey = () => 'eb-wall-cannon-flash'
    this.flashes = this.timed.add(new Pool(scene, flashShape(), MUZZLE.flashes, mat, 5, ['iA', 'iB', 'iC']))
    this.flashes.mesh.name = 'wall-cannon-flash'
  }

  setTier(t: LookTier): void {
    this.share = TIER_SHARE[t]
  }

  private gun(id: string): Gun {
    let g = this.guns.get(id)
    if (!g) {
      const o = { x: 0, y: 0, z: 0 }
      g = { since: Infinity, kick: 1, faction: 'flame', mouth: { ...o }, dir: { ...o, z: 1 }, due: 0, pose: recoilPose(Infinity), barrel: null, carriage: null }
      this.guns.set(id, g)
    }
    return g
  }

  /** Hands over a cannon's parts, standing as they do at rest. Without this, read `pose(id)` and move them yourself. */
  attach(id: string, parts: CannonParts): void {
    const rest = (o?: THREE.Object3D): Part | null => (o ? { o, at: o.position.clone(), turn: o.quaternion.clone() } : null)
    const g = this.gun(id)
    this.release(g)
    g.barrel = rest(parts.barrel)
    g.carriage = rest(parts.carriage)
    this.move(g)
  }

  detach(id: string): void {
    const g = this.guns.get(id)
    if (g) this.release(g)
    this.guns.delete(id)
  }

  /** How the cannon stands now: for instanced ones, and for keeping a gunner's hands on it. */
  pose(id: string): Readonly<RecoilPose> {
    return this.gun(id).pose
  }

  /** `mouth` and `dir` are the shot's own (`arc.from`, `arc.v`); `floor` is the platform's height. */
  fire(id: string, faction: FactionId, mouth: Vec3, dir: Vec3, floor: number, kick = 1): void {
    const g = this.gun(id)
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1
    const d = { x: dir.x / l, y: dir.y / l, z: dir.z / l }
    Object.assign(g, { since: 0, kick, faction, mouth: { ...mouth }, dir: d, due: 0 })
    recoilPose(0, kick, g.pose)
    const { rnd } = this
    const { x, y, z } = mouth
    this.timed.put(this.flashes, MUZZLE.flash, [x, y, z, 0], [d.x, d.y, d.z, MUZZLE.length * Math.sqrt(kick)], [rnd(), KIND[faction], MUZZLE.flash * (0.9 + 0.2 * rnd()), 0])

    const soft = this.soft()
    if (!soft) return
    const look = SMOKE[faction]
    const n = (c: number): number => Math.max(1, Math.round(c * this.share * kick))
    const j = (k: number): number => (rnd() - 0.5) * k
    // (cards fade near their floor: out past the wall there is none)
    const low = y - 40
    soft.glow(x + d.x * 0.6, y + d.y * 0.6, z + d.z * 0.6, 0.16, 4.2 * kick, look.glow, 0.7)
    // driven out along the bore: the fast ones small and far, the slow ones thick at the mouth
    for (let i = n(18); i > 0; i--) {
      const u = rnd()
      const v = 2.5 + 13 * u
      const wide = 2.4 * (1.2 - u)
      soft.smoke(x + d.x * u, y + d.y * u, z + d.z * u, d.x * v + j(wide), d.y * v + j(wide) + 0.3, d.z * v + j(wide),
        0.9 + 0.9 * rnd(), (1.75 - 0.75 * u + 0.5 * rnd()) * Math.sqrt(kick), low, look.tint, 0.55 - 0.15 * u, 0.55)
    }
    // a ring thrown out sideways from the lips
    const sx = d.z, sz = -d.x
    for (let i = n(8); i > 0; i--) {
      const a = rnd() * Math.PI * 2
      const out = 2.6 + 1.6 * rnd()
      const h = Math.cos(a) * out
      soft.smoke(x, y, z, sx * h + d.x * 1.5, Math.sin(a) * out, sz * h + d.z * 1.5, 0.55 + 0.35 * rnd(), 0.7, low, look.thin, 0.4, 0.3)
    }
    if (faction === 'gale') for (let i = n(6); i > 0; i--) soft.wisp(x + j(0.6), y + j(0.6), z + j(0.6), d.x * 16 + j(4), d.y * 16 + j(4), d.z * 16 + j(4), 0.4, 0.8, low, 5, 0xeaf4f6, 0.6)
    // the platform jumps: dust along its floor, behind the mouth
    for (let i = n(7); i > 0; i--) {
      const a = rnd() * Math.PI * 2
      soft.smoke(x - d.x * 1.9 + Math.sin(a) * 0.7, floor + 0.12, z - d.z * 1.9 + Math.cos(a) * 0.7, Math.sin(a) * 1.8, 0.3, Math.cos(a) * 1.8, 0.8 + 0.4 * rnd(), 0.7, floor, 0xb3a68f, 0.32, 0.15)
    }
  }

  update(dt: number): void {
    this.timed.step(dt)
    const soft = this.soft()
    for (const g of this.guns.values()) {
      if (g.since === Infinity) continue
      g.since += dt
      if (g.since >= RECOIL.heat) g.since = Infinity
      recoilPose(g.since, g.kick, g.pose)
      this.move(g)
      // the hot mouth goes on smoking, less and less. (It rides with the barrel's run-back; a swing after the shot it does not see.)
      if (!soft || g.pose.heat <= 0) continue
      g.due += dt * 14 * this.share * g.pose.heat
      for (; g.due >= 1; g.due--) {
        const { mouth: m, dir: d, pose } = g
        soft.smoke(m.x - d.x * pose.slide, m.y - d.y * pose.slide + 0.05, m.z - d.z * pose.slide, d.x * 0.3 + (this.rnd() - 0.5) * 0.2, 0.7, d.z * 0.3 + (this.rnd() - 0.5) * 0.2,
          1.1 + this.rnd() * 0.5, 0.42, m.y - 40, SMOKE[g.faction].thin, 0.26 * Math.sqrt(pose.heat), 0.5)
      }
    }
  }

  private move(g: Gun): void {
    this.place(g.barrel, -g.pose.slide, -g.pose.jump)
    this.place(g.carriage, -g.pose.hop, -g.pose.rock)
  }

  /** `z` metres along a part's own bore and `tip` radians about its own pins, from where it rests. */
  private place(p: Part | null, z: number, tip: number): void {
    if (!p) return
    p.o.quaternion.copy(p.turn).multiply(this.q.setFromAxisAngle(X, tip))
    p.o.position.copy(p.at).add(this.v.set(0, 0, z).applyQuaternion(p.o.quaternion))
  }

  private release(g: Gun): void {
    this.place(g.barrel, 0, 0)
    this.place(g.carriage, 0, 0)
    g.barrel = g.carriage = null
  }

  /** Every cannon back at rest, nothing left in the air. The parts stay attached. */
  clear(): void {
    this.timed.clear()
    for (const g of this.guns.values()) {
      g.since = Infinity
      recoilPose(Infinity, 1, g.pose)
      this.move(g)
    }
  }

  dispose(): void {
    for (const g of this.guns.values()) this.release(g)
    this.guns.clear()
    this.timed.dispose()
  }
}
