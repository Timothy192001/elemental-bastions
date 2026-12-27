// Clean green turf: patches with soft, uneven edges, laid on the ground as it is drawn, all of them one mesh. Lit by the
// game's own standard shader, so shadows, the hour and the haze fall on it as on the ground beside it.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/util.ts'

const PIC = 256
/** Spots where it grows thin, and metres the picture covers. */
const BARE = 22
const WIDE = 5

/** Short blades in four greens, painted once; its edges meet. */
export function turfPicture(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(PIC * PIC * 4)
  const rng = makeRng(90210)
  const thin = Array.from({ length: BARE * 3 }, (_, i) => (i % 3 === 2 ? (0.05 + 0.08 * rng()) ** 2 : rng()))
  const greens = [[58, 98, 34], [74, 116, 40], [90, 134, 48], [112, 154, 62]] as const
  for (let i = 0; i < PIC * PIC; i++) {
    const x = (i % PIC) / PIC
    const y = Math.floor(i / PIC) / PIC
    const k = 0.93 + 0.07 * Math.sin(x * 12.566) * Math.sin(y * 12.566)
    out[i * 4] = 66 * k
    out[i * 4 + 1] = 108 * k
    out[i * 4 + 2] = 37 * k
    // (it lies in clumps: its edges are uneven, and the ground shows here and there)
    let bare = 0
    for (let b = 0; b < BARE; b++) {
      const dx = Math.abs(x - thin[b * 3])
      const dy = Math.abs(y - thin[b * 3 + 1])
      const far = (Math.min(dx, 1 - dx) ** 2 + Math.min(dy, 1 - dy) ** 2) / thin[b * 3 + 2]
      if (far < 1) bare += (1 - far) ** 2
    }
    out[i * 4 + 3] = 255 * Math.max(0.3, 1 - bare * 0.75)
  }
  for (let s = 0; s < 5200; s++) {
    const c = greens[Math.min(3, Math.floor(Math.pow(s / 5200, 1.25) * 4))]
    const long = 5 + rng() * 8
    const lean = (rng() - 0.5) * 0.9
    let x = rng() * PIC
    let y = rng() * PIC
    for (let t = 0; t < long; t++) {
      const wide = t < long * 0.6 ? 2 : 1
      for (let w = 0; w < wide; w++) {
        const o = ((Math.floor(y) & 255) * PIC + ((Math.floor(x) + w) & 255)) * 4
        out[o] = c[0]
        out[o + 1] = c[1]
        out[o + 2] = c[2]
      }
      x += lean
      y += 1
    }
  }
  return out
}

