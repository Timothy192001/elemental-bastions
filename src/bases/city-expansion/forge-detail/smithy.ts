// The forge's scenery: the open smithy with its hearth and chimney, the anvil and its trough, the racks and stands, and
// the forecourt. Everything that never moves becomes one mesh a surface; the player's gear is a set of its own, so that
// a new piece builds only that again.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { SLOT_IDS, type SlotId, type SlotTiers } from './bench.ts'
import { addGear } from './gear.ts'
import { GROUND, SPOTS, type ClutterKind, type ForgePlan } from './plan.ts'
import { Kit, bar, block, joined, lump, placed, pole, ring, straightBlade, turned, type KitSurface, type Tint } from './shapes.ts'

export type Shapes = Map<KitSurface, THREE.BufferGeometry>

/** Eaves and ridge of the roof (m). */
const ROOF = { frontZ: 0.95, backZ: -7.95, ridgeZ: -3.7, eave: 3.62, ridge: 5.35, halfX: 7.55 } as const
const IRON: Tint = [0.92, 0.9, 0.9]
const BRASS: Tint = [0.86, 0.64, 0.33]
const SOOT: Tint = [0.42, 0.4, 0.4]
const FIREBRICK: Tint = [1.0, 0.62, 0.48]

/** One row of slates across the roof, mapped so that its own row of the picture lies on it. */
function course(width: number, depth: number, row: number, shift: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, 0.045, depth, 1, 1, 1)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 2.4 + shift, (row + 0.03 + (0.5 - pos.getZ(i) / depth) * 0.94) / 5)
  return g
}

/** A wall's triangle under the roof, facing along x. */
function gable(x: number, ridge: number): THREE.BufferGeometry {
  const t = 0.09
  const pts: [number, number][] = [[ROOF.backZ + 0.6, ROOF.eave + 0.05], [0.35, ROOF.eave + 0.05], [ROOF.ridgeZ, ridge - 0.12]]
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)))
  return new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - t / 2, 0, 0)
}

function roof(k: Kit, plan: ForgePlan): void {
  const ridge = ROOF.ridge + plan.ridge
  for (const [edge, side] of [[ROOF.frontZ, 1], [ROOF.backZ, -1]] as const) {
    const run = Math.abs(edge - ROOF.ridgeZ)
    const rise = ridge - ROOF.eave
    const length = Math.hypot(run, rise)
    const n = Math.round(length / 0.44)
    const grade = Math.atan2(rise, run)
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n
      // each lies on the one below: tilted a little less than the roof
      k.add('shingle', course(ROOF.halfX * 2, length / n + 0.09, i % 5, i * 0.37), placed(0, ROOF.eave + rise * u + 0.05, edge - side * run * u, side * (grade - 0.07), side > 0 ? 0 : 0, 0), { uv: 'own', tint: [plan.shade, plan.shade, plan.shade] })
    }
    // boards below, and the edge the rain runs off
    k.add('timber', block(ROOF.halfX * 2 - 0.1, 0.04, length, 0.01), placed(0, ROOF.eave + rise / 2 - 0.035, (edge + ROOF.ridgeZ) / 2, side * grade), { tint: [0.72, 0.7, 0.68] })
    k.add('timber', block(ROOF.halfX * 2, 0.17, 0.07, 0.015), [0, ROOF.eave - 0.02, edge - side * 0.05])
  }
  for (let i = 0; i < 26; i++) k.add('shingle', new THREE.CylinderGeometry(0.13, 0.145, 0.62, 8, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2 * 0), placed(-ROOF.halfX + 0.3 + i * 0.58, ridge + 0.02, ROOF.ridgeZ, -Math.PI / 2), { tint: [0.85, 0.85, 0.85] })
  for (const s of [-1, 1]) {
    k.add('timber', gable(s * 6.92, ridge))
    for (const [edge, side] of [[ROOF.frontZ, 1], [ROOF.backZ, -1]] as const) {
      const run = Math.abs(edge - ROOF.ridgeZ)
      const grade = Math.atan2(ridge - ROOF.eave, run)
      k.add('timber', block(0.07, 0.22, Math.hypot(run, ridge - ROOF.eave) + 0.1, 0.015), placed(s * (ROOF.halfX - 0.02), (ridge + ROOF.eave) / 2 - 0.03, (edge + ROOF.ridgeZ) / 2, side * grade))
    }
  }
  // trusses on the posts: tie, king post, rafters, braces
  for (const x of [-6.9, -3.2, 2.4, 6.9]) {
    k.add('timber', block(0.2, 0.24, 7.7, 0.025), [x, ROOF.eave - 0.12, -3.45])
    k.add('timber', block(0.16, ridge - ROOF.eave - 0.2, 0.18, 0.02), [x, (ridge + ROOF.eave) / 2 - 0.12, ROOF.ridgeZ])
    for (const s of [-1, 1]) k.add('timber', block(0.11, 0.13, 1.75, 0.015), placed(x, ROOF.eave + 0.55, ROOF.ridgeZ + s * 0.85, s * 0.52))
    k.add('timber', block(0.13, 0.13, 1.25, 0.02), placed(x, 3.1, -0.1, 0.85))
    for (const s of [-1, 1]) if (Math.abs(x + s) < 7.2) k.add('timber', block(1.2, 0.12, 0.12, 0.02), placed(x + s * 0.45, 3.12, 0.35, 0, 0, s * 0.85))
  }
  k.add('timber', block(14.3, 0.26, 0.22, 0.025), [0, ROOF.eave - 0.12, 0.35])
}

