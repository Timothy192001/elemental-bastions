// The weapons' shapes: a few dozen triangles each, coloured at their corners. `aDye` says how much of a corner takes the
// colours of the soldier's side. A thing for the hand has its grip at the origin, y along it, z the way it is turned.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SPEAR, type Thing } from './rules.ts'

const WOOD = 0x6f4d30
const DARK = 0x33241a
const HIDE = 0x4a3323
const STEEL = 0xb9c0c8
const IRON = 0x5f646b
const PALE = 0xe6dcc4
/** what the side's colour is laid over */
const CLOTH = 0xffffff

function part(g: THREE.BufferGeometry, hex: number, dye = 0): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g
  o.deleteAttribute('uv')
  const n = o.getAttribute('position').count
  const c = new THREE.Color(hex)
  const colour = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colour, i * 3)
  o.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  o.setAttribute('aDye', new THREE.BufferAttribute(new Float32Array(n).fill(dye), 1))
  return o
}
const join = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(list)!
const rod = (r0: number, r1: number, from: number, to: number, sides = 6): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, to - from, sides, 1).translate(0, (from + to) / 2, 0)

/** A blade with a ridge: broad across x, thin along z. */
function blade(from: number, wide: number, belly: number, tip: number, thick: number): THREE.BufferGeometry[] {
  return [
    part(new THREE.ConeGeometry(wide, tip - belly, 4).scale(1, 1, thick).translate(0, (tip + belly) / 2, 0), STEEL),
    part(new THREE.CylinderGeometry(wide, wide * 0.3, belly - from, 4, 1, true).scale(1, 1, thick).translate(0, (from + belly) / 2, 0), STEEL),
  ]
}

function spear(): THREE.BufferGeometry {
  return join([
    part(rod(0.017, 0.015, SPEAR.foot + 0.08, 1.24), WOOD),
    part(rod(0.005, 0.02, SPEAR.foot, SPEAR.foot + 0.1, 5), IRON),
    part(rod(0.0195, 0.0195, -0.14, 0.14), HIDE),
    // a tuft in the side's colour under the blade, so the ranks show whose they are
    part(new THREE.ConeGeometry(0.058, 0.17, 7, 1, true).translate(0, 1.13, 0), CLOTH, 1),
    part(rod(0.024, 0.017, 1.19, 1.27), IRON),
    ...blade(1.25, 0.046, 1.32, SPEAR.tip, 0.3),
  ])
}

function maul(): THREE.BufferGeometry {
  return join([
    part(rod(0.021, 0.019, -0.32, 0.8), WOOD),
    part(rod(0.0245, 0.0245, -0.28, -0.08), HIDE),
    part(rod(0.0245, 0.0245, 0.08, 0.24), CLOTH, 1),
    // the head lies across the haft, its face ahead
    part(new THREE.BoxGeometry(0.15, 0.16, 0.24).translate(0, 0.8, 0.03), IRON),
    part(new THREE.BoxGeometry(0.175, 0.185, 0.06).translate(0, 0.8, 0.15), STEEL),
    part(new THREE.ConeGeometry(0.07, 0.17, 4).rotateX(-Math.PI / 2).translate(0, 0.8, -0.17), IRON),
  ])
}

function sword(): THREE.BufferGeometry {
  return join([
    part(rod(0.015, 0.015, -0.08, 0.08), HIDE),
    part(new THREE.IcosahedronGeometry(0.026, 0).translate(0, -0.1, 0), IRON),
    part(new THREE.BoxGeometry(0.03, 0.022, 0.16).translate(0, 0.088, 0), IRON),
    // (its edge ahead)
    ...blade(0.09, 0.034, 0.54, 0.68, 0.24).map((g) => g.rotateY(Math.PI / 2)),
  ])
}

function bow(): THREE.BufferGeometry {
  const at = [[-0.78, -0.13], [-0.66, -0.12], [-0.36, -0.02], [-0.1, 0.02], [0.1, 0.02], [0.36, -0.02], [0.66, -0.12], [0.78, -0.13]] as const
  const line = new THREE.CatmullRomCurve3(at.map(([y, z]) => new THREE.Vector3(0, y, z)))
  return join([
    part(new THREE.TubeGeometry(line, 14, 0.016, 4), DARK),
    part(rod(0.022, 0.022, -0.08, 0.08).translate(0, 0, 0.02), CLOTH, 1),
    part(rod(0.0035, 0.0035, -0.77, 0.77, 3).translate(0, 0, -0.13), PALE),
  ])
}

/** The board: bent round the arm, square above, drawn in below. */
function board(half: number, deep: number, across: number, down: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 1, across, down)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const v = 0.5 - p.getY(i)
    const wide = (v < 0.12 ? 0.9 + v * 0.8 : 1) * (1 - 0.62 * Math.max(0, (v - 0.55) / 0.45) ** 2)
    const a = p.getX(i) * half * wide * 0.58
    p.setXYZ(i, Math.sin(a) * 0.5, 0.52 - v * 1.04, (Math.cos(a) - 1) * 0.42 - deep)
  }
  if (deep > 0) (g.index!.array as Uint16Array).reverse()
  g.computeVertexNormals()
  return g
}

function shield(): THREE.BufferGeometry {
  return join([
    part(board(1, 0, 6, 6), CLOTH, 1),
    part(board(1, 0.022, 4, 4), WOOD),
    // its rib and boss, standing out before the board
    part(board(0.13, -0.012, 1, 6), STEEL),
    part(new THREE.SphereGeometry(0.085, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6).translate(0, 0.06, 0.008), STEEL),
    part(new THREE.BoxGeometry(0.5, 0.045, 0.03).translate(0, 0.505, -0.035), IRON),
  ])
}

function quiver(): THREE.BufferGeometry {
  const list = [part(new THREE.CylinderGeometry(0.06, 0.046, 0.48, 7, 1), HIDE), part(new THREE.CylinderGeometry(0.064, 0.062, 0.07, 7, 1, true).translate(0, 0.17, 0), CLOTH, 1)]
  for (let i = 0; i < 4; i++) {
    const a = i * 1.9 + 0.4
    const x = Math.cos(a) * 0.028
    const z = Math.sin(a) * 0.028
    list.push(part(rod(0.005, 0.005, 0.2, 0.42, 3).translate(x, 0, z), WOOD), part(new THREE.BoxGeometry(0.036, 0.1, 0.004).rotateY(a).translate(x, 0.38, z), PALE))
  }
  return join(list)
}

const MAKE: Readonly<Record<Thing, () => THREE.BufferGeometry>> = { spear, maul, sword, bow, shield, quiver }
export const shapeOf = (t: Thing): THREE.BufferGeometry => MAKE[t]()
