// The barracks itself: paved courtyard, low wall and gate, the two-storey hall with its porch, the open armory, the rampart
// and its stair, lamps and the clutter of a place where people live. Built once into one mesh a surface.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { Kit, block, joined, lashing, placed, pole, rope, turned, type AddOptions, type SolidSurface } from './pieces.ts'
import { YARD, makePlan, postOf, type BarracksPlan, type ClutterId } from './plan.ts'
import { SQUAD_KINDS } from './rules.ts'

export interface BarracksSet {
  shapes: Map<SolidSurface, THREE.BufferGeometry>
  plan: BarracksPlan
  triangles: number
}

type Vary = (a: number, b: number) => number
type Tint = readonly [number, number, number]
const DARK: Tint = [0.62, 0.58, 0.55]
const DIM: Tint = [0.34, 0.33, 0.33]
const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)

export function buildBarracksSet(faction: FactionId, seed: number): BarracksSet {
  const kit = new Kit()
  const plan = makePlan(seed)
  const rng = makeRng(seed * 257 + 5)
  const vary: Vary = (a, b) => a + (b - a) * rng()
  ground(kit, rng)
  lowWall(kit, vary)
  gate(kit, faction, vary)
  hall(kit, faction, plan, vary)
  armory(kit, faction, vary)
  rampart(kit, faction, vary)
  for (const { x, z } of plan.lamps) kit.at(x, 0, z, 0, () => lamp(kit, faction))
  for (const c of plan.clutter) kit.at(c.x, 0, c.z, c.yaw, () => CLUTTER[c.id](kit, vary))
  const shapes = kit.build()
  let triangles = 0
  for (const g of shapes.values()) triangles += g.getAttribute('position').count / 3
  return { shapes, plan, triangles }
}

const shade = (vary: Vary, a = 0.86, b = 1.12): Tint => {
  const k = vary(a, b)
  return [k, k * vary(0.97, 1.02), k * vary(0.94, 1.02)]
}

/** Paving, trodden pale where people walk and dark along the walls; a line of cut stone round each squad's ground. */
function ground(kit: Kit, rng: () => number): void {
  const w = YARD.halfX * 2
  const d = YARD.halfZ * 2
  const g = new THREE.PlaneGeometry(w, d, 42, 36).rotateX(-Math.PI / 2)
  const pos = g.getAttribute('position')
  const color = new Float32Array(pos.count * 3)
  const { hall: h, rampart: r, armory: a } = YARD
  const wet = Array.from({ length: 7 }, () => [(rng() - 0.5) * 20, (rng() - 0.4) * 16, 0.8 + rng() * 1.8])
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const wall = Math.min(z - h.porch, r.x0 - x, x - a.x1, YARD.halfZ - z)
    const road = Math.max(0, 1 - Math.abs(x) / 1.7) * 0.14
    let k = 0.66 + 0.3 * Math.min(1, Math.max(0, wall / 1.5)) + road + (rng() - 0.5) * 0.08
    for (const [wx, wz, wr] of wet) k -= 0.16 * Math.max(0, 1 - Math.hypot(x - wx, z - wz) / wr)
    color.set([k, k * 0.99, k * 0.965], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  kit.add('floor', g, [0, 0.006, 0])
  for (const kind of SQUAD_KINDS) for (const post of ['reserve', 'attack'] as const) {
    const { x, z } = postOf(kind, post)
    const hx = 1.95
    const hz = 1.3
    for (const s of [-1, 1]) {
      kit.add('cut', block(hx * 2 + 0.16, 0.05, 0.16, 0.012), [x, 0.003, z - 0.35 + s * hz], { tint: [1.15, 1.12, 1.05] })
      kit.add('cut', block(0.16, 0.05, hz * 2 - 0.16, 0.012), [x + s * hx, 0.003, z - 0.35], { tint: [1.15, 1.12, 1.05] })
    }
  }
}

/** A run of masonry with a coping of cut blocks, along x. */
function wallRun(kit: Kit, x0: number, x1: number, tall: number, thick: number, vary: Vary): void {
  if (x1 - x0 < 0.2) return
  const mid = (x0 + x1) / 2
  kit.add('wall', block(x1 - x0, tall, thick, 0.03), [mid, tall / 2, 0], { foot: 1.1 })
  const n = Math.max(1, Math.round((x1 - x0) / 0.85))
  const w = (x1 - x0) / n
  for (let i = 0; i < n; i++) kit.add('cut', block(w - 0.015, 0.13, thick + 0.12, 0.03), placed(x0 + w * (i + 0.5), tall + 0.055 + vary(-0.008, 0.008), 0, 0, vary(-0.01, 0.01), vary(-0.006, 0.006)), { tint: shade(vary) })
}

function lowWall(kit: Kit, vary: Vary): void {
  const { halfX: X, halfZ: Z, gateHalf, hall: h, armory: a, rampart: r } = YARD
  const t = 0.42
  const tall = 1.25
  kit.at(0, 0, Z - t / 2, 0, () => {
    wallRun(kit, -X, -gateHalf - 0.3, tall, t, vary)
    wallRun(kit, gateHalf + 0.3, X, tall, t, vary)
  })
  kit.at(0, 0, -Z + t / 2, 0, () => {
    wallRun(kit, -X, h.x0, 2.2, t, vary)
    wallRun(kit, h.x1, X, 2.2, t, vary)
  })
  // the sides, seen along z
  kit.at(-X + t / 2, 0, 0, Math.PI / 2, () => {
    wallRun(kit, -Z + t, -a.z1, tall, t, vary)
    wallRun(kit, -a.z0, Z - t, 2.2, t, vary)
  })
  kit.at(X - t / 2, 0, 0, Math.PI / 2, () => {
    wallRun(kit, -Z + t, -r.z1, tall, t, vary)
    wallRun(kit, -r.z0, Z - t, 2.2, t, vary)
  })
  for (const x of [-8.7, 8.7]) kit.add('cut', block(0.6, 1.62, 0.6, 0.05), [x, 0.81, Z - t / 2], { foot: 0.9 }), kit.add('cut', new THREE.ConeGeometry(0.44, 0.24, 4).rotateY(Math.PI / 4), [x, 1.74, Z - t / 2], { tint: DARK })
}

function gate(kit: Kit, f: FactionId, vary: Vary): void {
  const x = YARD.gateHalf + 0.05
  const tall = 3.5
  kit.at(0, 0, YARD.halfZ - 0.25, 0, () => {
    for (const s of [-1, 1]) {
      kit.add('cut', block(0.98, 0.34, 0.98, 0.05), [s * x, 0.17, 0], { foot: 0.4 })
      kit.add('wall', block(0.74, tall - 0.5, 0.74, 0.04), [s * x, tall / 2 + 0.05, 0], { foot: 1 })
      kit.add('cut', block(0.94, 0.16, 0.94, 0.04), [s * x, tall - 0.14, 0])
      kit.add('cut', block(0.82, 0.12, 0.82, 0.04), [s * x, tall - 0.02, 0], { tint: DARK })
      for (const y of [0.75, 2.4]) kit.add('iron', block(0.79, 0.07, 0.79, 0.01), [s * x, y, 0])
      kit.add('timber', block(0.9, 0.12, 0.12, 0.02), placed(s * (x - 0.55), tall - 0.3, 0, 0, 0, s * -0.8))
      // a lamp on a bracket, looking into the street
      kit.add('iron', rope([v3(s * x, 2.62, 0.38), v3(s * x, 2.78, 0.62), v3(s * x, 2.7, 0.78)], 0.014, 8))
      kit.at(s * x, 2.32, 0.78, 0, () => lantern(kit))
    }
    // the beam and its little roof
    kit.add('timber', block(x * 2 + 1.5, 0.27, 0.24, 0.035), [0, tall + 0.17, 0])
    kit.add('timber', block(x * 2 + 0.2, 0.15, 0.16, 0.025), [0, tall - 0.28, 0], { tint: DARK })
    for (let i = -2; i <= 2; i++) kit.add('timber', block(0.12, 0.34, 0.12, 0.02), [i * 1.15, tall - 0.06, 0], { tint: DARK })
    roofSlope(kit, x * 2 + 2, 0.75, 3, 0.62, tall + 0.36, 0, vary, 1)
    roofSlope(kit, x * 2 + 2, 0.75, 3, 0.62, tall + 0.36, 0, vary, -1)
    kit.add('timber', block(x * 2 + 2.05, 0.1, 0.16, 0.03), [0, tall + 0.79, 0], { tint: DARK })
    sign(kit, f, tall - 0.62)
  })
}

/** A round board that hangs from the beam: a tower over crossed pole arms. */
function sign(kit: Kit, f: FactionId, y: number): void {
  for (const s of [-1, 1]) kit.add('iron', pole(0.008, 0.26, 5), [s * 0.22, y + 0.08, 0])
  kit.add('timber', new THREE.CylinderGeometry(0.42, 0.42, 0.06, 28).rotateX(Math.PI / 2), [0, y - 0.22, 0], { tint: f === 'gale' ? [0.8, 0.78, 0.74] : DARK })
  for (const s of [-1, 1]) {
    kit.add('iron', new THREE.TorusGeometry(0.4, 0.022, 6, 30), [0, y - 0.22, s * 0.03])
    for (const l of [-1, 1]) kit.add('iron', block(0.026, 0.68, 0.014, 0.005), placed(0, y - 0.22, s * (0.038 + (l > 0 ? 0.012 : 0)), 0, 0, l * 0.75))
    kit.add('iron', block(0.17, 0.24, 0.024, 0.008), [0, y - 0.25, s * 0.062], { tint: [1.5, 1.42, 1.25] })
    for (const l of [-1, 0, 1]) kit.add('iron', block(0.045, 0.06, 0.024, 0.006), [l * 0.062, y - 0.1, s * 0.062], { tint: [1.5, 1.42, 1.25] })
  }
}

function lantern(kit: Kit): void {
  kit.add('glow', turned([[0.001, 0], [0.05, 0.01], [0.062, 0.12], [0.045, 0.21], [0.001, 0.22]], 8))
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    kit.add('iron', block(0.012, 0.24, 0.012, 0.003), [Math.cos(a) * 0.075, 0.11, Math.sin(a) * 0.075])
  }
  kit.add('iron', turned([[0.001, 0.36], [0.02, 0.32], [0.1, 0.235], [0.095, 0.22], [0.001, 0.225]], 8))
  kit.add('iron', new THREE.CylinderGeometry(0.085, 0.07, 0.024, 8), [0, -0.012, 0])
}

