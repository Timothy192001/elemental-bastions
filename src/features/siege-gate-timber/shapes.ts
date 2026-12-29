// The gate's timber and iron as triangles, put together from the city's building kit (`src/bases/city-details/modular-buildings`):
// hewn beams with their edges taken off, straps, bolts, sheaves, rope. No page needed. One geometry a surface.
import * as THREE from 'three'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { mix } from '../../bases/city-details/modular-buildings/fittings.ts'
import { MeshKit, type V2, type V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { TILE } from '../../bases/city-details/modular-buildings/surfaces.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { WINCH } from '../ov83-gatehouse-portcullis/rules.ts'
import { AXLE, BEAM, DOORS, LEAVES, STUFF, type Stuff } from './rules.ts'

/** Wood (rope too) and iron. */
export interface Made { wood: THREE.BufferGeometry; metal: THREE.BufferGeometry }

const SIDES = [-1, 1] as const
const FULL = { bevel: 0.045, under: true } as const
const done = (k: MeshKit): Made => {
  const g = k.geometries()
  return { wood: g.get('wood')!, metal: g.get('metal')! }
}

/** A round of `n` corners. */
const round = (r: number, n: number): V2[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r])

/** A bolt's head on a face that looks along z (`out` 1 or -1). */
function bolt(k: MeshKit, x: number, y: number, z: number, out: number, r: number, tint: number): void {
  if (k.level) return
  const h = r * 0.6
  const foot = round(r, 6)
  const top = round(r * 0.55, 6)
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    k.face('metal', [[x + foot[i][0], y + foot[i][1], z], [x + foot[j][0], y + foot[j][1], z], [x + top[j][0], y + top[j][1], z + out * h], [x + top[i][0], y + top[i][1], z + out * h]], [foot[i][0] + foot[j][0], foot[i][1] + foot[j][1], out * r], tint)
  }
  k.face('metal', top.map(([a, b]): V3 => [x + a, y + b, z + out * h]), [0, 0, out], tint)
}

/** An iron collar round an upright post, bolted on both faces. */
function collar(k: MeshKit, x: number, y: number, z: number, w: number, d: number, s: Stuff, tall = 0.16): void {
  k.box('metal', x, y, z, w + 0.05, tall, d + 0.05, s.iron, { bevel: 0.012, under: true })
  for (const out of SIDES) for (const a of SIDES) bolt(k, x + a * w * 0.28, y + tall / 2, z + out * (d / 2 + 0.025), out, 0.035, s.worn)
}

/** Rope wound `turns` times round something that lies along x. */
function coil(k: MeshKit, x: number, y: number, z: number, r: number, long: number, turns: number, s: Stuff): void {
  const steps = k.level ? 6 : 9
  const pts = Array.from({ length: turns * steps + 1 }, (_, i): V3 => {
    const a = (i / steps) * 2 * Math.PI
    return [x - long / 2 + (long * i) / (turns * steps), y + Math.cos(a) * r, z + Math.sin(a) * r]
  })
  k.bar('wood', pts, (long / turns) * 0.98, 0.05, s.hemp)
}

/** A hewn log along x: eight sides. */
function log(k: MeshKit, x: number, y: number, z: number, long: number, r: number, tint: number): void {
  k.bar('wood', [[x - long / 2, y, z], [x + long / 2, y, z]], r * 2, r * 2, tint, { bevel: r * 0.586, ends: true })
}

/** A wheel on an axle along x. */
function disc(k: MeshKit, x: number, y: number, z: number, outline: readonly V2[], thick: number, tint: number): void {
  k.at(x, y, z, Math.PI / 2, () => k.plate('metal', outline, 0, thick, tint))
}

/** The gantry over the gate, the guides in the gateway and the winch's stand. World places, but for the ground's height.
 *  `boards`: with the flat boards that stand for the side's flags, for whoever hangs cloth there finds them by their size. */
