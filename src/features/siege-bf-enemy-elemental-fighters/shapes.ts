// What an elemental fighter wears and carries that a soldier does not, as geometry made once a siege (runs without a page):
// the stole and mantle of their order over the robe, the element held in their hands, the bits of it that drift about them,
// the sigil under their feet and what they throw. Each about its own middle; the stole in the frame of the neck (+y up the
// back, +z forward), the rest round about their origin.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'

/** The order's cloth: a deep shade of the side's colour, a bright hem of its element, and a lining. */
export interface Dye { cloth: number; hem: number; lining: number; glow: number }

export const DYES: Readonly<Record<FactionId, Dye>> = {
  flame: { cloth: 0x5a1410, hem: 0xf0a040, lining: 0x2a0c0a, glow: 0xff6a1e },
  tide: { cloth: 0x0f3a63, hem: 0x9fe8ff, lining: 0x0a2238, glow: 0x6fd8ff },
  stone: { cloth: 0x2c4a22, hem: 0xc9b45a, lining: 0x1a2a14, glow: 0x9be36a },
  gale: { cloth: 0xd9d2bd, hem: 0xe7b441, lining: 0x8a8576, glow: 0xdff2ff },
}

/** How bright the element's light is in the hands, about the feet and in flight (linear, before the instance's own share). */
export function glowOf(faction: FactionId): THREE.Color {
  return new THREE.Color(DYES[faction].glow)
}

type Paint = (u: number, v: number) => number

/** A sheet of cloth from `at(u, v)`, painted by `paint` (a colour for each corner), two-sided by being drawn both ways. */
function sheet(nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => void, paint: Paint): THREE.BufferGeometry {
  const pos: number[] = []
  const col: number[] = []
  const p = new THREE.Vector3()
  const c = new THREE.Color()
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu
    const v = j / nv
    at(u, v, p)
    pos.push(p.x, p.y, p.z)
    c.set(paint(u, v))
    col.push(c.r, c.g, c.b)
  }
  const index: number[] = []
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i
    const b = a + nu + 1
    index.push(a, b, a + 1, a + 1, b, b + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * The stole of their order: a mantle over the shoulders, open at the throat, two long ends down the front to the knees and a
 * short cape down the back, in the frame of the neck. Clear of the robe the crowd's body already wears (a hand's breadth out).
 */
export function stoleGeometry(faction: FactionId): THREE.BufferGeometry {
  const d = DYES[faction]
  const hem = (edge: number): number => (edge < 0.11 ? d.hem : d.cloth)
  const parts: THREE.BufferGeometry[] = []
  // the mantle: from the neck out over the shoulders, round the back, open in front
  parts.push(sheet(18, 3, (u, v, o) => {
    const a = (u - 0.5) * Math.PI * 1.62
    const rx = 0.13 + v * 0.2
    const rz = 0.12 + v * 0.07
    o.set(Math.sin(a) * rx, 0.03 - v * 0.2 - 0.04 * v * Math.abs(Math.sin(a)), -Math.cos(a) * rz - 0.01)
  }, (u, v) => (v > 0.7 ? d.hem : u < 0.06 || u > 0.94 ? d.hem : d.cloth)))
  // the two ends, down the chest and the front of the robe, a little apart
  for (const s of [-1, 1]) {
    parts.push(sheet(2, 12, (u, v, o) => {
      const y = 0.01 - v * 1.02
      const chest = 0.13 + 0.05 * smooth(0, 0.35, -y) - 0.03 * smooth(0.55, 0.9, -y)
      o.set(s * (0.075 + 0.02 * v) + (u - 0.5) * (0.1 + 0.03 * v), y, chest + 0.03 + 0.02 * v)
    }, (u, v) => (v > 0.9 ? d.hem : hem(Math.min(u, 1 - u)))))
  }
  // the cape down the back, to the middle of the thighs
  parts.push(sheet(6, 10, (u, v, o) => {
    const y = -0.16 - v * 0.82
    const w = 0.42 + 0.16 * v
    const x = (u - 0.5) * w
    o.set(x, y, -0.17 - 0.07 * v - 0.03 * Math.cos((u - 0.5) * Math.PI) - 0.025 * Math.abs(u - 0.5) * 2)
  }, (u, v) => (v > 0.88 || u < 0.06 || u > 0.94 ? d.hem : d.cloth)))
  const g = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return g
}