/**
 * One side of a tiled roof along x: courses that lap, from the eave up. `out` is how far the eave stands from the ridge
 * line, `y` the eave's height at `z0` (the ridge's place); `side` +1 looks along +z.
 */
function roofSlope(kit: Kit, w: number, out: number, courses: number, pitch: number, y: number, z0: number, vary: Vary, side: 1 | -1): void {
  const slope = out / Math.cos(pitch)
  const deep = slope / courses
  for (let i = 0; i < courses; i++) {
    const at = deep * (i + 0.5)
    const z = z0 + side * (out - at * Math.cos(pitch))
    const h = y + at * Math.sin(pitch)
    kit.add('roof', block(w + vary(-0.03, 0.03), 0.045, deep + 0.09, 0.014), placed(vary(-0.012, 0.012), h + 0.02, z, side * (pitch - 0.075), 0, vary(-0.0016, 0.0016)), { tint: shade(vary, 0.82, 1.1) })
  }
}

function hall(kit: Kit, f: FactionId, plan: BarracksPlan, vary: Vary): void {
  const { x0, x1, z0, z1, porch } = YARD.hall
  const w = x1 - x0
  const d = z1 - z0
  const zm = (z0 + z1) / 2
  const low = 3.25
  const high = 5.95
  // ---- walls ----
  kit.add('cut', block(w + 0.3, 0.42, d + 0.3, 0.06), [0, 0.21, zm], { foot: 0.5 })
  kit.add('wall', block(w, low, d, 0.03), [0, low / 2, zm], { foot: 1.3 })
  kit.add('plaster', block(w - 0.1, high - low, d - 0.1, 0.02), [0, (low + high) / 2, zm])
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) for (const z of [z0, z1]) kit.add('cut', block(i % 2 ? 0.46 : 0.66, 0.4, i % 2 ? 0.6 : 0.42, 0.035), [s * (w / 2 - (i % 2 ? 0.17 : 0.27)), 0.6 + i * 0.41, z + (z > zm ? -1 : 1) * (i % 2 ? 0.24 : 0.15)], { tint: shade(vary) })

  // ---- the frame of the upper floor ----
  const beam = (l: number, at: readonly [number, number, number], turn = 0, o: AddOptions = {}): void => kit.add('timber', block(l, 0.22, 0.2, 0.025), placed(at[0], at[1], at[2], 0, 0, turn), o)
  for (const z of [z1, z0]) for (const y of [low + 0.05, high - 0.1]) beam(w + 0.16, [0, y, z])
  for (const z of [z1, z0]) for (let i = 0; i <= 7; i++) kit.add('timber', block(0.2, high - low, 0.18, 0.025), [x0 + 0.1 + ((w - 0.2) * i) / 7, (low + high) / 2, z])
  for (const s of [-1, 1]) {
    for (const y of [low + 0.05, high - 0.1]) kit.add('timber', block(0.2, 0.22, d + 0.1, 0.025), [s * (w / 2), y, zm])
    for (const z of [zm - d / 4, zm, zm + d / 4]) kit.add('timber', block(0.16, high - low, 0.18, 0.025), [s * (w / 2 - 0.02), (low + high) / 2, z])
    for (const l of [-1, 1]) kit.add('timber', block(0.12, 1.55, 0.14, 0.02), placed(s * (w / 2 - 0.01), low + 0.85, zm + l * d * 0.36, l * 0.75))
  }
  const bay = (w - 0.2) / 7
  for (let i = 0; i < 7; i++) {
    const x = x0 + 0.1 + bay * (i + 0.5)
    window(kit, x, 4.62, z1 - 0.02, 0.82, 1.15, plan.lit[i], plan.shutters[i], vary)
    for (const s of [-1, 1]) kit.add('timber', block(0.1, 0.92, 0.12, 0.018), placed(x + s * bay * 0.4, low + 0.5, z1, 0, 0, s * 0.62), { tint: DARK })
  }

  // ---- ground floor: the door, and windows with bars ----
  door(kit, z1, vary)
  for (const x of [-7.7, -5.4, -3.1, 3.1, 5.4, 7.7]) {
    kit.add('glow', block(0.62, 0.8, 0.03, 0.005), [x, 1.95, z1 + 0.005], { tint: [0.4, 0.4, 0.4] })
    kit.add('cut', block(1, 0.2, 0.2, 0.03), [x, 2.48, z1 + 0.05])
    kit.add('cut', block(1, 0.13, 0.28, 0.03), [x, 1.48, z1 + 0.08])
    for (const s of [-1, 1]) kit.add('cut', block(0.18, 0.86, 0.17, 0.025), [x + s * 0.4, 1.96, z1 + 0.04])
    for (let i = -1; i <= 1; i++) kit.add('iron', pole(0.013, 0.86, 6), [x + i * 0.16, 1.53, z1 + 0.06])
    kit.add('iron', block(0.64, 0.03, 0.02, 0.004), [x, 1.96, z1 + 0.062])
  }

  // ---- the great roof ----
  const pitch = 0.66
  const out = d / 2 + 0.62
  const eave = high - 0.36
  for (const s of [-1, 1] as const) roofSlope(kit, w + 1.3, out, 10, pitch, eave, zm, vary, s)
  const ridge = eave + out * Math.tan(pitch)
  for (let i = 0; i < 16; i++) kit.add('roof', new THREE.CylinderGeometry(0.15, 0.16, (w + 1.3) / 16 + 0.05, 9, 1, false, -Math.PI * 0.55, Math.PI * 1.1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), placed(-(w + 1.3) / 2 + ((i + 0.5) * (w + 1.3)) / 16, ridge - 0.03 + (i % 2) * 0.012, zm), { tint: shade(vary) })
  for (const s of [-1, 1]) {
    // gables: boards, and the barge boards that cover the tiles' ends
    const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, (d / 2) * Math.tan(pitch))])
    kit.add('plaster', new THREE.ExtrudeGeometry(tri, { depth: 0.14, bevelEnabled: false }).rotateY(Math.PI / 2), [s * (w / 2 - 0.05) - 0.07, high - 0.05, zm])
    for (const l of [-1, 1]) kit.add('timber', block(0.07, 0.25, out / Math.cos(pitch) + 0.16, 0.02), placed(s * (w / 2 + 0.66), eave + (out / 2) * Math.tan(pitch) - 0.06, zm + (l * out) / 2, l * pitch), { tint: DARK })
    kit.add('timber', block(0.14, 1.3, 0.16, 0.02), [s * (w / 2 + 0.02), high + 0.6, zm])
    if (f === 'gale') for (const l of [-1, 1]) kit.add('timber', block(0.06, 1.0, 0.14, 0.02), placed(s * (w / 2 + 0.68), ridge + 0.3, zm + l * 0.3, -l * 0.66), { tint: DARK })
    if (f === 'flame') kit.add('iron', new THREE.ConeGeometry(0.09, 0.85, 6), [s * (w / 2 + 0.5), ridge + 0.5, zm])
    if (f === 'stone') kit.add('cut', turned([[0.16, 0], [0.18, 0.12], [0.1, 0.2], [0.17, 0.34], [0.001, 0.62]], 8), [s * (w / 2 + 0.45), ridge + 0.05, zm])
    if (f === 'tide') kit.add('iron', rope([v3(s * (w / 2 + 0.2), ridge, zm), v3(s * (w / 2 + 0.8), ridge + 0.35, zm), v3(s * (w / 2 + 0.75), ridge + 0.85, zm), v3(s * (w / 2 + 0.45), ridge + 0.75, zm)], 0.045, 14))
  }
  // rafter ends under the eave
  for (let i = 0; i < 17; i++) kit.add('timber', block(0.09, 0.13, 0.75, 0.02), placed(-w / 2 + (w * i) / 16, eave + 0.08, zm + out - 0.36, pitch), { tint: DARK })
  // dormers that let light into the loft
  for (const x of [-4.6, 0, 4.6]) kit.at(x, eave + 0.62, zm + out - 1.15, 0, () => {
    kit.add('timber', block(0.95, 0.86, 1.1, 0.03), [0, 0.18, -0.45])
    kit.add('glow', block(0.5, 0.42, 0.03, 0.005), [0, 0.2, 0.105], { tint: [0.5, 0.5, 0.5] })
    for (const y of [0.45, -0.05]) kit.add('timber', block(0.7, 0.08, 0.07, 0.015), [0, y, 0.12], { tint: DARK })
    for (const s of [-1, 0, 1]) kit.add('timber', block(s ? 0.08 : 0.04, 0.5, 0.06, 0.012), [s * 0.29, 0.2, 0.12], { tint: DARK })
    for (const s of [-1, 1]) for (let r = 0; r < 3; r++) kit.add('roof', block(0.3, 0.04, 1.5, 0.012), placed(s * (0.52 - r * 0.2), 0.62 + r * 0.14, -0.5, 0, 0, -s * 0.55), { tint: shade(vary) })
  })
  const cx = plan.chimney * (w / 2 - 1.6)
  kit.add('wall', block(0.95, 2.6, 0.8, 0.04), [cx, ridge - 0.35, zm - 0.7])
  kit.add('cut', block(1.15, 0.16, 1, 0.04), [cx, ridge + 0.98, zm - 0.7])
  for (const s of [-1, 1]) kit.add('roof', turned([[0.13, 0], [0.15, 0.3], [0.12, 0.42], [0.09, 0.42], [0.09, 0.1]], 10), [cx + s * 0.24, ridge + 1.05, zm - 0.7])

  // ---- the porch ----
  const pz = porch
  kit.add('cut', block(w + 0.1, 0.16, pz - z1 + 0.2, 0.03), [0, 0.08, (pz + z1) / 2], { tint: [1.05, 1.03, 1] })
  roofSlope(kit, w + 0.5, pz - z1 + 0.35, 5, 0.3, 2.66, z1, vary, 1)
  kit.add('timber', block(w + 0.2, 0.2, 0.18, 0.025), [0, 2.62, pz - 0.12])
  const posts = [-9.1, -6.5, -4, -1.55, 1.55, 4, 6.5, 9.1]
  for (const x of posts) {
    kit.add('cut', block(0.34, 0.3, 0.34, 0.04), [x, 0.3, pz - 0.12])
    if (f === 'tide') kit.add('cut', turned([[0.13, 0.4], [0.1, 0.55], [0.1, 2.2], [0.15, 2.4], [0.15, 2.52]], 12), [x, 0, pz - 0.12])
    else kit.add('timber', f === 'gale' ? pole(0.09, 2.1, 10) : block(0.17, 2.1, 0.17, 0.03).translate(0, 1.05, 0), [x, 0.43, pz - 0.12])
    for (const s of [-1, 1]) if (Math.abs(x + s) < 9.4) kit.add('timber', block(0.62, 0.09, 0.09, 0.018), placed(x + s * 0.26, 2.33, pz - 0.12, 0, 0, -s * 0.8), { tint: DARK })
  }
  // under it: benches with kit on them, boots in a row, a lantern each side of the door
  for (const x of [-5.4, 5.4]) kit.at(x, 0.16, z1 + 0.5, 0, () => bench(kit, vary))
  for (const s of [-1, 1]) {
    kit.add('iron', rope([v3(s * 1.55, 2.3, z1 + 0.04), v3(s * 1.55, 2.4, z1 + 0.22), v3(s * 1.55, 2.32, z1 + 0.32)], 0.012, 6))
    kit.at(s * 1.55, 1.94, z1 + 0.32, 0, () => lantern(kit))
  }
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) boot(kit, -7.9 + i * 0.42 + s * 0.075, 0.16, z1 + 0.42, vary(-0.15, 0.15))
  kit.at(7.7, 0.16, z1 + 0.5, 0, () => bucket(kit))
}