export function gantry(faction: FactionId, level = 0, boards = true): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const rng = makeRng(31)
  const oak = (): number => mix(s.oak, s.dark, rng() * 0.55)
  const [front, back] = LEAVES
  const z0 = FACE + front.z
  const z1 = FACE + back.z
  const zb = z1 + 0.05
  // (damp has crept up from the ground)
  k.shade = (y) => 0.62 + 0.38 * Math.min(1, Math.max(0, y / 1.4))
  for (const a of SIDES) {
    // posts on the wall before, guides from the ground up behind: the leaf runs in them
    k.box('wood', a * 5.25, 6.6, z0, 0.36, BEAM - 6.6, 0.4, oak(), FULL)
    k.box('wood', a * (back.half + 0.1), 0, zb, 0.3, BEAM, 0.44, oak(), FULL)
    k.box('metal', a * (back.half + 0.1), 0, zb, 0.36, 0.34, 0.5, s.iron, { bevel: 0.02 })
    for (const y of [2.1, 4.7]) collar(k, a * (back.half + 0.1), y, zb, 0.3, 0.44, s)
    collar(k, a * 5.25, 7.7, z0, 0.36, 0.4, s)
    // the channel the outer leaf runs in
    k.box('metal', a * (front.half + 0.02), -0.05, z0, 0.12, 5.3, 0.5, mix(s.iron, s.rust, 0.35), { bevel: 0.02 })
    if (!level) for (let y = 0.5; y < 5; y += 0.9) bolt(k, a * (front.half + 0.02), y, z0 - 0.25, -1, 0.038, s.worn)
    // ties from front to back, let into the posts
    k.box('wood', a * 5.05, BEAM - 0.47, (z0 + z1) / 2, 0.3, 0.3, z1 - z0 + 0.9, oak(), FULL)
    // braces from the posts to the beams, lapped on their faces and bolted
    for (const [x, y, z, out] of [[5.25, 1.75, z0 - 0.27, -1], [back.half + 0.1, 1.7, zb + 0.29, 1]] as const) {
      k.bar('wood', [[a * x, BEAM - y, z], [a * (x - 1.5), BEAM - 0.02, z]], 0.14, 0.2, oak(), { bevel: 0.03, ends: true })
      bolt(k, a * (x - 0.09), BEAM - y + 0.12, z + out * 0.07, out, 0.045, s.worn)
      bolt(k, a * (x - 1.4), BEAM - 0.12, z + out * 0.07, out, 0.045, s.worn)
    }
  }
  for (const [z, out] of [[z0, -1], [zb, 1]] as const) {
    k.box('wood', 0, BEAM - 0.21, z, 11, 0.42, 0.42, oak(), { bevel: 0.055, under: true })
    // iron round the beam's ends, where it would split, and over the posts
    for (const a of SIDES) for (const x of [5.38, z === z0 ? 4.95 : back.half + 0.1]) {
      k.box('metal', a * x, BEAM - 0.235, z, 0.1, 0.47, 0.47, s.iron, { bevel: 0.012, under: true })
      bolt(k, a * x, BEAM, z + out * 0.235, out, 0.036, s.worn)
    }
  }
  // the drum across, in its bearings, with the ropes of the counterweights on it
  const zm = (z0 + z1) / 2
  const yd = BEAM + 0.46
  for (const a of SIDES) {
    k.box('wood', a * 3.5, BEAM + 0.2, zm, 0.24, 0.18, z1 - z0 + 0.3, oak(), FULL)
    k.box('metal', a * 3.5, BEAM + 0.36, zm, 0.16, 0.36, 0.62, s.iron, { bevel: 0.03, under: true })
    // the sheaves the chains run over: two rims and the groove between them
    for (const z of [z0, z1]) {
      for (const e of SIDES) disc(k, a * 2.6 + e * 0.07, BEAM + 0.34, z, round(0.3, level ? 8 : 16), 0.035, s.iron)
      disc(k, a * 2.6, BEAM + 0.34, z, round(0.24, level ? 8 : 12), 0.11, s.worn)
      for (const e of SIDES) k.box('metal', a * 2.6 + e * 0.13, BEAM + 0.14, z, 0.045, 0.3, 0.16, s.iron, { bevel: 0.01 })
    }
    k.bar('metal', [[a * 2.6, BEAM + 0.63, z0], [a * 2.6, BEAM + 0.63, z1]], 0.055, 0.055, s.iron)
    coil(k, a * 2.6, yd, zm, 0.27, 0.62, level ? 4 : 7, s)
  }
  log(k, 0, yd, zm, 7.4, 0.24, oak())
  stand(k, s, oak, zb)

  // the side's colours, hung from the beam
  k.shade = null
  const { main, accent } = FACTION_COLORS[faction]
  if (boards) for (const a of SIDES) {
    k.box('wood', a * 3.1, BEAM - 1.05 - 0.75, z0 - 0.3, 0.66, 1.5, 0.05, mix(main, 0, 0.05), { under: true })
    k.box('wood', a * 3.1, BEAM - 1.82 - 0.08, z0 - 0.3, 0.66, 0.16, 0.06, mix(accent, 0, 0.2), { under: true })
  }
  return done(k)
}