/** The element held in the hands: a flame's tongue, a ball of water, a stone, a ring of wind. About 1 m across (scaled). */
export function orbGeometry(faction: FactionId): THREE.BufferGeometry {
  if (faction === 'stone') return new THREE.DodecahedronGeometry(0.5, 0)
  if (faction === 'gale') return new THREE.TorusGeometry(0.42, 0.08, 6, 18)
  if (faction === 'flame') return new THREE.ConeGeometry(0.42, 1.2, 9, 1, true).translate(0, 0.35, 0)
  return new THREE.IcosahedronGeometry(0.5, 1)
}

/** The bits of the element that drift about them (as the champion's aura had them, at a person's size). */
export function moteGeometry(faction: FactionId): THREE.BufferGeometry {
  if (faction === 'tide') return new THREE.OctahedronGeometry(0.05, 0).scale(0.55, 1.9, 0.55)
  if (faction === 'stone') return new THREE.DodecahedronGeometry(0.06, 0).scale(1, 0.75, 1.15)
  if (faction === 'flame') return new THREE.TetrahedronGeometry(0.045)
  return new THREE.BoxGeometry(0.34, 0.012, 0.03)
}

/** What they throw: a dart of fire, ice or wind, along +z (the stone's breaks the ground and does not fly). */
export function boltGeometry(faction: FactionId): THREE.BufferGeometry {
  if (faction === 'gale') return new THREE.TorusGeometry(0.34, 0.035, 4, 16, Math.PI).rotateX(Math.PI / 2)
  return new THREE.OctahedronGeometry(0.5, faction === 'flame' ? 1 : 0).scale(0.34, 0.34, 1.25)
}

/** The sigil under their feet: a ring with eight marks, dark inside and at its rim (it is added light: dark is nothing). */
export function sigilGeometry(): THREE.BufferGeometry {
  const ring = new THREE.RingGeometry(0.5, 0.78, 48, 2).rotateX(-Math.PI / 2)
  const p = ring.getAttribute('position')
  const shade = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const r = Math.sqrt(p.getX(i) * p.getX(i) + p.getZ(i) * p.getZ(i))
    const k = Math.sin(Math.PI * Math.min(1, Math.max(0, (r - 0.5) / 0.28)))
    shade.fill(k * k, i * 3, i * 3 + 3)
  }
  ring.setAttribute('color', new THREE.BufferAttribute(shade, 3))
  const marks: THREE.BufferGeometry[] = [ring]
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const m = new THREE.PlaneGeometry(0.05, 0.22).rotateX(-Math.PI / 2).translate(0, 0, 0.95).rotateY(a)
    const n = m.getAttribute('position').count
    m.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.8), 3))
    marks.push(m)
  }
  const g = mergeGeometries(marks)!
  for (const m of marks) m.dispose()
  return g
}

/** A soft round glow (white; the instance colours it), made in numbers so that it needs no page. */
export function haloTexture(size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size - 0.5
    const y = (j + 0.5) / size - 0.5
    const r = Math.sqrt(x * x + y * y) * 2
    const k = Math.max(0, 1 - r)
    const v = Math.round(255 * Math.min(1, k * k * (0.6 + 0.4 * k) * 1.25))
    const o = (j * size + i) * 4
    data[o] = data[o + 1] = data[o + 2] = v
    data[o + 3] = 255
  }
  const t = new THREE.DataTexture(data, size, size)
  t.needsUpdate = true
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  return t
}

/** The side's armour colour, for checks. */
export const sideColor = (faction: FactionId): number => FACTION_COLORS[faction].main