function walls(k: Kit, plan: ForgePlan): void {
  const t: Tint = [plan.shade, plan.shade, plan.shade]
  const sooty = (x: number, y: number, z: number): number => 1 - 0.55 * Math.max(0, 1 - Math.hypot(x - 1.1, (y - 3) * 0.7, z + 7) / 3.4)
  k.add('masonry', new THREE.BoxGeometry(14.4, 3.7, 0.55, 24, 8, 1), [0, 1.85, -7.35], { uv: 'world', tint: t, paint: (x, y, z) => sooty(x, y, z) * (0.6 + 0.4 * Math.min(1, y / 0.7)) })
  for (const s of [-1, 1]) {
    k.add('masonry', new THREE.BoxGeometry(0.55, 3.7, 3.4, 1, 6, 6), [s * 6.95, 1.85, -5.45], { uv: 'world', tint: t, foot: 0.8 })
    k.add('masonry', new THREE.BoxGeometry(0.46, 0.98, 3.75, 1, 3, 6), [s * 6.95, 0.49, -1.85], { uv: 'world', tint: t, foot: 0.7 })
    k.add('masonry', block(0.58, 0.1, 3.85, 0.03), [s * 6.95, 1.02, -1.85], { uv: 'world', tint: [t[0] * 1.12, t[1] * 1.12, t[2] * 1.12] })
    // quoins at the wall's end
    for (let i = 0; i < 8; i++) k.add('masonry', block(0.62, 0.42, i % 2 ? 0.34 : 0.52, 0.035), [s * 6.95, 0.23 + i * 0.455, -3.82 - (i % 2 ? 0 : 0.09)], { tint: [t[0] * 1.1, t[1] * 1.1, t[2] * 1.1] })
  }
  for (const x of [-6.9, -3.2, 2.4, 6.9]) {
    k.add('timber', block(0.27, 3.3, 0.27, 0.035), [x, 1.85, 0.35], { foot: 0.6 })
    k.add('masonry', block(0.46, 0.28, 0.46, 0.05), [x, 0.14, 0.35], { tint: t })
    for (const y of [0.42, 3.2]) k.add('iron', block(0.3, 0.055, 0.3, 0.012), [x, y, 0.35], { tint: IRON })
    for (const y of [0.42, 3.2]) for (const s of [-1, 1]) k.add('iron', lump(2, 0.019, 0), [x + s * 0.07, y, 0.505])
  }
}

function hearth(k: Kit, plan: ForgePlan): void {
  const t: Tint = [plan.shade * 0.95, plan.shade * 0.92, plan.shade * 0.9]
  const near = (x: number, y: number, z: number): number => 1 - 0.5 * Math.max(0, 1 - Math.hypot(x - SPOTS.coals.x, (y - 1.1) * 1.3, z - SPOTS.coals.z) / 1.5)
  const m = (w: number, h: number, d: number, x: number, y: number, z: number, tint: Tint = t): void =>
    k.add('masonry', block(w, h, d, 0.03), [x, y, z], { uv: 'world', tint, paint: near })
  // the body, an ash door in it, and a rim of firebrick round the coals: open towards the smith
  m(2.6, 0.74, 3.1, 1.25, 0.37, -5.1)
  m(2.7, 0.12, 0.34, 1.25, 0.8, -3.72, [t[0] * 1.12, t[1] * 1.1, t[2] * 1.05])
  m(0.36, 0.42, 2.7, 2.38, 0.95, -5.1)
  m(0.26, 0.24, 1.55, 0.05, 0.85, -5.6)
  m(2.6, 1.45, 0.75, 1.25, 1.45, -6.75, FIREBRICK)
  for (let i = 0; i < 6; i++) k.add('masonry', block(0.3, 0.13, 0.16, 0.02), [0.35 + i * 0.32, 0.9, -5.98], { tint: FIREBRICK })
  k.add('iron', block(0.62, 0.42, 0.05, 0.012), [1.6, 0.36, -3.54], { tint: IRON })
  k.add('iron', bar([[1.45, 0.38, -3.5], [1.47, 0.4, -3.45], [1.73, 0.4, -3.45], [1.75, 0.38, -3.5]], 0.014, 10))
  for (const y of [0.24, 0.48]) k.add('iron', block(0.1, 0.05, 0.03, 0.008), [1.27, y, -3.52])
  // the hood: iron-bound, drawing into the chimney
  const hood = new THREE.CylinderGeometry(0.72, 1.92, 1.5, 4, 5, true, Math.PI / 4).toNonIndexed()
  hood.computeVertexNormals()
  k.add('masonry', hood, placed(1.25, 2.95, -5.35), { uv: 'world', tint: [t[0] * 0.78, t[1] * 0.74, t[2] * 0.72], paint: (_x, y) => 0.55 + 0.45 * Math.min(1, Math.max(0, (y - 2.2) / 0.9)) })
  const inside = new THREE.CylinderGeometry(0.68, 1.86, 1.5, 4, 1, true, Math.PI / 4).toNonIndexed()
  const p = inside.getAttribute('position')
  for (let i = 0; i < p.count; i += 3) for (let c = 0; c < 3; c++) { const a = p.getComponent(i, c); p.setComponent(i, c, p.getComponent(i + 1, c)); p.setComponent(i + 1, c, a) }
  inside.computeVertexNormals()
  k.add('masonry', inside, placed(1.25, 2.95, -5.35), { uv: 'world', tint: SOOT })
  for (const [x, z, w, d] of [[1.25, -3.98, 2.78, 0.09], [-0.09, -5.35, 0.09, 2.78], [2.59, -5.35, 0.09, 2.78]] as const) k.add('iron', block(w, 0.13, d, 0.015), [x, 2.2, z], { tint: IRON })
  // two iron stays carry its front corners
  for (const x of [-0.05, 2.55]) k.add('iron', bar([[x, 0.86, x < 0 ? -4.85 : -3.72], [x, 1.5, x < 0 ? -4.6 : -3.78], [x, 2.15, -4.02]], 0.028, 10, 7), [0, 0, 0], { tint: IRON })
  const { x, z, y } = SPOTS.chimney
  k.add('masonry', block(1.08, y - 3.5, 1.02, 0.04), [x + 0.25, (y + 3.5) / 2, z - 0.4], { uv: 'world', tint: t, paint: (_x, h) => 1 - 0.5 * Math.max(0, (h - 6) / 1) })
  k.add('masonry', block(1.3, 0.16, 1.24, 0.04), [x + 0.25, y - 0.32, z - 0.4], { tint: t })
  if (plan.faction === 'stone' || plan.faction === 'tide') for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add('masonry', block(0.2, 0.34, 0.2, 0.03), [x + 0.25 + sx * 0.42, y + 0.1, z - 0.4 + sz * 0.4], { tint: SOOT })
  else k.add('masonry', turned([[0.42, 0], [0.4, 0.3], [0.46, 0.36], [0.46, 0.44], [0.32, 0.44], [0.3, 0]], 14), [x + 0.25, y - 0.24, z - 0.4], { tint: SOOT })
  if (plan.faction === 'stone' || plan.faction === 'tide') k.add('masonry', block(1.12, 0.09, 1.06, 0.03), [x + 0.25, y + 0.3, z - 0.4], { tint: SOOT })
  // the bellows' pipe
  k.add('iron', pole(0.07, 0.62, 10, 0.05), placed(2.62, 0.82, -5.0, 0, 0, Math.PI / 2), { tint: IRON })
}