function window(kit: Kit, x: number, y: number, z: number, w: number, h: number, lit: boolean, open: boolean, vary: Vary): void {
  kit.add(lit ? 'glow' : 'iron', block(w - 0.1, h - 0.1, 0.03, 0.005), [x, y, z], { tint: lit ? [0.62, 0.62, 0.62] : DIM })
  for (const s of [-1, 1]) {
    kit.add('timber', block(0.1, h + 0.1, 0.16, 0.02), [x + (s * w) / 2, y, z + 0.02])
    kit.add('timber', block(w + 0.26, 0.1, 0.18, 0.02), [x, y + (s * h) / 2, z + 0.03])
    // shutters: boards on two ledges, thrown back or half shut
    const swing = open ? 0.2 + vary(0, 0.25) : 1.0 + vary(0, 0.25)
    const at = new THREE.Matrix4().makeTranslation(x + s * (w / 2 + 0.05), y, z + 0.1).multiply(new THREE.Matrix4().makeRotationY(-s * swing))
    const leaf = (g: THREE.BufferGeometry, dx: number, dy: number, dz: number, tint: Tint): void => kit.add('timber', g, at.clone().multiply(placed(s * dx, dy, dz)), { tint })
    for (let i = 0; i < 3; i++) leaf(block(w / 6 - 0.006, h - 0.04, 0.03, 0.007), w * (0.09 + i / 6), 0, 0, shade(vary, 0.68, 0.86))
    for (const l of [-1, 1]) leaf(block(w / 2 - 0.02, 0.07, 0.025, 0.006), w * 0.26, l * h * 0.32, 0.026, DARK)
  }
  kit.add('timber', block(0.035, h - 0.06, 0.05, 0.008), [x, y, z + 0.03], { tint: DARK })
  kit.add('timber', block(w - 0.06, 0.035, 0.05, 0.008), [x, y + 0.12, z + 0.03], { tint: DARK })
}

