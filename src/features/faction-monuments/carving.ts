// Shapes for the monuments: hewn pieces, painted by the faction's tokens and merged to one mesh a surface and moving part.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'

export type V3 = readonly [number, number, number]
export type SurfaceId = 'stone' | 'trim' | 'metal' | 'glow' | 'cloth' | 'ice'

const { smoothstep } = THREE.MathUtils

/** Upright, its foot at y = 0; four or more sides, a flat one to the front. */
export function prism(sides: number, foot: number, top: number, height: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(top, foot, height, sides, 1).rotateY(Math.PI / sides).translate(0, height / 2, 0)
}

/** A block round its middle, its edges worn. */
export function block(w: number, h: number, d: number, worn = 0.05): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 1, Math.min(worn, w * 0.3, h * 0.3, d * 0.3))
}

/** Turned on a wheel: (radius, height) from the foot up. */
export function turned(profile: readonly (readonly [number, number])[], sides = 20): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides).rotateY(Math.PI / sides)
}

/** A gem on its point: `h` high round its middle. */
export function gem(r: number, h: number, sides = 6): THREE.BufferGeometry {
  return turned([[0, -h / 2], [r, -h * 0.1], [r * 0.82, h * 0.16], [0, h / 2]], sides)
}

export interface Put {
  at?: V3
  /** Euler angles, XYZ */
  turn?: V3
  /** the moving part it belongs to; left out: what stands still */
  part?: string
  /** round things keep their soft light, hewn ones show their faces */
  smooth?: boolean
  /** lighter or darker than its surface */
  tone?: number
}

export class Carving {
  private readonly bins = new Map<string, Map<SurfaceId, THREE.BufferGeometry[]>>()
  private readonly albedo: Record<SurfaceId, THREE.Color>
  private readonly weathering: THREE.Color
  /** ice at its foot, where it is thickest */
  private readonly deep: THREE.Color
  private readonly rnd: () => number

  constructor(faction: FactionId) {
    const { materials: m, details } = FACTION_TOKENS[faction]
    const c = (hex: string): THREE.Color => new THREE.Color(hex)
    this.albedo = { stone: c(m.primaryStone.albedo), trim: c(m.trim.albedo), metal: c(m.metal.albedo), glow: c(m.glow.albedo), cloth: c(details.banner), ice: c(details.weathering).lerp(c(m.glow.albedo), 0.35) }
    this.deep = c(m.glow.albedo).lerp(c(m.metal.albedo), 0.35)
    this.weathering = c(details.weathering)
    this.rnd = makeRng(faction.length * 97 + faction.charCodeAt(0))
  }

  put(surface: SurfaceId, shape: THREE.BufferGeometry, { at = [0, 0, 0], turn = [0, 0, 0], part = '', smooth = false, tone = 1 }: Put = {}): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
    if (!smooth) g.computeVertexNormals()
    this.paint(g, surface, tone * (0.94 + this.rnd() * 0.12), part === '')
    let bin = this.bins.get(part)
    if (!bin) this.bins.set(part, (bin = new Map()))
    const list = bin.get(surface)
    if (list) list.push(g)
    else bin.set(surface, [g])
    return this
  }

  /** The surface's colour, darker at the foot, weathered where rain and soot settle; and the grain laid on in metres. */
  private paint(g: THREE.BufferGeometry, surface: SurfaceId, tone: number, standing: boolean): void {
    const { position: p, normal: n, uv } = g.attributes
    const colors = new Float32Array(p.count * 3)
    const c = new THREE.Color()
    const mineral = surface === 'stone' || surface === 'trim'
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
      c.copy(this.albedo[surface])
      if (mineral) c.lerp(this.weathering, 0.45 * smoothstep(n.getY(i), 0.55, 0.95))
      if (surface === 'ice') c.lerp(this.deep, 0.85 * (1 - smoothstep(standing ? y : 9, 0.4, 8)))
      if (surface !== 'glow') c.multiplyScalar(tone * (standing ? 0.7 + 0.3 * smoothstep(y, 0, 1.6) : 1))
      c.toArray(colors, i * 3)
      if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / 1.7, p.getZ(i) / 1.7)
      else uv.setXY(i, (ax > az ? p.getZ(i) : p.getX(i)) / 1.7, y / 1.7)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }

  /** Merged; by moving part, then by surface. */
  finish(): Map<string, Map<SurfaceId, THREE.BufferGeometry>> {
    const out = new Map<string, Map<SurfaceId, THREE.BufferGeometry>>()
    for (const [part, bin] of this.bins) {
      const made = new Map<SurfaceId, THREE.BufferGeometry>()
      for (const [surface, list] of bin) {
        const g = mergeGeometries(list)
        if (!g) throw new Error(`${part || 'still'} ${surface}: these shapes do not go together`)
        for (const old of list) old.dispose()
        made.set(surface, g)
      }
      out.set(part, made)
    }
    this.bins.clear()
    return out
  }
}

/** A tiling grain for colour and relief: 1 where the surface is whole, darker in its pits. */
export function grain(): THREE.DataTexture {
  const N = 64
  const rnd = makeRng(41)
  const v = new Float32Array(N * N)
  for (const [cells, k] of [[6, 0.4], [16, 0.35], [64, 0.25]] as const) {
    const grid = Array.from({ length: cells * cells }, rnd)
    const at = (i: number, j: number): number => grid[(j % cells) * cells + (i % cells)]
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * cells
      const w = (y / N) * cells
      const [i, j] = [Math.floor(u), Math.floor(w)]
      const [fu, fw] = [smoothstep(u - i, 0, 1), smoothstep(w - j, 0, 1)]
      v[y * N + x] += k * ((at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fw) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fw)
    }
  }
  const px = new Uint8Array(N * N * 4)
  v.forEach((a, i) => px.fill(Math.round(255 * Math.min(1, 0.62 + a * 0.62)), i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4))
  const t = new THREE.DataTexture(px, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