function anvil(k: Kit): void {
  const { x, z } = SPOTS.anvil
  // (the stump stands on the ground, the anvil on the stump)
  k.at(placed(x, 0, z), () => {
    k.add('timber', turned([[0.3, 0], [0.275, 0.05], [0.262, 0.47], [0.25, 0.515], [0.001, 0.52]], 16), [0, 0, 0], { foot: 0.35 })
    for (const y of [0.1, 0.36]) k.add('iron', turned([[0.262, 0], [0.281, 0.004], [0.279, 0.04], [0.26, 0.044]], 18), [0, y, 0], { tint: IRON })
  })
  k.at(placed(x, SPOTS.anvil.y - 0.835, z), () => {
    for (const s of [-1, 1]) k.add('iron', bar([[s * 0.2, 0.44, 0.1], [s * 0.2, 0.5, 0.05], [s * 0.17, 0.51, 0]], 0.012, 6, 5))
    k.add('iron', block(0.35, 0.07, 0.25, 0.022), [0, 0.485, 0], { tint: IRON })
    k.add('iron', turned([[0.165, 0], [0.105, 0.05], [0.092, 0.09], [0.13, 0.16]], 4).rotateY(Math.PI / 4), [0, 0.51, 0], { tint: IRON })
    k.add('iron', block(0.44, 0.13, 0.135, 0.014), [0.03, 0.735, 0], { tint: IRON })
    // the face is steel, bright from use; the horn runs out to one side, the heel to the other
    k.add('steel', block(0.45, 0.024, 0.138, 0.006), [0.03, 0.81, 0], { tint: [0.72, 0.7, 0.7] })
    k.add('steel', turned([[0.001, 0.27], [0.012, 0.262], [0.036, 0.18], [0.056, 0.08], [0.064, 0]], 14), placed(-0.185, 0.752, 0, 0, 0, Math.PI / 2 - 0.05), { tint: [0.62, 0.6, 0.6] })
    k.add('iron', block(0.024, 0.02, 0.024, 0.002), [0.2, 0.815, 0.02], { tint: [0.2, 0.2, 0.2] })
  })
}

function trough(k: Kit): void {
  const { x, z } = SPOTS.trough
  k.at(placed(x + 0.08, 0, z + 0.1), () => {
    for (const s of [-1, 1]) {
      k.add('timber', block(0.07, 0.62, 1.1, 0.015), placed(s * 0.25, 0.4, 0, 0, 0, -s * 0.06), { foot: 0.3 })
      k.add('timber', block(0.5, 0.62, 0.07, 0.015), [0, 0.4, s * 0.5], { foot: 0.3 })
      k.add('timber', block(0.6, 0.12, 0.14, 0.02), [0, 0.06, s * 0.36], { tint: [0.6, 0.58, 0.55] })
      for (const y of [0.22, 0.58]) {
        k.add('iron', block(0.018, 0.05, 1.14, 0.006), placed(s * (0.292 + (y - 0.4) * 0.06), y, 0, 0, 0, -s * 0.06), { tint: IRON })
        k.add('iron', block(0.6, 0.05, 0.018, 0.006), [0, y, s * 0.543], { tint: IRON })
      }
    }
    k.add('timber', block(0.5, 0.06, 1.0, 0.01), [0, 0.12, 0])
    k.add('water', new THREE.PlaneGeometry(0.48, 0.98, 1, 1).rotateX(-Math.PI / 2), [0, 0.66, 0])
  })
}