function door(kit: Kit, z: number, vary: Vary): void {
  const w = 2.05
  const h = 2.0
  kit.add('iron', block(w, h + 0.9, 0.04, 0.005), [0, (h + 0.9) / 2, z - 0.005], { tint: DIM })
  // an arch of wedge stones
  const n = 11
  for (let i = 0; i < n; i++) {
    const a = Math.PI * ((i + 0.5) / n)
    kit.add('cut', block(0.36, 0.34, 0.3, 0.03), placed(Math.cos(a) * (w / 2 + 0.15), h + Math.sin(a) * 0.76, z + 0.06, 0, 0, a), { tint: i === 5 ? [1.2, 1.18, 1.12] : shade(vary) })
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) kit.add('cut', block(i % 2 ? 0.3 : 0.42, 0.4, 0.3, 0.03), [s * (w / 2 + (i % 2 ? 0.13 : 0.19)), 0.2 + i * 0.4, z + 0.06], { tint: shade(vary) })
    for (let i = 0; i < 5; i++) {
      const x = s * (0.1 + i * 0.2)
      const top = h + 0.66 * Math.sqrt(Math.max(0, 1 - (x / (w / 2)) ** 2))
      kit.add('timber', block(0.192, top, 0.07, 0.012), [x, top / 2, z + 0.05], { tint: shade(vary, 0.7, 0.92) })
    }
    for (const y of [0.42, 1.2, 1.95]) {
      kit.add('iron', block(0.84, 0.075, 0.02, 0.006), [s * 0.56, y, z + 0.096])
      for (let i = 0; i < 4; i++) kit.add('iron', new THREE.SphereGeometry(0.02, 6, 4), [s * (0.24 + i * 0.2), y, z + 0.108], { tint: [1.4, 1.4, 1.4] })
    }
    kit.add('iron', new THREE.TorusGeometry(0.085, 0.013, 6, 16), placed(s * 0.16, 1.12, z + 0.115, 0.12))
  }
}

