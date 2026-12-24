// The ladders and grappling lines as they are seen: two instanced meshes of one material, in the scene from the start.
// The men on them are the raid's own figures.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ASSAULT, type Party, type WallAssault } from './assault.ts'

const MOST = 8
/** carried on the shoulder, along the road */
const SHOULDER = 1.35

export interface PartyPose {
  x: number
  y: number
  z: number
  /** about x: 0 upright, + laid outward along the road */
  tilt: number
  /** share of its length that shows (a line flies up) */
  grown: number
}

const ease = (k: number): number => k * k * (3 - 2 * k)

/** Where it stands now, by its foot (pure). `lean`: how it leans on the wall. */
export function poseOf(p: Party, foot: { x: number; z: number }, lean: number): PartyPose {
  const flat = Math.PI / 2
  if (p.phase === 'approach') return { x: p.at.x, y: p.kind === 'ladder' ? SHOULDER : 0, z: p.at.z - 2, tilt: flat, grown: p.kind === 'ladder' ? 1 : 0 }
  if (p.phase === 'raise') {
    const k = ease(Math.min(1, p.t / ASSAULT[p.kind].raise))
    return p.kind === 'rope' ? { ...foot, y: 0, tilt: lean, grown: k } : { ...foot, y: SHOULDER * (1 - k), tilt: flat + (lean - flat) * k, grown: 1 }
  }
  if (p.phase === 'set') return { ...foot, y: 0, tilt: lean, grown: 1 }
  // over it goes: slowly at first, then all at once
  const k = Math.min(1, p.t / ASSAULT.fall) ** 2
  return p.kind === 'rope' ? { ...foot, y: 0, tilt: lean, grown: 1 - k } : { ...foot, y: 0.06 * k, tilt: lean + (flat - lean) * k, grown: 1 }
}

export class AssaultLooks {
  readonly group = new THREE.Group()
  private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, name: 'raid-ladder' })
  private readonly meshes: Record<Party['kind'], THREE.InstancedMesh>
  private readonly lean: Record<Party['kind'], number>
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(a: WallAssault, shadows: boolean) {
    this.group.name = 'upper-wall-ladders'
    const up = a.height + ASSAULT.tip
    this.lean = { ladder: -Math.atan2(ASSAULT.foot, up), rope: -Math.atan2(ASSAULT.foot * 0.9, up) }
    const make = (g: THREE.BufferGeometry): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, this.mat, MOST)
      o.count = 0
      o.frustumCulled = false
      o.castShadow = shadows
      o.receiveShadow = true
      this.group.add(o)
      return o
    }
    this.meshes = { ladder: make(ladder(Math.hypot(ASSAULT.foot, up))), rope: make(rope(Math.hypot(ASSAULT.foot * 0.9, up))) }
  }

  update(a: WallAssault): void {
    const n = { ladder: 0, rope: 0 }
    for (const p of a.parties) {
      if (p.phase === 'gone' || n[p.kind] >= MOST) continue
      const at = poseOf(p, a.foot(p), this.lean[p.kind])
      if (at.grown < 0.02) continue
      this.m.compose(this.p.set(at.x, at.y, at.z), this.q.setFromEuler(this.e.set(at.tilt, 0, 0)), this.s.set(1, at.grown, 1))
      this.meshes[p.kind].setMatrixAt(n[p.kind]++, this.m)
    }
    for (const k of ['ladder', 'rope'] as const) {
      const o = this.meshes[k]
      if (o.count || n[k]) o.instanceMatrix.needsUpdate = true
      o.count = n[k]
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of Object.values(this.meshes)) {
      o.geometry.dispose()
      o.dispose()
    }
    this.mat.dispose()
  }
}

function tinted(g: THREE.BufferGeometry, hex: number, k = 1): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  const c = new THREE.Color(hex).multiplyScalar(k)
  const n = flat.getAttribute('position').count
  const at = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) at.set([c.r, c.g, c.b], i * 3)
  flat.setAttribute('color', new THREE.BufferAttribute(at, 3))
  return flat
}

/** Two poles, rungs, iron at the tips; its foot at 0, up along +y. */
function ladder(long: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    parts.push(tinted(new THREE.CylinderGeometry(0.055, 0.075, long, 7).translate(s * 0.42, long / 2, 0), 0x6b4d2e))
    parts.push(tinted(new THREE.BoxGeometry(0.1, 0.1, 0.42).translate(s * 0.42, long - 0.1, -0.16), 0x45484d))
  }
  const n = Math.floor(long / 0.42)
  for (let i = 1; i < n; i++) parts.push(tinted(new THREE.CylinderGeometry(0.032, 0.032, 0.92, 6).rotateZ(Math.PI / 2).translate(0, i * 0.42, 0), 0x7d5c38, 0.8 + (i % 3) * 0.12))
  return mergeGeometries(parts)
}

/** A knotted line under a three-pronged hook. */
function rope(long: number): THREE.BufferGeometry {
  const parts = [tinted(new THREE.CylinderGeometry(0.035, 0.035, long, 6).translate(0, long / 2, 0), 0xb39a68)]
  for (let y = 0.6; y < long - 0.4; y += 0.75) parts.push(tinted(new THREE.SphereGeometry(0.07, 7, 5).translate(0, y, 0), 0x9b8455))
  for (let i = 0; i < 3; i++) parts.push(tinted(new THREE.TorusGeometry(0.2, 0.035, 5, 8, 2.4).translate(0.2, 0, 0).rotateY((i * Math.PI * 2) / 3 + Math.PI / 2).translate(0, long, 0), 0x45484d))
  return mergeGeometries(parts)
}