/** Tongs along -z from their rivet, the jaws along +z: open handles that meet nearer the hand. */
export function tongs(): THREE.BufferGeometry {
  return joined([-1, 1].map((s) => bar([[-s * 0.012, s * 0.012, 0.13], [-s * 0.016, s * 0.004, 0.07], [0, 0, 0], [s * 0.012, 0, -0.1], [s * 0.022, 0, -0.3], [s * 0.017, 0, -0.5]], 0.0082, 16, 6)))
}

function wallTools(k: Kit): void {
  // a rail on the back wall right of the hearth: tongs, hammers, a rasp
  k.add('timber', block(2.7, 0.16, 0.07, 0.015), [4.85, 2.15, -7.02])
  k.add('timber', block(2.7, 0.16, 0.07, 0.015), [4.85, 1.2, -7.02])
  for (let i = 0; i < 9; i++) k.add('iron', bar([[0, 0, 0], [0, 0, 0.1], [0, 0.035, 0.115]], 0.009, 5, 5), [3.68 + i * 0.29, 2.16, -6.99])
  for (let i = 0; i < 4; i++) k.add('iron', tongs(), placed(3.68 + i * 0.29, 2.05 - (i % 2) * 0.05, -6.92, Math.PI / 2, 0, 0, 1.12), { tint: IRON })
  for (let i = 0; i < 3; i++) k.at(placed(4.84 + i * 0.29, 1.86, -6.91, 0, 0.1 * i, 0), () => hammer(k, 0.8 + i * 0.16))
  k.add('steel', straightBlade(-0.3, 0.46, 0.014, 0.006, 0, 0.014, 3, 0.1), [5.72, 2, -6.93], { tint: [0.5, 0.5, 0.5] })
  k.add('timber', turned([[0.001, 0], [0.016, 0.01], [0.013, 0.1], [0.001, 0.11]], 8), [5.72, 1.62, -6.93])
  k.add('iron', ring(0.17, 0.02, 20, 6), [6.0, 2.0, -6.93], { tint: IRON })
  k.add('iron', ring(0.13, 0.014, 20, 6), [6.0, 2.03, -6.9], { tint: IRON })
  // a shelf of bar stock under it
  for (let i = 0; i < 7; i++) k.add('iron', block(2.2, 0.03 + (i % 3) * 0.012, 0.04, 0.005), placed(4.7 + (i % 2) * 0.12, 1.31 + Math.floor(i / 4) * 0.05, -6.86 + (i % 4) * 0.055, 0, (i % 3 - 1) * 0.02), { tint: [0.9 + (i % 3) * 0.1, 0.85, 0.82] })
}

/** A hand hammer: haft along y, its middle at the origin, the head's long side along z. */
export function hammer(k: Kit, size = 1): void {
  k.add('timber', turned([[0.011, -0.2], [0.0165, -0.17], [0.0125, -0.02], [0.0115, 0.16]], 9), placed(0, 0, 0, 0, 0, 0, size), { tint: [1.25, 1.2, 1.1] })
  k.at(placed(0, 0.165 * size, 0, 0, 0, 0, size), () => {
    k.add('iron', block(0.05, 0.05, 0.07, 0.01), [0, 0, 0], { tint: IRON })
    k.add('iron', pole(0.027, 0.042, 10, 0.023), placed(0, 0, 0.052, Math.PI / 2), { tint: IRON })
    k.add('steel', pole(0.026, 0.009, 12), placed(0, 0, 0.076, Math.PI / 2), { tint: [0.75, 0.75, 0.75] })
    k.add('iron', block(0.044, 0.03, 0.05, 0.01), placed(0, 0, -0.052, 0.1), { tint: IRON })
  })
}

/** The five studs under a display: one bright for each tier the piece has. */
function pips(k: Kit, tier: number, x: number, y: number, z: number): void {
  k.add('steel', block(0.4, 0.085, 0.012, 0.005), [x, y, z], { tint: BRASS })
  for (let i = 0; i < 5; i++) {
    const at = [x + (i - 2) * 0.068, y, z + 0.008] as const
    k.add(i < tier ? 'glow' : 'iron', lump(1, 0.018, 0), at, i < tier ? {} : { tint: [0.4, 0.4, 0.4] })
  }
}

interface Spot { slot: SlotId; at: THREE.Matrix4; gear: THREE.Matrix4; plaque: readonly [number, number, number] }