function bench(kit: Kit, vary: Vary): void {
  kit.add('timber', block(1.7, 0.06, 0.36, 0.016), [0, 0.45, 0])
  for (const s of [-1, 1]) kit.add('timber', block(0.07, 0.44, 0.32, 0.015), placed(s * 0.65, 0.22, 0, 0, 0, s * 0.06), { foot: 0.3 })
  kit.add('timber', block(1.3, 0.07, 0.04, 0.012), [0, 0.2, 0], { tint: DARK })
  // a folded blanket and a rolled one
  for (let i = 0; i < 3; i++) kit.add('hide', block(0.42 - i * 0.015, 0.045, 0.3, 0.018), placed(-0.52, 0.505 + i * 0.044, 0, 0, vary(-0.05, 0.05)), { tint: i % 2 ? [1.3, 1.25, 1.15] : [1, 1, 1] })
  kit.add('hide', new THREE.CylinderGeometry(0.095, 0.095, 0.42, 12).rotateX(Math.PI / 2 - 0.2), [0.42, 0.575, 0], { tint: [1.2, 1.15, 1.05] })
}

function boot(kit: Kit, x: number, y: number, z: number, yaw: number): void {
  kit.at(x, y, z, yaw, () => {
    kit.add('hide', turned([[0.045, 0], [0.047, 0.08], [0.055, 0.24], [0.06, 0.3], [0.05, 0.3], [0.045, 0.2]], 9), [0, 0.02, -0.03], { tint: [0.55, 0.5, 0.46] })
    kit.add('hide', new THREE.SphereGeometry(0.05, 9, 6).scale(0.9, 0.75, 1.9), [0, 0.04, 0.045], { tint: [0.5, 0.46, 0.42] })
  })
}

function bucket(kit: Kit): void {
  kit.add('timber', turned([[0.13, 0], [0.17, 0.28], [0.15, 0.28], [0.12, 0.03], [0.001, 0.03]], 14), [0, 0, 0], { foot: 0.15 })
  for (const [y, r] of [[0.06, 0.142], [0.22, 0.165]]) kit.add('iron', new THREE.CylinderGeometry(r + 0.004, r, 0.025, 14, 1, true), [0, y, 0])
  kit.add('iron', new THREE.TorusGeometry(0.165, 0.007, 5, 14, Math.PI), placed(0, 0.27, 0, 0.9))
}

/** Pole arms lean in the bay's rail from here on; shields hang above it. Exported for whoever hangs them up. */
export const RACK = { x: -13.02, foot: 0.17, lean: 0.075, from: -1.42, step: 0.36, count: 6, stand: { x: -12.05, z: 1.12 }, plaque: { x: -13.32, y: 2.55, z: -0.5 } } as const

function armory(kit: Kit, f: FactionId, vary: Vary): void {
  const { x0, x1, z0, z1, bays } = YARD.armory
  const zm = (z0 + z1) / 2
  const long = z1 - z0
  const w = x1 - x0
  // a boarded floor a hand above the yard, on a kerb
  kit.add('cut', block(w + 0.3, 0.12, long + 0.3, 0.03), [(x0 + x1) / 2, 0.06, zm], { foot: 0.1 })
  const boards = 15
  for (let i = 0; i < boards; i++) kit.add('timber', block(w / boards - 0.008, 0.05, long - 0.05, 0.01), [x0 + (w * (i + 0.5)) / boards, 0.14, zm], { tint: shade(vary, 0.7, 0.95) })
  // walls: masonry below, boards above
  kit.add('wall', block(0.3, 1.0, long, 0.03), [x0 + 0.15, 0.5, zm], { foot: 0.6 })
  const planks = 42
  for (let i = 0; i < planks; i++) kit.add('timber', block(0.05, 2.45, long / planks - 0.01, 0.01), [x0 + 0.17, 2.2, z0 + (long * (i + 0.5)) / planks], { tint: shade(vary, 0.62, 0.9) })
  for (const z of [z0 + 0.12, z1 - 0.12]) {
    kit.add('wall', block(w, 1.0, 0.26, 0.03), [(x0 + x1) / 2, 0.5, z], { foot: 0.6 })
    for (let i = 0; i < 9; i++) kit.add('timber', block(w / 9 - 0.01, 2.0 - i * 0.055 + 0.15, 0.05, 0.01), [x0 + (w * (i + 0.5)) / 9, 1.05 + (2.0 - i * 0.055) / 2, z], { tint: shade(vary, 0.62, 0.9) })
  }
  // posts, beam and lean-to roof
  for (const z of [z0 + 0.12, -5.1, -1.6, 1.9, z1 - 0.12]) {
    kit.add('cut', block(0.36, 0.34, 0.36, 0.04), [x1 - 0.1, 0.2, z], { foot: 0.3 })
    kit.add('timber', f === 'gale' ? pole(0.095, 2.35, 10) : block(0.18, 2.35, 0.18, 0.03).translate(0, 1.17, 0), [x1 - 0.1, 0.35, z])
    for (const s of [-1, 1]) if (z + s > z0 && z + s < z1) kit.add('timber', block(0.09, 0.09, 0.66, 0.018), placed(x1 - 0.1, 2.4, z + s * 0.28, s * 0.8), { tint: DARK })
    kit.add('timber', block(w + 0.25, 0.14, 0.12, 0.02), placed((x0 + x1) / 2, 2.98, z, 0, 0, -0.2), { tint: DARK })
  }
  kit.add('timber', block(0.2, 0.22, long + 0.5, 0.025), [x1 - 0.1, 2.74, zm])
  kit.at(x0 + 0.02, 0, zm, Math.PI / 2, () => roofSlope(kit, long + 0.7, w + 0.5, 8, 0.2, 2.86, 0, vary, 1))
  // partitions between the bays, waist high
  for (const z of [-5.1, -1.6, 1.9]) {
    kit.add('timber', block(1.35, 0.07, 0.07, 0.015), [x0 + 0.95, 1.12, z])
    for (let i = 0; i < 6; i++) kit.add('timber', block(0.2, 0.9, 0.03, 0.008), [x0 + 0.42 + i * 0.212, 0.66, z], { tint: shade(vary, 0.7, 0.92) })
  }
  bays.forEach((z, b) => kit.at(0, 0, z, 0, () => bay(kit, b, vary)))
}