export function turfMaterial(): THREE.MeshStandardMaterial {
  const map = new THREE.DataTexture(turfPicture(), PIC, PIC, THREE.RGBAFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return new THREE.MeshStandardMaterial({
    name: 'vibrant-turf', map, vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.6,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -3,
  })
}

export interface Patch { x: number; z: number; r: number }

const ROUND = 20
const RINGS = 5
/** Blades of a tuft, and tufts for each metre of a patch's radius. */
const BLADES = 6
const TUFTS = 7

/** The patches as one geometry on `ground`. No patches: one corner nobody sees, so that the mesh keeps its shape. */
export function layTurf(patches: readonly Patch[], ground: (x: number, z: number) => number, seed: number, up = 0.03, share = 1): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const col: number[] = []
  const index: number[] = []
  const rng = makeRng(seed * 31 + 3)
  for (const p of patches) {
    const from = pos.length / 3
    const [a1, a2, a3] = [rng() * 7, rng() * 7, rng() * 7]
    const shade = 0.9 + rng() * 0.2
    const put = (x: number, z: number, alpha: number): void => {
      pos.push(x, ground(x, z) + up, z)
      uv.push(x / WIDE, z / WIDE)
      col.push(shade, shade, shade * 0.96, alpha)
    }
    put(p.x, p.z, 0.96)
    for (let i = 1; i <= RINGS; i++) for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2
      const edge = 0.8 + 0.12 * Math.sin(a * 2 + a1) + 0.09 * Math.sin(a * 3 + a2) + 0.06 * Math.sin(a * 5 + a3)
      const r = p.r * edge * (i / RINGS)
      put(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, i === RINGS ? 0 : i === RINGS - 1 ? 0.5 : 0.96)
    }
    for (let j = 0; j < ROUND; j++) {
      const k = (j + 1) % ROUND
      index.push(from, from + 1 + j, from + 1 + k)
      for (let i = 0; i < RINGS - 1; i++) {
        const q = from + 1 + i * ROUND
        index.push(q + j, q + ROUND + j, q + k, q + k, q + ROUND + j, q + ROUND + k)
      }
    }
  }
  const flat = pos.length / 3
  for (const p of patches) for (let t = Math.round(p.r * TUFTS * share); t > 0; t--) {
    const a = rng() * Math.PI * 2
    const off = p.r * 0.78 * Math.sqrt(rng())
    const x = p.x + Math.sin(a) * off
    const z = p.z + Math.cos(a) * off
    const y = ground(x, z)
    const u = rng() * 9
    const lit = 0.9 + rng() * 0.35
    for (let b = 0; b < BLADES; b++) {
      const w = rng() * Math.PI * 2
      const high = 0.13 + rng() * 0.17
      const lean = 0.05 + rng() * 0.11
      const [sx, sz] = [Math.sin(w), Math.cos(w)]
      const from = pos.length / 3
      pos.push(x + sx * 0.04 - sz * 0.018, y, z + sz * 0.04 + sx * 0.018, x + sx * 0.04 + sz * 0.018, y, z + sz * 0.04 - sx * 0.018, x + sx * (0.04 + lean), y + high, z + sz * (0.04 + lean))
      for (const k of [0.75, 0.75, 1.5]) {
        uv.push(u, u * 0.37)
        // (the picture's own clumps are taken out of the blades again: they are whole)
        col.push(lit * k, lit * k, lit * k * 0.85, 2.6)
      }
      // seen from both sides, and lit from above on both
      index.push(from, from + 1, from + 2, from + 1, from, from + 2)
    }
  }
  if (!patches.length) {
    pos.push(0, 0, 0)
    uv.push(0, 0)
    col.push(1, 1, 1, 0)
    index.push(0, 0, 0)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(index)
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let i = flat; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  return g
}

/** Seeded places for turf: never on a wall (`room`: metres to the nearest), never two on one spot. */
export function findPatches(o: { n: number; tries: number; size: readonly [number, number]; seed: number; spot: (rng: () => number) => { x: number; z: number }; room: (x: number, z: number, r: number) => boolean }): Patch[] {
  const rng = makeRng(o.seed * 131 + 17)
  const out: Patch[] = []
  for (let i = 0; i < o.tries && out.length < o.n; i++) {
    const { x, z } = o.spot(rng)
    const r = o.size[0] + (o.size[1] - o.size[0]) * rng()
    if (out.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < ((p.r + r) * 0.55) ** 2) || !o.room(x, z, r)) continue
    out.push({ x, z, r })
  }
  return out
}

export class Turf {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(parent: THREE.Object3D) {
    this.mesh = new THREE.Mesh(layTurf([], () => 0, 1), turfMaterial())
    this.mesh.name = 'vibrant-turf'
    this.mesh.receiveShadow = true
    // under everything else that lies on the ground
    this.mesh.renderOrder = -2
    this.mesh.raycast = () => undefined
    parent.add(this.mesh)
  }

  lay(patches: readonly Patch[], ground: (x: number, z: number) => number, seed: number, up?: number, share?: number): void {
    this.mesh.geometry.dispose()
    this.mesh.geometry = layTurf(patches, ground, seed, up, share)
    this.mesh.visible = patches.length > 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
  }
}