/** Where each slot's piece is shown: a frame for the place, the piece in it, and its plaque. */
const RACK: readonly Spot[] = [
  { slot: 'hero-weapon', at: placed(-4.4, 0, -6.78), gear: placed(0, 2.33, 0.05, 0, 0, -Math.PI / 2, 1.5), plaque: [0, 1.985, 0.02] },
  { slot: 'army-melee', at: placed(-4.4, 0, -6.78), gear: placed(0, 1.68, 0.05, 0, 0, -Math.PI / 2, 1.42), plaque: [0, 1.4, 0.02] },
  { slot: 'army-ranged', at: placed(-4.4, 0, -6.78), gear: placed(0, 1.09, 0.06, 0, 0, -Math.PI / 2, 1.4), plaque: [0, 0.8, 0.02] },
  { slot: 'hero-armor', at: placed(4.95, 0, -2.9, 0, -0.5), gear: placed(0, 0.98, 0, 0, 0, 0, 1.08), plaque: [0, 0.2, 0.31] },
  { slot: 'army-armor', at: placed(6.05, 0, -1.45, 0, -0.75), gear: placed(0, 0.98, 0, 0, 0, 0, 1.04), plaque: [0, 0.2, 0.31] },
  { slot: 'hero-bracers', at: placed(5.3, 0, -4.35, 0, -0.35), gear: placed(0, 1.06, 0, 0, 0, 0, 1.35), plaque: [0, 0.8, 0.2] },
  { slot: 'gadget-strike', at: placed(-5.25, 0.96, -2.72, 0, 1.05), gear: placed(0, 0.06, 0, 0, 0, 0, 1.3), plaque: [0, -0.02, 0.2] },
  { slot: 'gadget-ward', at: placed(-5.25, 0.96, -1.9, 0, 1.05), gear: placed(0, 0.06, 0, 0, 0, 0, 1.3), plaque: [0, -0.02, 0.2] },
  { slot: 'gadget-field', at: placed(-5.25, 0.96, -1.08, 0, 1.05), gear: placed(0, 0.06, 0, 0, 0, 0, 1.3), plaque: [0, -0.02, 0.2] },
]

function displays(k: Kit): void {
  // the weapon wall: boards, a frame, two cradles for each weapon
  k.at(placed(-4.4, 0, -6.98), () => {
    for (let i = 0; i < 7; i++) k.add('timber', block(3.0, 0.3, 0.05, 0.012), [0, 0.72 + i * 0.31, 0], { tint: [0.78 + (i % 3) * 0.08, 0.76 + (i % 3) * 0.08, 0.72 + (i % 3) * 0.08] })
    for (const s of [-1, 1]) k.add('timber', block(0.13, 2.45, 0.1, 0.02), [s * 1.52, 1.65, 0.01])
    for (const y of [0.5, 2.82]) k.add('timber', block(3.3, 0.13, 0.13, 0.02), [0, y, 0.02])
    for (const y of [2.33, 1.68, 1.09]) for (const s of [-1, 1]) {
      const d = -0.1
      k.add('iron', bar([[s * 0.5, y + d, 0.02], [s * 0.5, y + d - 0.01, 0.17], [s * 0.5, y + d + 0.05, 0.2]], 0.012, 8, 6), [0, 0, 0], { tint: IRON })
    }
  })
  // two stands with a turned body, as an armourer keeps them
  for (const { at } of RACK.filter((r) => r.slot.endsWith('armor'))) k.at(at, () => {
    k.add('timber', block(0.72, 0.08, 0.13, 0.02), [0, 0.05, 0])
    k.add('timber', block(0.13, 0.08, 0.6, 0.02), [0, 0.05, 0])
    k.add('timber', block(0.44, 0.24, 0.05, 0.012), [0, 0.2, 0.275])
    k.add('timber', turned([[0.055, 0.08], [0.04, 0.16], [0.045, 0.6], [0.06, 0.8], [0.045, 0.95], [0.04, 1.5], [0.065, 1.56], [0.085, 1.66], [0.08, 1.76], [0.045, 1.83], [0.001, 1.845]], 14))
    k.add('timber', block(0.46, 0.07, 0.07, 0.02), [0, 1.4, 0])
    k.add('timber', turned([[0.09, 0.92], [0.135, 1.0], [0.12, 1.12], [0.15, 1.3], [0.13, 1.42], [0.05, 1.46]], 14))
  })
  k.at(RACK[5].at, () => {
    k.add('masonry', block(0.52, 0.12, 0.44, 0.03), [0, 0.06, 0])
    k.add('timber', block(0.34, 0.86, 0.28, 0.03), [0, 0.52, 0], { foot: 0.4 })
    k.add('timber', block(0.48, 0.07, 0.4, 0.02), [0, 0.98, 0])
    for (const s of [-1, 1]) k.add('timber', pole(0.034, 0.3, 9, 0.026), [s * 0.12, 1.15, 0])
  })
  // the bench for gadgets, a stone for each
  k.at(placed(-5.25, 0, -1.9), () => {
    k.add('timber', block(0.8, 0.08, 2.6, 0.02), [0, 0.88, 0])
    for (const x of [-0.3, 0.3]) for (const z of [-1.12, 1.12]) k.add('timber', block(0.12, 0.84, 0.12, 0.02), [x, 0.42, z], { foot: 0.4 })
    for (const z of [-1.12, 1.12]) k.add('timber', block(0.5, 0.09, 0.07, 0.015), [0, 0.26, z])
    k.add('timber', block(0.6, 0.04, 2.3, 0.012), [0, 0.3, 0], { tint: [0.7, 0.7, 0.68] })
    for (let i = 0; i < 5; i++) k.add('iron', block(0.16, 0.07, 0.34, 0.015), placed(-0.1 + (i % 2) * 0.2, 0.36 + Math.floor(i / 4) * 0.07, -0.7 + i * 0.33, 0, i * 0.3), { tint: IRON })
  })
  for (const r of RACK.slice(6)) k.at(r.at, () => k.add('masonry', block(0.42, 0.1, 0.36, 0.025), [0, 0.0, 0], { tint: [0.9, 0.9, 0.88] }))
}