/** The winch's stand: two trestles on sleepers, bearings of iron over the axle, and the rope that goes up the guide. */
function stand(k: MeshKit, s: Stuff, oak: () => number, zb: number): void {
  const { x } = WINCH
  const z = FACE + WINCH.behind
  for (const a of SIDES) {
    const px = x + a * 0.42
    k.box('wood', px, -0.02, z, 0.2, 0.16, 1.24, oak(), FULL)
    for (const e of SIDES) {
      k.bar('wood', [[px, 0.1, z + e * 0.42], [px, AXLE + 0.02, z + e * 0.09]], 0.13, 0.15, oak(), { bevel: 0.025, ends: true })
      k.box('metal', px, 0.1, z + e * 0.42, 0.17, 0.12, 0.22, s.iron, { bevel: 0.015 })
    }
    k.bar('wood', [[px, 0.56, z - 0.34], [px, 0.56, z + 0.34]], 0.09, 0.12, oak(), { bevel: 0.02, ends: true })
    // the bearing: a block with an iron cap bent over it
    k.box('wood', px, AXLE - 0.17, z, 0.15, 0.24, 0.36, oak(), FULL)
    k.box('metal', px, AXLE + 0.05, z, 0.17, 0.07, 0.42, s.iron, { bevel: 0.02, under: true })
    k.at(px, 0, z, Math.PI / 2, () => {
      for (const out of SIDES) bolt(k, 0, AXLE - 0.07, out * 0.075, out, 0.055, s.worn)
    })
  }
  for (const e of SIDES) k.box('wood', x, 0.02, z + e * 0.5, 1, 0.13, 0.13, oak(), FULL)
  // the pawl that holds the wheel's teeth
  k.bar('metal', [[x + 0.27, AXLE - 0.42, z + 0.36], [x + 0.27, AXLE - 0.12, z + 0.27]], 0.05, 0.06, s.worn, { ends: true })
  k.bar('wood', [[x + 0.27, 0.56, z + 0.34], [x + 0.27, AXLE - 0.38, z + 0.36]], 0.08, 0.08, oak(), { ends: true })
  // up to a small block under the beam
  k.bar('wood', [[x, AXLE + 0.16, z - 0.14], [x, BEAM - 0.36, zb + 0.24]], 0.05, 0.05, s.hemp)
  disc(k, x, BEAM - 0.36, zb + 0.28, round(0.1, 10), 0.07, s.iron)
  k.box('metal', x, BEAM - 0.38, zb + 0.25, 0.12, 0.2, 0.08, s.iron, { bevel: 0.01, under: true })
}

/** What turns: the drum with its rope, a wheel of teeth, and four hand spikes a side, dark where hands have held them.
 *  Its axle is x, through the origin. */
export function winch(faction: FactionId, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  k.bar('metal', [[-0.72, 0, 0], [0.72, 0, 0]], 0.09, 0.09, s.iron, { bevel: 0.02, ends: true })
  log(k, 0, 0, 0, 0.66, 0.15, s.dark)
  coil(k, -0.05, 0, 0, 0.175, 0.46, level ? 4 : 8, s)
  for (const x of [-0.31, 0.21]) disc(k, x, 0, 0, round(0.26, level ? 8 : 16), 0.03, s.iron)
  const teeth = 12
  disc(k, 0.27, 0, 0, Array.from({ length: teeth * 2 }, (_, i): V2 => {
    const a = (Math.floor(i / 2) / teeth) * 2 * Math.PI + (i % 2 ? 0.06 : 0)
    return [Math.cos(a) * (i % 2 ? 0.29 : 0.22), Math.sin(a) * (i % 2 ? 0.29 : 0.22)]
  }), 0.05, s.worn)
  for (const a of SIDES) {
    disc(k, a * 0.6, 0, 0, round(0.13, 8), 0.12, s.iron)
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2
      const at = (r: number): V3 => [a * 0.6, Math.cos(t) * r, Math.sin(t) * r]
      k.bar('wood', [at(0.08), at(0.56)], 0.075, 0.075, s.oak, { bevel: 0.02 })
      k.bar('metal', [at(0.53), at(0.57)], 0.088, 0.088, s.iron, { ends: true })
      k.bar('wood', [at(0.56), at(0.78)], 0.062, 0.062, mix(s.dark, 0, 0.3), { bevel: 0.018 })
      k.bar('wood', [at(0.78), at(0.82)], 0.08, 0.08, s.dark, { bevel: 0.022, ends: true })
    }
  }
  return done(k)
}

