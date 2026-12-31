// The breacher's maul and the shieldbearer's shield, built to be made of something: an oak head bound in iron, a planked
// board in an iron rim. Under 200 triangles each, as the things they take the place of, and held in the same way: the grip
// (for the shield its middle) at the origin, y along it, z ahead. Metres.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** What a corner is made of (`aStuff`), for the surface. */
export const STUFF = { wood: 0, metal: 1, hide: 2, paint: 3, cloth: 4, plain: 5, /** wood whose grain runs ahead */ log: 6 } as const
type Stuff = keyof typeof STUFF

const HAFT = 0x6b4a2e
const OAK = 0x59402b
const HIDE = 0x46301f
const IRON = 0x565a60
const WHITE = 0xffffff
/** Bare metal of the older shapes is toned down by this: next to the soldiers it shone near white. */
export const TONE = 0.62

function part(g: THREE.BufferGeometry, hex: number, stuff: Stuff, dye = 0): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g
  o.deleteAttribute('uv')
  const n = o.getAttribute('position').count
  const c = new THREE.Color(hex)
  const colour = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colour, i * 3)
  o.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  o.setAttribute('aDye', new THREE.BufferAttribute(new Float32Array(n).fill(dye), 1))
  o.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(n).fill(STUFF[stuff]), 1))
  return o
}
/** A round piece along y. */
const rod = (r0: number, r1: number, from: number, to: number, sides: number, open = false): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(r1, r0, to - from, sides, 1, open).translate(0, (from + to) / 2, 0)
/** A round piece that lies ahead, at the height of the maul's head. */
const log = (r: number, from: number, to: number, open = false): THREE.BufferGeometry =>
  rod(r, r, from, to, 9, open).rotateX(Math.PI / 2).translate(0, HEAD, 0)
const HEAD = 0.79

export function maul(): THREE.BufferGeometry {
  return mergeGeometries([
    part(rod(0.021, 0.019, -0.32, 0.72, 6), HAFT, 'wood'),
    part(rod(0.0245, 0.0245, -0.28, -0.06, 6, true), HIDE, 'hide'),
    part(rod(0.025, 0.025, 0.1, 0.22, 6, true), WHITE, 'cloth', 1),
    // the head lies across the haft: oak, with an iron hoop shrunk on at either end
    part(log(0.068, -0.115, 0.115, true), OAK, 'log'),
    part(log(0.077, 0.082, 0.142), IRON, 'metal'),
    part(log(0.077, -0.142, -0.082), IRON, 'metal'),
    // straps hold it to the haft, and a short spike stands over it
    part(new THREE.BoxGeometry(0.148, 0.15, 0.036).translate(0, HEAD, 0), IRON, 'metal'),
    part(new THREE.ConeGeometry(0.022, 0.1, 5, 1, true).translate(0, HEAD + 0.12, 0), IRON, 'metal'),
  ])!
}

/** Half the board's width at `v` (0 its upper edge, 1 its point), as a share of the whole. */
export const wide = (v: number): number => (v < 0.1 ? 0.93 + v * 0.7 : 1) * (1 - 0.88 * Math.max(0, (v - 0.36) / 0.64) ** 2.3)
/** A place on the board, curved round the arm: `u` -1 to 1 across, `out` metres before it. */
function place(u: number, v: number, out: number, to: THREE.Vector3): THREE.Vector3 {
  const a = u * wide(v) * 0.58
  return to.set(Math.sin(a) * 0.5, 0.52 - v * 1.04, (Math.cos(a) - 1) * 0.42 + out)
}
const P = new THREE.Vector3()
/** How many flat pieces make the curve. */
const ACROSS = 4
const DOWN = 7

function board(out: number, across: number, down: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(2, 1, across, down)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    place(p.getX(i), 0.5 - p.getY(i), out, P)
    p.setXYZ(i, P.x, P.y, P.z)
  }
  if (out < 0) (g.index!.array as Uint16Array).reverse()
  g.computeVertexNormals()
  return g
}

/** The iron round the edge: a flat band before the board, and the board's thickness. */
function rim(): THREE.BufferGeometry {
  const round: [number, number][] = []
  // (corner by corner with the board's: between others it would cut through the curve)
  for (let i = 0; i <= ACROSS; i++) round.push([1 - (2 * i) / ACROSS, 0])
  for (let i = 1; i <= DOWN; i++) round.push([-1, i / DOWN])
  for (let i = DOWN; i > 0; i--) round.push([1, i / DOWN])
  const at: number[] = []
  const row = ([u, v]: [number, number]): THREE.Vector3[] => {
    const outer = place(u, v, 0.008, new THREE.Vector3())
    // (towards the middle by the same width all round)
    const inner = place(u === 0 ? 0 : u * Math.max(0, 1 - 0.028 / (0.29 * wide(v))), Math.min(0.955, Math.max(0.027, v)), 0.008, new THREE.Vector3())
    return [inner, outer, place(u, v, -0.022, new THREE.Vector3())]
  }
  const rows = round.map(row)
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i]
    const b = rows[(i + 1) % rows.length]
    for (let k = 0; k < 2; k++) for (const p of [a[k], a[k + 1], b[k + 1], a[k], b[k + 1], b[k]]) at.push(p.x, p.y, p.z)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3))
  g.computeVertexNormals()
  return g
}

export function shield(): THREE.BufferGeometry {
  return mergeGeometries([
    part(board(0, ACROSS, DOWN), WHITE, 'paint', 1),
    part(board(-0.022, 2, DOWN), OAK, 'wood'),
    part(rim(), IRON, 'metal'),
    part(new THREE.SphereGeometry(0.078, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.62).translate(0, 0.08, 0.004), IRON, 'metal'),
  ])!
}

/** Tells what the corners of an older shape are made of, by their colour, and takes the shine off its bare metal. */
export function dress(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = g.clone()
  const c = o.getAttribute('color')
  const dye = o.getAttribute('aDye')
  const stuff = new Float32Array(c.count)
  for (let i = 0; i < c.count; i++) {
    const [r, b] = [c.getX(i), c.getZ(i)]
    if (dye.getX(i) > 0) stuff[i] = STUFF.cloth
    // (metal is grey to bluish, wood and hide are brown, feathers and string are pale)
    else if (b >= r) {
      stuff[i] = STUFF.metal
      c.setXYZ(i, r * TONE, c.getY(i) * TONE, b * TONE)
    } else stuff[i] = r > 0.5 ? STUFF.plain : r > 0.1 ? STUFF.wood : STUFF.hide
  }
  o.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 1))
  return o
}