function plinth(k: Kit): void {
  const { x, y, z } = SPOTS.plinth
  k.at(placed(x, 0, z, 0, Math.PI / 8), () => {
    k.add('masonry', pole(0.72, 0.14, 8, 0.7), [0, 0.07, 0], { tint: [0.9, 0.9, 0.9] })
    k.add('masonry', pole(0.56, 0.12, 8, 0.52), [0, 0.2, 0])
    k.add('masonry', pole(0.42, 0.62, 8, 0.38), [0, 0.56, 0], { tint: [1.05, 1.05, 1.05] })
    k.add('masonry', pole(0.44, 0.12, 8, 0.56), [0, y - 0.1, 0])
    k.add('steel', turned([[0.55, -0.05], [0.575, -0.045], [0.575, -0.012], [0.55, -0.005], [0.48, -0.002]], 8), [0, y, 0], { tint: BRASS })
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; k.add('steel', lump(1, 0.026, 0), [Math.sin(a) * 0.385, 0.58, Math.cos(a) * 0.385], { tint: BRASS }) }
  })
}

const CLUTTER: Readonly<Record<ClutterKind, (k: Kit, rng: () => number) => void>> = {
  barrel(k, rng) {
    k.add('timber', turned([[0.001, 0], [0.27, 0.005], [0.315, 0.2], [0.33, 0.44], [0.315, 0.68], [0.27, 0.88], [0.25, 0.88], [0.25, 0.8], [0.001, 0.8]], 18), [0, 0, 0], { foot: 0.35 })
    for (const [y, r] of [[0.1, 0.296], [0.3, 0.329], [0.56, 0.33], [0.77, 0.302]]) k.add('iron', turned([[r - 0.012, -0.022], [r + 0.006, -0.02], [r + 0.006, 0.02], [r - 0.012, 0.022]], 20), [0, y, 0], { tint: IRON })
    // rods and unfinished blades stand in it
    for (let i = 0; i < 6; i++) k.add('iron', straightBlade(0.3, 0.85 + rng() * 0.2, 0.017, 0.006, 0, 0.017, 4, 0.12), placed((rng() - 0.5) * 0.26, 0, (rng() - 0.5) * 0.26, (rng() - 0.5) * 0.24, rng() * 3, (rng() - 0.5) * 0.24), { tint: IRON })
  },
  crate(k, rng) {
    k.at(placed(0, 0, 0, 0, rng() * 0.2), () => {
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        k.add('timber', block(0.78, 0.17, 0.03, 0.008), [0, 0.12 + i * 0.185, s * 0.36], { tint: [0.95 + rng() * 0.2, 0.95, 0.9] })
        k.add('timber', block(0.03, 0.17, 0.7, 0.008), [s * 0.37, 0.12 + i * 0.185, 0], { tint: [0.95 + rng() * 0.2, 0.95, 0.9] })
      }
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.add('timber', block(0.075, 0.62, 0.075, 0.012), [x * 0.375, 0.31, z * 0.365], { tint: [0.75, 0.74, 0.72] })
      // charcoal, heaped
      for (let i = 0; i < 22; i++) k.add('iron', lump(i, 0.065 + rng() * 0.035, 0), placed((rng() - 0.5) * 0.56, 0.5 + rng() * 0.09, (rng() - 0.5) * 0.54, rng() * 3, rng() * 3), { tint: [0.36, 0.35, 0.36] })
      k.add('timber', block(0.72, 0.03, 0.7, 0.005), [0, 0.44, 0], { tint: [0.2, 0.2, 0.2] })
    })
  },
  ingots(k, rng) {
    for (const z of [-0.26, 0, 0.26]) k.add('timber', block(1.1, 0.06, 0.12, 0.01), [0, 0.1, z])
    for (const x of [-0.42, 0.42]) k.add('timber', block(0.1, 0.08, 0.72, 0.01), [x, 0.04, 0])
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 4 - layer; i++) for (const z of [-0.16, 0.16]) {
      const bright = rng() > 0.72
      k.add(bright ? 'steel' : 'iron', block(0.17, 0.085, 0.29, 0.02), placed(-0.36 + layer * 0.12 + i * 0.24, 0.175 + layer * 0.09, z, 0, (rng() - 0.5) * 0.06), { tint: bright ? [0.72, 0.48, 0.3] : [1.1, 1.05, 1.02] })
    }
  },
  logs(k, rng) {
    for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 4 - layer; i++) {
      const r = 0.105 + rng() * 0.02
      k.add('timber', pole(r, 1.4 + rng() * 0.14, 9, r * 0.94), placed((rng() - 0.5) * 0.08, 0.12 + layer * 0.19, -0.33 + layer * 0.11 + i * 0.22, 0, 0, Math.PI / 2), { tint: [0.72, 0.68, 0.62] })
    }
    for (const x of [-0.6, 0.6]) for (const z of [-0.47, 0.47]) k.add('timber', block(0.07, 0.68, 0.07, 0.012), [x, 0.34, z])
  },
  sacks(k, rng) {
    for (const [x, y, z, r] of [[-0.3, 0, 0, 0.1], [0.28, 0, 0.05, -0.12], [0, 0.3, -0.02, 0.3]]) k.add('leather', turned([[0.001, 0], [0.22, 0.012], [0.27, 0.1], [0.255, 0.24], [0.17, 0.345], [0.07, 0.38], [0.055, 0.41], [0.1, 0.47], [0.001, 0.45]], 12), placed(x, y, z, (rng() - 0.5) * 0.3, rng() * 6, r), { tint: [2.3, 4.2, 5.6] })
  },
}

