// What the soldiers carry, in the townsfolk's own format: spear and shield, bow and arrow, staff. A thing in the hand hangs
// on the bones `propR` / `propL`: their origin is the middle of the fist, y runs along the fist, z the way the fingers point.
import * as THREE from 'three'
import { BONE } from '../../bases/city-details/living-citizens/rig.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { LAYER } from '../../bases/city-details/living-citizens/material.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { KIND, type Shape } from '../hero-grade-npcs/bake.ts'
import type { Band } from './rules.ts'

interface Stuff {
  bone: keyof typeof BONE
  slot: keyof typeof SLOT
  layer: keyof typeof LAYER
  rough: number
  metal?: number
  /** a colour of its own instead of the dye, and how much of it shines by itself */
  own?: THREE.Color
  glow?: number
  open?: number
}

/** The string's place at rest, and the bow's tips, from the fist of the left hand. */
export const STRING = { z: -0.155, tip: 0.74, tipZ: -0.15 } as const
/** The front of the shield's board from the left fist: its middle. */
export const BOARD = { y: -0.02, z: 0.1, height: 0.94, radius: 0.42, half: 0.58, flat: 0.8 } as const

/** Collects shapes with what they are made of. */
class Rack {
  private readonly list: { g: THREE.BufferGeometry; s: Stuff }[] = []
  put(g: THREE.BufferGeometry, s: Stuff): void {
    this.list.push({ g, s })
  }

  shape(): Shape {
    let v = 0, t = 0
    for (const { g } of this.list) {
      v += g.attributes.position.count
      t += g.index ? g.index.count : g.attributes.position.count
    }
    const o: Shape = {
      position: new Float32Array(v * 3), normal: new Float32Array(v * 3), uv: new Float32Array(v * 2), bone: new Float32Array(v * 3), part: new Float32Array(v * 2),
      surf: new Float32Array(v * 4), hero: new Float32Array(v * 4), heroUv: new Float32Array(v * 2), index: new Uint32Array(t),
    }
    let at = 0, i = 0
    for (const { g, s } of this.list) {
      const { position, normal, uv } = g.attributes, n = position.count
      o.position.set(position.array as Float32Array, at * 3)
      o.normal.set(normal.array as Float32Array, at * 3)
      for (let k = 0; k < n; k++) {
        const a = at + k
        o.uv[a * 2] = uv.getX(k) * 0.3
        o.uv[a * 2 + 1] = uv.getY(k) * 0.6
        o.bone[a * 3] = o.bone[a * 3 + 1] = BONE[s.bone]
        o.part[a * 2] = SLOT[s.slot]
        o.part[a * 2 + 1] = s.open ?? 1
        o.surf.set([s.rough, s.metal ?? 0, LAYER[s.layer], s.glow ?? 0], a * 4)
        o.hero.set(s.own ? [KIND.own, s.own.r, s.own.g, s.own.b] : [KIND.dyed, 1, 1, 1], a * 4)
      }
      const c = g.index ? g.index.count : n
      for (let k = 0; k < c; k++) o.index[i++] = at + (g.index ? g.index.getX(k) : k)
      at += n
      g.dispose()
    }
    return o
  }
}

const WOOD: Omit<Stuff, 'bone'> = { slot: 'wood', layer: 'grain', rough: 0.72 }
const STEEL: Omit<Stuff, 'bone'> = { slot: 'metal', layer: 'metal', rough: 0.36, metal: 0.85 }
const HIDE: Omit<Stuff, 'bone'> = { slot: 'leather', layer: 'hide', rough: 0.75 }

const rod = (r0: number, r1: number, from: number, to: number, sides: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, to - from, sides, 1).translate(0, (from + to) / 2, 0)

function spear(r: Rack, band: Band): void {
  const bone = 'propR', n = [8, 6, 4][band]
  r.put(rod(0.0165, 0.0145, -0.86, 1.42, n), { ...WOOD, bone })
  // a leaf of steel with a ridge down its middle, a socket and a collar, a spike at the foot
  r.put(leaf(1.44, 0.3, 0.036, 0.011), { ...STEEL, bone })
  if (band < 2) {
    r.put(rod(0.021, 0.014, 1.33, 1.47, n), { ...STEEL, bone })
    r.put(rod(0.004, 0.019, -0.98, -0.84, n), { ...STEEL, bone })
    // where the hand goes
    r.put(rod(0.0185, 0.0185, -0.16, 0.14, n), { ...HIDE, bone })
    r.put(new THREE.TorusGeometry(0.021, 0.006, 4, 8).rotateX(Math.PI / 2).translate(0, 1.33, 0), { bone, slot: 'trim', layer: 'metal', rough: 0.4, metal: 0.7 })
  }
}