function bay(kit: Kit, b: number, vary: Vary): void {
  const shields = SQUAD_KINDS[b] === 'shield'
  const mid = -0.5
  const w = 2.3
  if (shields) {
    for (const y of [0.92, 1.9]) kit.add('timber', block(0.09, 0.09, w, 0.018), [RACK.x - 0.2, y, mid], { tint: DARK })
  } else {
    // a foot rail with sockets, and a notched one to lean on
    kit.add('timber', block(0.28, 0.09, w, 0.02), [RACK.x + 0.04, 0.21, mid], { tint: DARK })
    for (const [y, x] of [[1.18, -0.13], [0.62, -0.05]]) kit.add('timber', block(0.07, 0.08, w, 0.016), [RACK.x + x, y, mid])
    for (let i = 0; i <= RACK.count; i++) kit.add('timber', block(0.1, 0.055, 0.045, 0.01), [RACK.x - 0.06, 1.2, RACK.from + (i - 0.5) * RACK.step], { tint: DARK })
    for (const s of [-1, 1]) kit.add('timber', block(0.09, 1.2, 0.08, 0.018), [RACK.x - 0.12, 0.72, mid + (s * w) / 2], { foot: 0.4 })
  }
  // the board the squad's colours are nailed to, and a shelf of small things over the armour
  kit.add('timber', block(0.04, 0.72, 0.98, 0.012), [RACK.plaque.x - 0.03, RACK.plaque.y - 0.26, RACK.plaque.z], { tint: DARK })
  kit.add('timber', block(0.36, 0.045, 0.95, 0.012), [-13.2, 1.98, 1.12])
  for (const s of [-1, 1]) kit.add('timber', block(0.3, 0.05, 0.05, 0.01), placed(-13.24, 1.86, 1.12 + s * 0.36, 0, 0, 0.6), { tint: DARK })
  for (let i = 0; i < 3; i++) {
    const at = [-13.2 + vary(-0.04, 0.04), 2.0, 0.82 + i * 0.3] as const
    if ((i + b) % 3 === 0) kit.add('timber', block(0.24, 0.17, 0.2, 0.015), [at[0], at[1] + 0.09, at[2]], { tint: shade(vary) })
    else if ((i + b) % 3 === 1) kit.add('hide', new THREE.SphereGeometry(0.1, 10, 7).scale(1, 0.9, 1), [at[0], at[1] + 0.085, at[2]])
    else kit.add('iron', turned([[0.06, 0], [0.07, 0.1], [0.045, 0.16], [0.045, 0.2], [0.001, 0.2]], 10), at)
  }
  // a chest at the foot of the armour stand
  kit.at(-13.05, 0.16, 1.12, Math.PI / 2, () => {
    kit.add('timber', block(0.85, 0.32, 0.42, 0.02), [0, 0.17, 0], { tint: shade(vary) })
    kit.add('timber', new THREE.CylinderGeometry(0.215, 0.215, 0.85, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).scale(1, 0.55, 1), [0, 0.33, 0], { tint: DARK })
    for (const x of [-0.3, 0.3]) kit.add('iron', block(0.045, 0.35, 0.435, 0.008), [x, 0.18, 0])
    kit.add('iron', block(0.09, 0.11, 0.02, 0.005), [0, 0.31, 0.22])
  })
  // the lamp of the bay, from the beam
  kit.add('iron', pole(0.006, 0.36, 5), [-11.9, 2.42, -0.6])
  kit.at(-11.9, 2.06, -0.6, 0, () => lantern(kit))
}