function forecourt(k: Kit, plan: ForgePlan): void {
  const rng = makeRng(plan.seed + 77)
  for (const c of plan.clutter) k.at(placed(c.x, 0.02, c.z, 0, c.yaw, 0, c.size), () => CLUTTER[c.kind](k, rng))
  // the grindstone in its cradle
  k.at(placed(-4.6, 0.02, 2.6, 0, 0.35), () => {
    k.add('masonry', new THREE.CylinderGeometry(0.42, 0.42, 0.13, 28), placed(0, 0.68, 0, 0, 0, Math.PI / 2), { tint: [1.12, 1.02, 0.9] })
    k.add('iron', pole(0.022, 0.72, 8), placed(0.05, 0.68, 0, 0, 0, Math.PI / 2))
    k.add('iron', bar([[0.41, 0.68, 0], [0.41, 0.52, 0.02], [0.53, 0.52, 0.02]], 0.014, 8, 6))
    for (const s of [-1, 1]) {
      for (const z of [-1, 1]) k.add('timber', block(0.075, 0.82, 0.085, 0.015), placed(s * 0.2, 0.36, z * 0.28, -z * 0.42), { foot: 0.3 })
      k.add('timber', block(0.08, 0.09, 1.15, 0.015), [s * 0.2, 0.63, 0])
    }
    k.add('timber', block(0.3, 0.2, 0.7, 0.02), [0, 0.2, 0], { tint: [0.75, 0.72, 0.7] })
  })
  // cloths on the two middle posts, lamps on the outer ones
  for (const x of [-3.2, 2.4]) {
    k.add('cloth', new THREE.PlaneGeometry(0.72, 1.45, 3, 10), [x, 2.28, 0.66], { uv: 'own' })
    k.add('iron', pole(0.016, 0.86, 7), placed(x, 3.02, 0.66, 0, 0, Math.PI / 2))
    k.add('iron', bar([[x, 3.02, 0.48], [x, 3.05, 0.58], [x, 3.02, 0.67]], 0.014, 6, 5))
  }
  for (const s of [-1, 1]) k.at(placed(s * 6.9, 2.45, 0.72), () => {
    k.add('iron', bar([[0, 0.32, -0.23], [0, 0.42, -0.08], [0, 0.33, 0]], 0.014, 10, 6), [0, 0, 0], { tint: IRON })
    k.add('iron', turned([[0.001, 0.3], [0.03, 0.27], [0.115, 0.2], [0.1, 0.19]], 6), [0, 0, 0], { tint: IRON })
    k.add('glow', pole(0.055, 0.2, 6, 0.065), [0, 0.09, 0], { tint: [1, 0.72, 0.42] })
    for (let i = 0; i < 6; i++) k.add('iron', pole(0.008, 0.22, 5), [Math.cos(i * 1.047) * 0.09, 0.09, Math.sin(i * 1.047) * 0.09])
    k.add('iron', turned([[0.1, -0.02], [0.11, -0.03], [0.05, -0.07], [0.001, -0.08]], 6), [0, 0, 0], { tint: IRON })
  })
}

function floor(k: Kit, plan: ForgePlan): void {
  const { halfX, halfZ } = GROUND
  const t: Tint = [plan.shade, plan.shade, plan.shade]
  const worn = (x: number, _y: number, z: number): number => {
    // black round the fire and the anvil, paler where feet come in from the street, dark in the corners of the shed
    const work = Math.max(0, 1 - Math.hypot(x - 0.2, z + 3.4) / 3.6)
    const way = Math.max(0, 1 - Math.abs(x + 0.7) / 2.2) * Math.min(1, Math.max(0, (z + 1) / 3))
    const shed = z < 0.6 ? 0.14 : 0
    return 1 - work * 0.5 + way * 0.12 - shed
  }
  k.add('flags', new THREE.PlaneGeometry(halfX * 2, halfZ * 2, 26, 28).rotateX(-Math.PI / 2), [0, 0.02, 0], { uv: 'world', tint: t, paint: worn })
  // a kerb of dressed stone round it, open to the street
  const kerb = (x: number, z: number, w: number, d: number): void => k.add('masonry', block(w, 0.12, d, 0.025), [x, 0.03, z], { tint: [t[0] * 1.08, t[1] * 1.08, t[2] * 1.08] })
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) kerb(s * halfX, 1.4 + i * 1.02, 0.24, 1.0)
  for (let i = 0; i < 13; i++) {
    const x = -halfX + 0.6 + i * 1.18
    if (Math.abs(x + 0.2) > 2.6) kerb(x, halfZ, 1.15, 0.24)
  }
}

/** Everything that stands still. */
export function buildSmithy(plan: ForgePlan): Shapes {
  const k = new Kit()
  floor(k, plan)
  walls(k, plan)
  roof(k, plan)
  hearth(k, plan)
  anvil(k)
  trough(k)
  wallTools(k)
  displays(k)
  plinth(k)
  forecourt(k, plan)
  return k.build()
}

/** The player's gear on its racks, each piece at its tier, with a plaque that counts the tiers. An unmade piece leaves its place empty. */
const HERO_SIZE: Readonly<Record<FactionId, number>> = { stone: 1, flame: 1, gale: 0.78, tide: 0.55 }

/** What hangs in each slot already, so that a new piece costs only itself. One for each forge. */
export type RackStock = Map<SlotId, { tier: number; shapes: Shapes }>