/** The doors, as wide, high and deep as the block of planks they stand for (`was`: its box, bands included). */
export function doors(faction: FactionId, was: THREE.Box3, level = 0): Made {
  const k = new MeshKit(level)
  const s = STUFF[faction]
  const rng = makeRng(17)
  const wide = was.max.x - was.min.x
  const n = Math.max(6, Math.round(wide / DOORS.plank))
  const z = (was.min.z + was.max.z) / 2
  const plank = wide / n
  const { min: { y: low }, max: { y: high } } = was
  k.shade = (y) => 0.55 + 0.45 * Math.min(1, Math.max(0, (y - low) / 1.7))
  const back = z + DOORS.deep / 2
  for (let i = 0; i < n; i++) {
    const x = was.min.x + (i + 0.5) * plank
    const tint = mix(s.oak, s.dark, rng() * 0.8)
    // (some lie a finger's breadth back)
    const deep = DOORS.deep - 0.1 - (rng() < 0.4 ? 0.015 : 0)
    k.at(x, 0, back - 0.1 - deep / 2, Math.PI, () => k.box('wood', 0, low, 0, plank, high - low, deep, tint, { bevel: 0.03, flat: true }))
    // the yard's side is flat: edges that look sideways there caught the sun through the doors, a bright line at every plank
    const h = plank / 2 - 0.008
    k.grain = 1
    k.face('wood', [[x - h, low, back], [x + h, low, back], [x + h, high, back], [x - h, high, back]], [0, 0, 1], tint)
    k.grain = null
  }
  // the board they are nailed to: dark between the planks, and what casts the shadow
  k.box('wood', was.min.x + wide / 2, low + 0.02, back - 0.09, wide - 0.04, high - low - 0.04, 0.16, mix(s.dark, 0, 0.6), { under: true })
  for (const y of DOORS.bands) {
    const deep = DOORS.proud - 0.04
    k.box('metal', was.min.x + wide / 2, y - DOORS.half, z, wide, 2 * DOORS.half, deep, s.iron, { bevel: 0.03, under: true })
    // a bolt through every plank, by turns high and low
    for (const out of SIDES) for (let i = 0; i < n; i++) bolt(k, was.min.x + (i + 0.5) * plank, y + (i % 2 ? 0.065 : -0.065), z + (out * deep) / 2, out, 0.05, s.worn)
  }
  // iron down both edges and along the foot, where rams and rot get at it
  for (const a of SIDES) k.box('metal', was.min.x + wide / 2 + a * (wide / 2 - 0.13), low, z, 0.26, high - low, 0.57, s.iron)
  k.box('metal', was.min.x + wide / 2, low, z, wide, 0.42, 0.56, mix(s.iron, s.rust, 0.5), { bevel: 0.02 })
  return done(k)
}

/** One link of a chain, its middle at the origin, standing up. */
export function link(faction: FactionId): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(0.062, 0.021, 4, 8).scale(1, 1.62, 1)
  g.computeVertexNormals()
  return tinted(g, () => STUFF[faction].iron)
}

function tinted(g: THREE.BufferGeometry, at: (i: number) => number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count
  const rgba = new Float32Array(n * 4).fill(1)
  const c = new THREE.Color()
  for (let i = 0; i < n; i++) {
    c.set(at(i))
    rgba[i * 4] = c.r
    rgba[i * 4 + 1] = c.g
    rgba[i * 4 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4))
  return g
}

/** A leaf of the portcullis as it is, dents and gaps and all, given a surface: where the picture lies, and its colours in
 *  iron that rusts from below and shines where it was struck. Corners, facings and triangles stay. */
export function forge(leaf: THREE.BufferGeometry, faction: FactionId): THREE.BufferGeometry {
  const s = STUFF[faction]
  const g = leaf.clone()
  const p = g.getAttribute('position')
  const nor = g.getAttribute('normal')
  const old = g.getAttribute('color')
  const uv = new Float32Array(p.count * 2)
  const t = TILE.metal
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(nor.getX(i))
    const ny = Math.abs(nor.getY(i))
    const nz = Math.abs(nor.getZ(i))
    const level = ny >= nx && ny >= nz
    uv[i * 2] = (level || nz >= nx ? p.getX(i) : p.getZ(i)) / t
    uv[i * 2 + 1] = (level ? p.getZ(i) : p.getY(i)) / t
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return tinted(g, (i) => {
    // (how light the old paint was says what it stands for: bars, worn points and rivets, bared metal)
    const light = Math.min(1, Math.max(0, (old.getY(i) - 0.11) / 0.3))
    const y = p.getY(i)
    const spot = 0.5 + 0.5 * Math.sin(p.getX(i) * 3.1 + y * 2.3) * Math.sin(p.getX(i) * 1.3 - y * 4.1)
    const rusty = Math.min(1, 0.15 + 0.5 * spot + 0.35 * Math.max(0, 1 - y / 2.2))
    return mix(mix(s.iron, s.rust, rusty * (1 - light)), s.worn, light * 0.8)
  })
}