/** A blade from `y` up, both sides, sharp at the rim. */
function leaf(y: number, long: number, wide: number, thick: number): THREE.BufferGeometry {
  const p: number[] = [], rows = [[0, 0.35], [0.22, 1], [0.6, 0.72], [1, 0]] as const
  const tri = (...v: number[][]): void => void v.forEach((q) => p.push(...q))
  for (let i = 0; i + 1 < rows.length; i++) for (const side of [1, -1]) for (const face of [1, -1]) {
    const [u0, w0] = rows[i], [u1, w1] = rows[i + 1]
    const a = [side * wide * w0, y + long * u0, 0], b = [side * wide * w1, y + long * u1, 0]
    const c = [0, y + long * u0, face * thick * Math.min(1, w0 + 0.3)], e = [0, y + long * u1, face * thick * w1]
    if (side * face > 0) tri(c, a, b, c, b, e)
    else tri(c, b, a, c, e, b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2).map((_, i) => p[Math.floor(i / 2) * 3 + (i % 2)] * 4), 2))
  g.computeVertexNormals()
  return g
}

/** The board: its middle at the front, bent round the arm, cut in below. `u` -1..1 across, `v` 0 at the top .. 1. */
function boardAt(u: number, v: number, deep = 0): [number, number, number] {
  const B = BOARD, w = v < 0.12 ? 0.88 + v : 1 - 0.72 * (Math.max(0, v - 0.5) / 0.5) ** 2
  const a = u * w * B.half
  return [Math.sin(a) * B.radius, B.y + B.height * (0.5 - v), B.z - deep - (1 - Math.cos(a)) * B.radius * B.flat]
}

/** Part of the board, `half` of its width to each side; its far side when `deep`. */
function sheet(across: number, down: number, half: number, deep: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, across, down), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...boardAt(p.getX(i) * 2 * half, 0.5 - p.getY(i), deep))
  if (deep > 0) g.index!.array.reverse()
  g.computeVertexNormals()
  return g
}

/** A bent board on the left arm, its rim and boss, and the grip behind it. */
function shield(r: Rack, band: Band): void {
  const bone = 'propL', B = BOARD, n = [10, 6, 3][band], rows = [10, 7, 4][band]
  r.put(sheet(n, rows, 1, 0), { bone, slot: 'outer', layer: 'hide', rough: 0.6 })
  // a band of the city's trim down the middle
  r.put(sheet(2, rows, 0.2, -0.004), { bone, slot: 'trim', layer: 'hide', rough: 0.55, metal: 0.1 })
  if (band === 2) return
  r.put(sheet(n, rows, 1, 0.014), { ...WOOD, bone, open: 0.7 })
  const rim: THREE.Vector3[] = []
  const at = (u: number, v: number): void => void rim.push(new THREE.Vector3(...boardAt(u, v, 0.007)))
  for (let i = 0; i < 6; i++) at(-1 + i / 3, 0)
  for (let i = 0; i < 9; i++) at(1, i / 9)
  for (let i = 0; i < 4; i++) at(1 - i / 2, 1)
  for (let i = 0; i < 9; i++) at(-1, 1 - i / 9)
  r.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true, 'catmullrom', 0.2), [44, 28, 0][band], 0.012, 4, true), { ...STEEL, bone })
  r.put(new THREE.SphereGeometry(0.075, n + 2, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5).translate(0, B.y + 0.05, B.z), { ...STEEL, bone })
  r.put(rod(0.012, 0.012, -0.08, 0.08, 5), { ...HIDE, bone })
}