export function buildRacks(faction: FactionId, tiers: SlotTiers, stock: RackStock): Shapes {
  const all = new Map<KitSurface, THREE.BufferGeometry[]>()
  for (const r of RACK) {
    const tier = tiers[r.slot]
    let have = stock.get(r.slot)
    if (have?.tier !== tier) {
      const k = new Kit()
      k.at(r.at, () => {
        // (the wide heads are hung a size smaller, or they would cover the row below)
        const size = r.slot === 'hero-weapon' ? HERO_SIZE[faction] : 1
        if (tier > 0) k.at(r.gear.clone().multiply(placed(0, 0, 0, 0, 0, 0, size)), () => addGear(k, faction, r.slot, tier))
        pips(k, tier, ...r.plaque)
      })
      stock.set(r.slot, (have = { tier, shapes: k.build() }))
    }
    for (const [surface, g] of have.shapes) all.set(surface, [...(all.get(surface) ?? []), g])
  }
  return new Map([...all].map(([surface, list]) => [surface, joined(list)]))
}

/** One piece for the plinth: its foot on the plate, as large as the plinth can carry. */
export function buildShown(faction: FactionId, slot: SlotId | null, tier: number): Shapes {
  const k = new Kit()
  // (nothing made yet: a billet waits for its first order)
  if (slot === null) k.add('steel', block(0.34, 0.07, 0.12, 0.018), [0, 0.035, 0], { tint: [0.6, 0.58, 0.58] })
  else addGear(k, faction, slot, tier)
  const shapes = k.build()
  if (slot === null) return shapes
  const box = new THREE.Box3()
  for (const g of shapes.values()) {
    g.computeBoundingBox()
    box.union(g.boundingBox!)
  }
  const size = box.getSize(new THREE.Vector3())
  const mid = box.getCenter(new THREE.Vector3())
  const scale = Math.min(1.25 / size.y, 0.95 / Math.max(size.x, size.z), 2.6)
  const fit = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z))
  for (const g of shapes.values()) g.applyMatrix4(fit)
  return shapes
}

/** The plate under it, and the claw that holds a weapon upright. */
export function buildPlate(): THREE.BufferGeometry {
  const k = new Kit()
  k.add('steel', turned([[0.47, -0.012], [0.47, 0.006], [0.45, 0.014], [0.1, 0.018], [0.001, 0.018]], 28), [0, 0, 0], { tint: [0.6, 0.47, 0.3] })
  for (const r of [0.2, 0.33, 0.44]) k.add('steel', ring(r, 0.006, 36, 4), placed(0, 0.016, 0, Math.PI / 2), { tint: BRASS })
  return k.build().get('steel')!
}

/** The great bellows' part that moves: bag and top board, its hinge side at the origin, 1 high when open. */
export function buildBellows(): { moving: Shapes; still: Shapes } {
  const m = new Kit()
  for (let i = 0; i < 5; i++) m.add('leather', block(1.2 - (i % 2) * 0.1, 0.2, 1.7 - (i % 2) * 0.12, 0.09), [0, 0.1 + i * 0.18, 0], { tint: [0.95, 1.3, 1.5] })
  m.add('timber', block(1.26, 0.09, 1.8, 0.02), [0, 0.98, 0])
  m.add('timber', block(0.12, 0.1, 1.5, 0.02), [0, 1.06, 0], { tint: [0.8, 0.78, 0.74] })
  const s = new Kit()
  s.add('timber', block(1.26, 0.08, 1.8, 0.02), [0, 0.5, 0])
  for (const x of [-0.55, 0.55]) for (const z of [-0.8, 0.8]) s.add('timber', block(0.11, 0.5, 0.11, 0.02), [x, 0.25, z], { foot: 0.35 })
  // the frame it is worked from
  for (const z of [-0.98, 0.98]) s.add('timber', block(0.1, 1.95, 0.1, 0.02), [0.2, 0.97, z])
  s.add('timber', block(0.12, 0.12, 2.1, 0.02), [0.2, 1.93, 0])
  s.add('timber', pole(0.028, 1.25, 8), placed(-0.05, 1.98, 0, 0, 0, Math.PI / 2 + 0.12))
  return { moving: m.build(), still: s.build() }
}

/** Where the coals lie: hot in the middle under the tongs, ashed over at the rims. `heat` 0..1. */
export function layCoals(seed: number, count: number): { x: number; y: number; z: number; size: number; turn: number; heat: number }[] {
  const rng = makeRng(seed + 5)
  return Array.from({ length: count }, (_, i) => {
    // (evenly spread, a sunflower pressed into the bed's shape)
    const r = Math.sqrt((i + 0.5) / count)
    const a = i * 2.39996
    const x = Math.cos(a) * r * 0.92 + (rng() - 0.5) * 0.08
    const z = Math.sin(a) * r * 0.86 + (rng() - 0.5) * 0.08
    return {
      x: SPOTS.coals.x + 0.12 + x, z: SPOTS.coals.z - 0.35 + z, y: 0.79 + (1 - r * r) * 0.17 + rng() * 0.03,
      size: 0.075 + rng() * 0.055, turn: rng() * 6.28, heat: Math.min(1, 1.12 - r * 0.75 + (rng() - 0.5) * 0.24),
    }
  })
}

export const coalShape = (): THREE.BufferGeometry => {
  const g = lump(3, 1, 1)
  // (round enough at this size; its picture is only grain)
  return g
}

export { SLOT_IDS }
