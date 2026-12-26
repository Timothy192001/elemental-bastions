// The two war banners: their cloth painted once, and rippled each frame on the processor (some 130 corners each), so no
// shader of their own has to be compiled.
import * as THREE from 'three'
import { emblemShapes, shapesDistance } from '../../bases/city-details/banners-emblems-water/emblems.ts'
import { hemAt } from '../../bases/city-details/banners-emblems-water/index.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { ARCH_LOOKS, BANNER } from './looks.ts'

const COLS = 6
const ROWS = 18
const SIDES = [-1, 1] as const

/** The picture, four bytes a pixel, its first row the banner's hem. */
export function paintBanner(faction: FactionId, w: number, h: number, seed: number): Uint8Array<ArrayBuffer> {
  const look = ARCH_LOOKS[faction]
  const read = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const [cloth, thread, trim] = [read(look.cloth), read(look.thread), read(look.trim)]
  const shapes = emblemShapes(faction)
  const rnd = makeRng(seed)
  const out = new Uint8Array(w * h * 4)
  const px = BANNER.width / w
  for (let j = 0; j < h; j++) {
    const y = (1 - (j + 0.5) / h) * BANNER.length // from the bar down
    for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) / w - 0.5) * BANNER.width
      const u = (i + 0.5) / w
      const side = BANNER.width / 2 - Math.abs(x)
      const hem = hemAt(faction, 'war', u) * BANNER.length - y
      const edge = Math.min(side, hem)
      const inside = (d: number): number => Math.min(1, Math.max(0, 0.5 - d / px))
      // the sign in the upper half, two bands with a row of studs under it
      const [ex, ey] = [x / 0.4, (0.95 - y) / 0.4]
      const sign = Math.abs(ex) < 1.25 && Math.abs(ey) < 1.35 ? inside(shapesDistance(shapes, ex, ey) * 0.4) : 0
      const band = Math.max(inside(Math.abs(y - 1.62) - 0.022), inside(Math.abs(y - 1.94) - 0.022))
      const stud = inside(Math.abs(((x + 5) % 0.2) - 0.1) + Math.abs(y - 1.78) - 0.06)
      const gold = Math.max(inside(Math.abs(edge - 0.075) - 0.024), band)
      const bright = Math.max(sign, stud)
      // weave, a darker head under the bar, dust on the hem
      const weave = 0.93 + 0.05 * ((i + j) % 2) + (rnd() - 0.5) * 0.07
      const shade = weave * (0.72 + 0.28 * Math.min(1, y / 0.4)) * (0.82 + 0.18 * Math.min(1, Math.max(0, hem) / 0.6))
      for (let k = 0; k < 3; k++) {
        const under = cloth[k] + (trim[k] - cloth[k]) * gold
        out[(j * w + i) * 4 + k] = Math.min(255, Math.max(0, Math.round((under + (thread[k] - under) * bright) * shade)))
      }
      out[(j * w + i) * 4 + 3] = 255
    }
  }
  return out
}

/** The cloth never stands out further than this, whatever the wind. */
export const REACH = 0.24

export class WarBanners {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly map: THREE.DataTexture
  /** x and y under the bar of every corner, for the ripples. */
  private readonly rest: Float32Array
  private readonly calm: boolean

  constructor(faction: FactionId, seed: number, lite: boolean, calm: boolean) {
    this.calm = calm
    const [w, h] = lite ? [128, 320] : [256, 640]
    const map = (this.map = new THREE.DataTexture(paintBanner(faction, w, h, seed), w, h))
    map.colorSpace = THREE.SRGBColorSpace
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.anisotropy = 4
    map.needsUpdate = true

    const pos: number[] = []
    const uv: number[] = []
    const rest: number[] = []
    const index: number[] = []
    for (const side of SIDES) {
      const from = pos.length / 3
      for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
        const u = i / COLS
        const x = (u - 0.5) * BANNER.width
        const y = (j / ROWS) * hemAt(faction, 'war', u) * BANNER.length
        pos.push(side * BANNER.x + x, BANNER.top - y, BANNER.z)
        uv.push(u, 1 - y / BANNER.length)
        rest.push(x, y)
        if (i < COLS && j < ROWS) {
          const a = from + j * (COLS + 1) + i
          index.push(a, a + COLS + 1, a + 1, a + 1, a + COLS + 1, a + COLS + 2)
        }
      }
    }
    this.rest = Float32Array.from(rest)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'gate-arch-cloth', map, roughness: 0.92, side: THREE.DoubleSide }))
    this.update(0)
    g.computeBoundingSphere()
    g.boundingSphere!.radius += REACH
  }

  /** One flat loop over plain arrays: numbers handed from function to function here were 18 kB of garbage a frame. */
  update(time: number): void {
    const { rest } = this
    const { position, normal } = this.mesh.geometry.attributes
    const p = position.array as Float32Array
    const n = normal.array as Float32Array
    const t = this.calm ? time * 0.35 : time
    const wind = this.calm ? 0.45 : 1
    const count = rest.length / 2
    for (let i = 0; i < count; i++) {
      const x = rest[i * 2]
      const y = rest[i * 2 + 1]
      const phase = i < count / 2 ? 0 : 2.3
      const free = 0.085 * wind * Math.min(1, y / 1.8)
      const held = 0.03 * Math.min(1, y * 2)
      const a = y * 2.6 + x * 1.1 - t * 2.1 + phase
      const b = y * 5.1 - x * 2.3 - t * 3.7 + phase * 1.7
      // how far it stands out, and its slope across and down
      p[i * 3 + 2] = BANNER.z + free * (Math.sin(a) + 0.4 * Math.sin(b)) + held * Math.cos(x * 8 + phase)
      const across = free * (1.1 * Math.cos(a) - 0.92 * Math.cos(b)) - 8 * held * Math.sin(x * 8 + phase)
      const down = free * (2.6 * Math.cos(a) + 2.04 * Math.cos(b))
      const l = 1 / Math.sqrt(across * across + down * down + 1)
      n[i * 3] = -across * l
      // (the picture's y runs down)
      n[i * 3 + 1] = down * l
      n[i * 3 + 2] = l
    }
    position.needsUpdate = normal.needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.map.dispose()
  }
}