function rampart(kit: Kit, f: FactionId, vary: Vary): void {
  const { x0, x1, z0, z1, height: H } = YARD.rampart
  const { x0: sx, x1: sx1, top, foot, landing } = YARD.stair
  const long = z1 - z0
  const zm = (z0 + z1) / 2
  const w = x1 - x0
  kit.add('cut', block(w + 0.24, 0.4, long + 0.24, 0.06), [(x0 + x1) / 2, 0.2, zm], { foot: 0.5 })
  kit.add('wall', block(w, H - 0.1, long, 0.03), [(x0 + x1) / 2, (H - 0.1) / 2, zm], { foot: 1.4 })
  // buttresses on the yard's side
  for (const z of [-7.4, -4.7, -2]) {
    kit.add('wall', block(0.4, 1.85, 0.62, 0.03), [x0 - 0.16, 0.92, z], { foot: 1.2 })
    kit.add('cut', block(0.6, 0.12, 0.74, 0.03), placed(x0 - 0.14, 1.92, z, 0, 0, 0.42))
  }
  // the walk: slabs on a string course that stands out all round
  const n = 14
  for (let i = 0; i < n; i++) for (const s of [0, 1]) kit.add('cut', block(w / 2 + 0.06, 0.12, long / n - 0.014, 0.02), [x0 + w * (0.25 + s * 0.5) + (s ? 0.06 : -0.06), H - 0.06, z0 + (long * (i + 0.5)) / n], { tint: shade(vary, 0.8, 1) })
  // parapet and merlons, a slit in every other one
  const px = x1 - 0.17
  kit.add('wall', block(0.34, 0.86, long, 0.03), [px, H + 0.43, zm])
  const teeth = 8
  for (let i = 0; i < teeth; i++) {
    const z = z0 + (long * (i + 0.5)) / teeth
    kit.add('wall', block(0.36, 0.78, 1.12, 0.035), [px, H + 1.24, z])
    kit.add('cut', block(0.5, 0.11, 1.24, 0.03), [px, H + 1.67, z], { tint: shade(vary) })
    if (f === 'flame') kit.add('cut', new THREE.ConeGeometry(0.2, 0.42, 4).rotateY(Math.PI / 4), [px, H + 1.92, z])
    if (f === 'gale') kit.add('cut', turned([[0.17, 0], [0.15, 0.09], [0.001, 0.15]], 12), [px, H + 1.72, z])
    if (i % 2) kit.add('iron', block(0.02, 0.5, 0.09, 0.004), [px - 0.18, H + 1.22, z], { tint: DIM })
    kit.add('cut', block(0.44, 0.08, long / teeth - 1.24, 0.02), [px, H + 0.88, z + long / teeth / 2 > z1 - 0.1 ? z1 - 0.4 : z + long / teeth / 2])
  }
  for (const z of [z0 + 0.17, z1 - 0.17]) {
    kit.add('wall', block(w - 0.34, 0.95, 0.34, 0.03), [(x0 + x1) / 2 - 0.17, H + 0.47, z])
    kit.add('cut', block(w - 0.3, 0.1, 0.46, 0.03), [(x0 + x1) / 2 - 0.17, H + 0.98, z])
  }
  // a rail on the yard's side, open at the stair's head
  const railRun = (a: number, b: number): void => {
    const c = Math.max(2, Math.round((b - a) / 1.5))
    for (let i = 0; i <= c; i++) {
      const z = a + ((b - a) * i) / c
      kit.add('timber', block(0.1, 1, 0.1, 0.02), [x0 + 0.08, H + 0.5, z])
    }
    for (const y of [0.5, 0.95]) kit.add('timber', block(0.065, 0.09, b - a, 0.018), [x0 + 0.08, H + y, (a + b) / 2])
  }
  railRun(z0 + 0.4, landing - 0.08)
  railRun(top + 0.12, z1 - 0.4)

  // ---- the stair ----
  const steps = 13
  const run = (foot - top) / steps
  const rise = H / steps
  const mid = (sx + sx1) / 2
  const wide = sx1 - sx
  for (let i = 0; i < steps; i++) {
    const h = rise * (i + 1)
    const z = foot - run * (i + 0.5)
    if (h > 0.25) kit.add('wall', block(wide - 0.06, h - 0.13, run + 0.004, 0.004), [mid + 0.03, (h - 0.13) / 2, z], { foot: 0.6 })
    kit.add('cut', block(wide, 0.15, run + 0.05, 0.022), [mid, h - 0.075, z + 0.02], { tint: shade(vary, 0.92, 1.12) })
  }
  kit.add('wall', block(wide - 0.06, H - 0.12, top - landing, 0.02), [mid + 0.03, (H - 0.12) / 2, (top + landing) / 2], { foot: 1 })
  kit.add('cut', block(wide + 0.06, 0.12, top - landing + 0.06, 0.02), [mid, H - 0.06, (top + landing) / 2])
  // its rail
  const slope = Math.atan2(H, foot - top)
  for (let i = 0; i <= 4; i++) {
    const u = i / 4
    kit.add('timber', block(0.08, 0.98, 0.08, 0.016), [sx + 0.07, H * u + 0.47, foot - 0.1 - (foot - top - 0.1) * u])
  }
  kit.add('timber', block(0.07, 0.085, Math.hypot(H, foot - top) + 0.12, 0.018), placed(sx + 0.07, H / 2 + 0.98, (foot + top) / 2, slope))
  for (const z of [landing + 0.06]) kit.add('timber', block(0.08, 1, 0.08, 0.016), [sx + 0.07, H + 0.5, z])
  kit.add('timber', block(0.06, 0.085, top - landing, 0.018), [sx + 0.07, H + 0.95, (top + landing) / 2])
  kit.add('timber', block(wide, 0.085, 0.06, 0.018), [mid, H + 0.95, landing + 0.06])

  // ---- what a watch needs: a rack of throwing stones, a water butt, a coil of rope ----
  kit.at(11.55, H, -8.15, 0.2, () => barrel(kit, 0.8))
  kit.at(11.55, H, 6.1, 0, () => {
    for (const [x, y, z] of [[0, 0.11, 0], [0.24, 0.1, 0.05], [0.1, 0.1, 0.24], [0.13, 0.28, 0.1]]) kit.add('cut', new THREE.IcosahedronGeometry(0.13, 1).scale(1, 0.86, 1.1), placed(x, y, z, vary(0, 3), vary(0, 3)), { tint: shade(vary, 0.75, 1) })
  })
  for (let i = 0; i < 4; i++) kit.add('straw', new THREE.TorusGeometry(0.2 - i * 0.008, 0.022, 5, 18).rotateX(Math.PI / 2), [x0 + 0.55, H + 0.022 + i * 0.038, 2.95])
}

function lamp(kit: Kit, f: FactionId): void {
  if (f === 'flame') {
    for (let i = 0; i < 3; i++) kit.add('iron', block(0.04, 1.12, 0.05, 0.01), placed(Math.sin(i * 2.094) * 0.2, 0.52, Math.cos(i * 2.094) * 0.2, 0.2, i * 2.094, 0))
    kit.add('iron', turned([[0.1, 0.92], [0.27, 1.0], [0.32, 1.2], [0.34, 1.21], [0.3, 1.18], [0.24, 1.06], [0.001, 1.04]], 16))
    // a heap of coals, most of them gone grey
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4
      const r = 0.06 * Math.sqrt(i)
      kit.add(i % 3 ? 'glow' : 'iron', new THREE.IcosahedronGeometry(0.062, 0), placed(Math.cos(a) * r, 1.15 - r * 0.25, Math.sin(a) * r, i, i * 2), { tint: i % 3 === 1 ? [0.9, 0.62, 0.5] : [0.45, 0.3, 0.3] })
    }
    return
  }
  const wooden = f === 'gale'
  kit.add('cut', block(0.46, 0.18, 0.46, 0.03), [0, 0.09, 0], { foot: 0.2 })
  if (wooden) kit.add('timber', pole(0.055, 1.3, 9), [0, 0.16, 0])
  else kit.add('cut', turned([[0.13, 0.16], [0.1, 0.3], [0.095, 1.15], [0.15, 1.3], [0.24, 1.36], [0.24, 1.42]], 12))
  if (wooden) kit.add('timber', block(0.38, 0.05, 0.38, 0.012), [0, 1.43, 0])
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    kit.add(wooden ? 'timber' : 'cut', block(0.045, 0.32, 0.045, 0.01), [Math.cos(a) * 0.17, 1.58, Math.sin(a) * 0.17])
  }
  kit.add('glow', block(0.17, 0.24, 0.17, 0.03), [0, 1.57, 0])
  kit.add(wooden ? 'timber' : 'cut', turned([[0.001, 0.2], [0.06, 0.14], [0.1, 0.09], [0.32, 0], [0.3, -0.03], [0.001, -0.02]], wooden ? 4 : 8).rotateY(Math.PI / 4), [0, 1.76, 0], { tint: DARK })
}

function barrel(kit: Kit, k = 1): void {
  kit.add('timber', turned([[0.24, 0], [0.29, 0.2], [0.305, 0.4], [0.29, 0.6], [0.245, 0.8], [0.215, 0.8], [0.215, 0.72], [0.001, 0.72]], 18).scale(k, k, k), [0, 0, 0], { foot: 0.35 })
  for (const [y, r] of [[0.12, 0.279], [0.28, 0.304], [0.52, 0.304], [0.69, 0.277]]) kit.add('iron', new THREE.CylinderGeometry(r * k, r * k, 0.035, 18, 1, true), [0, y * k, 0])
}