function bow(r: Rack, band: Band): void {
  const bone = 'propL', S = STRING
  // limbs that curve back and turn out again at the tips
  const line = new THREE.CatmullRomCurve3([[-S.tip, S.tipZ], [-0.62, -0.135], [-0.34, -0.025], [-0.1, 0.012], [0.1, 0.012], [0.34, -0.025], [0.62, -0.135], [S.tip, S.tipZ]].map(([y, z]) => new THREE.Vector3(0, y, z)))
  r.put(new THREE.TubeGeometry(line, [22, 12, 6][band], 0.0135, [6, 5, 3][band]), { ...WOOD, bone })
  if (band < 2) {
    r.put(rod(0.018, 0.018, -0.075, 0.075, 7).translate(0, 0, 0.012), { ...HIDE, bone })
    for (const s of [1, -1]) r.put(rod(0.016, 0.013, -0.02, 0.02, 6).translate(0, s * 0.4, -0.045), { bone, slot: 'trim', layer: 'metal', rough: 0.45, metal: 0.5 })
  }
  // The string: its ends on the bow, its middle on the other bone, which is wherever the string is held.
  const w = band === 2 ? 0.004 : 0.0022
  for (const s of [1, -1]) {
    const g = new THREE.CylinderGeometry(w, w, 1, 3, 1, true)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i), s * S.tip * 0.985, p.getZ(i) + S.tipZ)
    else p.setY(i, 0)
    r.put(g, { slot: 'white', layer: 'weave', rough: 0.8, bone })
  }
  // the arrow, pointing up its bone's y
  r.put(rod(0.0045, 0.0045, 0, 0.72, 4), { ...WOOD, bone: 'propR' })
  r.put(new THREE.ConeGeometry(0.011, 0.06, 4).translate(0, 0.75, 0), { ...STEEL, bone: 'propR' })
  if (band < 2) for (let i = 0; i < 3; i++) r.put(new THREE.PlaneGeometry(0.022, 0.11).translate(0.012, 0.085, 0).rotateY((i * Math.PI * 2) / 3), { bone: 'propR', slot: 'white', layer: 'weave', rough: 0.9 })
  // the quiver on the back, with its arrows
  const quiver: Stuff = { ...HIDE, bone: 'chest' }
  const sling = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateZ(0.42).rotateX(-0.08).translate(-0.02, 1.25, -0.205)
  r.put(sling(new THREE.CylinderGeometry(0.052, 0.042, 0.46, [10, 7, 5][band], 1, band === 2)), quiver)
  if (band < 2) for (let i = 0; i < 5; i++) {
    const a = i * 2.4, x = Math.cos(a) * 0.026, z = Math.sin(a) * 0.026
    r.put(sling(rod(0.004, 0.004, 0.2, 0.36, 3).translate(x, 0, z)), { ...WOOD, bone: 'chest' })
    r.put(sling(new THREE.PlaneGeometry(0.026, 0.09).rotateY(a).translate(x, 0.33, z)), { bone: 'chest', slot: i % 2 ? 'trim' : 'white', layer: 'weave', rough: 0.9 })
  }
}

function staff(r: Rack, band: Band, faction: FactionId): void {
  const bone = 'propR', n = [8, 6, 4][band], light = new THREE.Color(FACTION_COLORS[faction].accent)
  r.put(rod(0.02, 0.016, -1.08, 0.86, n), { ...WOOD, bone })
  // a ring of metal with the city's stone in it
  r.put(new THREE.TorusGeometry(0.085, 0.012, [6, 5, 3][band], [18, 12, 7][band]).translate(0, 0.945, 0), { ...STEEL, bone })
  r.put(new THREE.IcosahedronGeometry(0.046, band === 0 ? 1 : 0).translate(0, 0.945, 0), { bone, slot: 'white', layer: 'metal', rough: 0.25, own: light, glow: 1.1 })
  if (band === 2) return
  for (const y of [0.76, 0.3]) r.put(rod(0.023, 0.021, y, y + 0.05, n), { bone, slot: 'trim', layer: 'metal', rough: 0.4, metal: 0.7 })
  r.put(rod(0.0215, 0.021, -0.17, 0.15, n), { ...HIDE, bone })
}

/** The weapons of a role. */
export function weapons(role: SoldierRole, band: Band, faction: FactionId): Shape {
  const r = new Rack()
  if (role === 'guard') {
    spear(r, band)
    shield(r, band)
  } else if (role === 'archer') bow(r, band)
  else staff(r, band, faction)
  return r.shape()
}

/** The string's middle vertices belong to the hand that draws it: `weapons` leaves them at y 0 on the bow's bone. */
export function strung(s: Shape): void {
  for (let i = 0; i < s.position.length / 3; i++) {
    if (s.bone[i * 3] !== BONE.propL || s.part[i * 2] !== SLOT.white || Math.abs(s.position[i * 3 + 1]) > 1e-6) continue
    s.bone[i * 3] = s.bone[i * 3 + 1] = BONE.propR
  }
}