const CLUTTER: Readonly<Record<ClutterId, (kit: Kit, vary: Vary) => void>> = {
  barrels(kit, vary) {
    kit.at(-0.33, 0, 0.05, vary(0, 6), () => barrel(kit))
    kit.at(0.33, 0, -0.1, vary(0, 6), () => barrel(kit, 0.92))
    kit.at(0.1, 0, 0.5, 0, () => bucket(kit))
  },
  crates(kit, vary) {
    for (const [x, y, z, k] of [[-0.32, 0, 0, 0.62], [0.36, 0, 0.08, 0.54], [-0.12, 0.62, 0, 0.46]]) kit.at(x, y, z, vary(-0.2, 0.2), () => {
      const n = 4
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        kit.add('timber', block(k - 0.02, k / n - 0.01, 0.024, 0.007), [0, (k * (i + 0.5)) / n, s * (k / 2 - 0.012)], { tint: shade(vary) })
        kit.add('timber', block(0.024, k / n - 0.01, k - 0.05, 0.007), [s * (k / 2 - 0.012), (k * (i + 0.5)) / n, 0], { tint: shade(vary) })
      }
      for (let i = 0; i < n; i++) kit.add('timber', block(k, 0.024, k / n - 0.01, 0.007), [0, k, (k * (i + 0.5)) / n - k / 2], { tint: shade(vary) })
      for (const s of [-1, 1]) for (const l of [-1, 1]) kit.add('timber', block(0.06, k, 0.02, 0.006), [s * (k / 2 - 0.035), k / 2, l * (k / 2 + 0.008)], { tint: DARK })
    })
  },
  sandbags(kit, vary) {
    const bag = (x: number, y: number, z: number): void => {
      const g = new THREE.SphereGeometry(1, 10, 7)
      const pos = g.getAttribute('position')
      const p = (v: number, k: number): number => Math.sign(v) * Math.abs(v) ** k
      // a full sack: flat where it lies, fat at the corners
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, p(pos.getX(i), 0.7) * 0.3, p(pos.getY(i), 0.8) * 0.115, p(pos.getZ(i), 0.75) * 0.19)
      g.computeVertexNormals()
      kit.add('hide', g, placed(x, y, z, vary(-0.06, 0.06), vary(-0.25, 0.25), vary(-0.06, 0.06)), { tint: [1.35 * vary(0.9, 1.08), 1.3, 1.15], foot: 0.25 })
    }
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - r; i++) for (const z of r === 0 ? [-0.18, 0.2] : [0]) bag((i - (2 - r) / 2) * 0.52, 0.11 + r * 0.2, z)
  },
  trough(kit) {
    kit.add('cut', block(1.5, 0.5, 0.62, 0.05), [0, 0.25, 0], { foot: 0.4 })
    for (const s of [-1, 1]) {
      kit.add('cut', block(1.5, 0.12, 0.1, 0.025), [0, 0.55, s * 0.26])
      kit.add('cut', block(0.1, 0.12, 0.44, 0.025), [s * 0.7, 0.55, 0])
    }
    kit.add('iron', block(1.32, 0.01, 0.44, 0.002), [0, 0.555, 0], { tint: [0.35, 0.45, 0.5] })
    kit.at(0.95, 0, 0.35, 0, () => bucket(kit))
  },
  grindstone(kit) {
    for (const s of [-1, 1]) for (const l of [-1, 1]) kit.add('timber', block(0.07, 0.82, 0.07, 0.015), placed(s * 0.34, 0.39, l * 0.13, l * 0.13, 0, s * 0.05), { foot: 0.3 })
    for (const l of [-1, 1]) kit.add('timber', block(0.95, 0.08, 0.06, 0.015), [0, 0.74, l * 0.11])
    kit.add('cut', new THREE.CylinderGeometry(0.33, 0.33, 0.1, 26).rotateX(Math.PI / 2), [0, 0.8, 0], { tint: [1.1, 1.05, 0.98] })
    kit.add('iron', pole(0.016, 0.42, 7).rotateX(Math.PI / 2), [0, 0.8, -0.2])
    kit.add('iron', rope([v3(0, 0.8, 0.22), v3(0.02, 0.8, 0.27), v3(0.16, 0.7, 0.28), v3(0.18, 0.69, 0.42)], 0.012, 9))
    kit.at(-0.85, 0, 0.1, 0, () => bucket(kit))
  },
  bales(kit, vary) {
    for (const [x, y, z, yaw] of [[-0.25, 0.2, 0, 0.1], [0.45, 0.2, 0.08, 1.4], [0.05, 0.59, 0.03, 0.35]]) kit.at(x, y, z, yaw + vary(-0.1, 0.1), () => {
      kit.add('straw', block(0.82, 0.38, 0.42, 0.06), [0, 0, 0], { foot: 0.4 })
      for (const s of [-1, 1]) kit.add('timber', block(0.014, 0.4, 0.44, 0.006), [s * 0.22, 0, 0], { tint: DARK })
    })
  },
  cart(kit, vary) {
    for (let i = 0; i < 5; i++) kit.add('timber', block(1.35, 0.04, 0.142, 0.01), [0, 0.52, -0.3 + i * 0.15], { tint: shade(vary) })
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) kit.add('timber', block(1.35, 0.13, 0.035, 0.01), [0, 0.61 + i * 0.145, s * 0.37], { tint: shade(vary) })
      kit.add('timber', block(2.1, 0.065, 0.06, 0.016), placed(0.45, 0.47, s * 0.3, 0, 0, 0.06), { tint: DARK })
      kit.at(-0.12, 0.42, s * 0.47, 0, () => {
        kit.add('timber', new THREE.TorusGeometry(0.38, 0.032, 6, 26))
        kit.add('iron', new THREE.TorusGeometry(0.412, 0.012, 5, 26))
        for (let i = 0; i < 4; i++) kit.add('timber', block(0.74, 0.035, 0.03, 0.008), placed(0, 0, 0, 0, 0, (i * Math.PI) / 4))
        kit.add('timber', new THREE.CylinderGeometry(0.075, 0.075, 0.14, 12).rotateX(Math.PI / 2), [0, 0, 0], { tint: DARK })
      })
      kit.add('timber', block(0.055, 0.5, 0.055, 0.012), [0.62, 0.25, s * 0.28], { foot: 0.3 })
    }
    const sacks = joined([[-0.35, 0], [0.1, 0.05], [-0.12, 0.17]].map(([x, y]) => new THREE.SphereGeometry(0.21, 10, 8).scale(1.15, 0.85, 1.1).translate(x, 0.7 + y, 0)))
    kit.add('hide', sacks, [0, 0, 0], { tint: [1.35, 1.28, 1.1] })
    kit.add('straw', lashing(0.07, 0, 2, 7), [0.12, 0.95, 0])
  },
}
