// The four Siege Champions' bodies, made in code: a suit of armour on a skeleton of 29 bones, one skinned mesh a
// material (at most five draw calls, and their shadows). Each is built for its outline first, so it is known across a
// whole siege field: Tide tall and straight under a crown of ice, with a wall of a shield; Stone wider than it is
// high, no neck, fists to the ground; Flame horned, all blades, a sword as long as itself; Gale narrow, under a ring
// of storm drums, with streaming sashes and a ringed staff.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import type { BossDetail } from './bossConfig.ts'
import { bossMaterials, type BossGlow } from './bossMaterials.ts'
import { BONES, BossRig, FRAMES, type BoneId, type Frame, type RigView } from './bossRig.ts'
import { STUFFS, Smith, bent, blade, crystal, curved, hewn, loft, put, rimLine, tube, vec, type LoftOptions, type Ring, type Stuff } from './bossSmithy.ts'

const FINE: Readonly<Record<BossDetail, number>> = { low: 0.5, medium: 0.75, high: 1 }
const TAU = Math.PI * 2

interface Colours { under: number; plate: number; dark: number; trim: number; cloth: number; lining: number; accent: number; glow: number }
const COLOURS: Readonly<Record<FactionId, Colours>> = {
  tide: { under: 0x16222e, plate: 0x4a6f8f, dark: 0x25405a, trim: 0xb9c6cf, cloth: 0x12395c, lining: 0x0c2036, accent: 0x9fd6ee, glow: 0x8fe9ff },
  stone: { under: 0x2a241d, plate: 0x77736a, dark: 0x4c4a45, trim: 0x8a6a35, cloth: 0x3d3a22, lining: 0x241f18, accent: 0x4a4640, glow: 0xb4f060 },
  flame: { under: 0x17110f, plate: 0x1c1a20, dark: 0x100e12, trim: 0x9a5a2a, cloth: 0x5e1012, lining: 0x240708, accent: 0x0c0a10, glow: 0xff7a26 },
  gale: { under: 0x252b36, plate: 0xb4bfca, dark: 0x6f7c8c, trim: 0xd2a850, cloth: 0xdfe6ec, lining: 0x3f6f9e, accent: 0xccd3d6, glow: 0xc8ecff },
}

/** The mail and leather under the plates, so no joint ever opens on nothing. Radii at the hip, waist, chest and limbs. */
interface Body { hip: number; waist: number; chest: number; deep: number; arm: number; fore: number; thigh: number; shin: number; fist: number; foot: number }
const BODY: Readonly<Record<FactionId, Body>> = {
  tide: { hip: 0.5, waist: 0.42, chest: 0.66, deep: 0.46, arm: 0.21, fore: 0.17, thigh: 0.29, shin: 0.2, fist: 1, foot: 1 },
  stone: { hip: 0.72, waist: 0.74, chest: 1.12, deep: 0.8, arm: 0.36, fore: 0.36, thigh: 0.42, shin: 0.36, fist: 2.1, foot: 1.45 },
  flame: { hip: 0.54, waist: 0.46, chest: 0.76, deep: 0.52, arm: 0.24, fore: 0.2, thigh: 0.32, shin: 0.22, fist: 1.06, foot: 1.08 },
  gale: { hip: 0.41, waist: 0.34, chest: 0.52, deep: 0.36, arm: 0.17, fore: 0.14, thigh: 0.24, shin: 0.16, fist: 0.88, foot: 0.9 },
}

/** Blends from one bone to the next around a height, for what bends. */
const across = (low: BoneId, high: BoneId, y: number, over: number) => (_x: number, at: number): readonly [BoneId, BoneId, number] =>
  [low, high, (at - y) / (2 * over) + 0.5]

/** A plate with a rolled rim along its top and bottom (and its sides, when it is open). */
function plate(s: Smith, stuff: Stuff, color: number, bind: BoneId, rings: readonly Ring[], o: LoftOptions, rim: { color: number; r: number; both?: boolean; ends?: 'top' | 'bottom' | 'all' } | null): void {
  const both = rim?.both ?? false
  s.add(stuff, loft(rings, { thick: 0.045, ...o }), bind, color, { both, shade: 0.22 })
  if (!rim) return
  const sides = s.n(7, 5)
  const lines: THREE.Vector3[][] = []
  if (rim.ends !== 'bottom') lines.push(rimLine(rings[rings.length - 1], o, -0.015))
  if (rim.ends !== 'top') lines.push(rimLine(rings[0], o, -0.015))
  for (const l of lines) s.add('trim', tube(l, rim.r, sides, !o.arc), bind, rim.color, { both, shade: 0.1 })
  if (o.arc && (rim.ends ?? 'all') === 'all') {
    for (const end of [0, -1]) s.add('trim', tube(rings.map((r) => rimLine(r, o, -0.015).at(end)!), rim.r, sides), bind, rim.color, { both, shade: 0.1 })
  }
}

/** Rivets along a line of points. */
function rivets(s: Smith, at: readonly THREE.Vector3[], r: number, bind: BoneId, color: number, both = false, stuff: Stuff = 'trim'): void {
  for (const p of at) s.add(stuff, new THREE.SphereGeometry(r, s.n(8, 5), s.n(6, 4)).translate(p.x, p.y, p.z), bind, color, { both, shade: 0 })
}

const every = (line: readonly THREE.Vector3[], n: number): THREE.Vector3[] =>
  Array.from({ length: n }, (_, i) => line[Math.round(((i + 0.5) / n) * (line.length - 1))])

/** Mail, leather, hands and boots. */
function under(s: Smith, f: Frame, b: Body, c: Colours, glove: { stuff: Stuff; color: number } | null): void {
  const seg = s.n(22)
  const top = f.shY + 0.12
  s.add('cloth', loft(curved([
    { y: f.hipY - 0.28, rx: b.hip * 0.86, rz: b.hip * 0.7 }, { y: f.hipY, rx: b.hip, rz: b.hip * 0.8 }, { y: f.belly, rx: b.waist, rz: b.waist * 0.84 },
    { y: f.chest, rx: (b.waist + b.chest) * 0.46, rz: b.deep * 0.86 }, { y: (f.chest + top) / 2 + 0.1, rx: b.chest * 0.86, rz: b.deep * 0.94 }, { y: top - 0.1, rx: b.chest * 0.72, rz: b.deep * 0.72 }, { y: top + 0.08, rx: b.chest * 0.3, rz: b.deep * 0.42 },
  ], s.n(18, 9)), { seg, capBottom: true, capTop: true }), (_x, y) => (y < f.belly ? ['pelvis', 'belly', (y - f.hipY) / (f.belly - f.hipY)] : ['belly', 'chest', (y - f.belly) / (f.chest - f.belly)]), c.under, { shade: 0.1 })
  // neck
  s.add('cloth', loft([{ y: f.neckY - 0.35, rx: b.fore * 1.25, rz: b.fore * 1.25, z: f.neckZ * 0.6 }, { y: f.neckY + 0.12, rx: b.fore * 1.05, rz: b.fore * 1.05, z: f.neckZ }], { seg: s.n(14) }), across('chest', 'head', f.neckY - 0.08, 0.14), c.under)
  const limb = (x: number, z: number, from: number, mid: number, to: number, r0: number, r1: number, r2: number, up: BoneId, down: BoneId): void => {
    s.add('cloth', loft(curved([
      { y: to - 0.06, rx: r2 * 0.86, rz: r2 * 0.86, x, z }, { y: to + (mid - to) * 0.62, rx: r2 * 1.14, rz: r2 * 1.2, x, z: z - r2 * 0.1 }, { y: mid, rx: r1 * 0.92, rz: r1 * 0.96, x, z },
      { y: mid + (from - mid) * 0.5, rx: (r0 + r1) * 0.55, rz: (r0 + r1) * 0.57, x, z }, { y: from + 0.05, rx: r0, rz: r0, x, z },
    ], s.n(17, 9)), { seg: s.n(16, 8), capTop: true, capBottom: true }), across(down, up, mid, 0.1), c.under, { both: true, shade: 0.05 })
  }
  const elbow = f.shY - f.upper
  const knee = f.hipY - f.thigh
  limb(f.shX, f.shZ, f.shY, elbow, elbow - f.fore, b.arm, b.fore * 1.12, b.fore, 'upperL', 'foreL')
  limb(f.hipX, 0, f.hipY, knee, knee - f.shin, b.thigh, b.shin * 1.15, b.shin, 'thighL', 'shinL')

  // hands closed round a shaft that runs from back to front
  const k = b.fist
  const wrist = elbow - f.fore
  const [hx, hy, hz] = [f.shX, wrist - 0.2 * Math.sqrt(k), f.shZ]
  if (!glove) return // (Stone's fists and Flame's claws are their own)
  s.add('cloth', put(hewn(0.2 * k, 0.27 * k, 0.4 * k, 5, 4, 0.02), { at: [hx + 0.07 * k, hy + 0.05 * k, hz] }), 'handL', c.under, { both: true })
  const row = [-0.165, -0.055, 0.055, 0.165]
  row.forEach((z, i) => {
    const r = (i === 0 ? 0.125 : 0.14) * k
    const arc = Array.from({ length: s.n(9, 6) }, (_, j, a = -0.35 + (j / (s.n(9, 6) - 1)) * 4.1) => vec(hx + Math.cos(a) * r, hy - Math.sin(a) * r, hz + z * k))
    s.add(glove.stuff, tube(arc, (t) => (0.062 - 0.014 * t) * k, s.n(8, 5)), 'handL', glove.color, { both: true, shade: 0.1 })
    // knuckle plates
    s.add('trim', put(new THREE.SphereGeometry(0.062 * k, s.n(8, 5), s.n(6, 4)), { at: [hx + 0.17 * k, hy + 0.02 * k, hz + z * k], size: [0.7, 1.1, 0.86] }), 'handL', c.trim, { both: true, shade: 0 })
  })
  s.add(glove.stuff, tube(bent([vec(hx + 0.02 * k, hy + 0.12 * k, hz + 0.2 * k), vec(hx - 0.1 * k, hy + 0.08 * k, hz + 0.21 * k), vec(hx - 0.15 * k, hy - 0.04 * k, hz + 0.12 * k), vec(hx - 0.1 * k, hy - 0.13 * k, hz + 0.08 * k)], s.n(7, 5)), 0.056 * k, s.n(8, 5)), 'handL', glove.color, { both: true })
  s.add(glove.stuff, loft([{ y: hy, rx: 0.13 * k, rz: 0.25 * k, x: hx + 0.05 * k, z: hz }, { y: wrist, rx: 0.16 * k, rz: 0.2 * k, x: hx + 0.02 * k, z: hz }, { y: wrist + 0.1, rx: b.fore * 1.2, rz: b.fore * 1.2, x: hx, z: hz }], { arc: [-10, 190], seg: s.n(12), thick: 0.03 }), 'handL', glove.color, { both: true })
}

/** A pointed plated boot, lame over lame. */
function boots(s: Smith, f: Frame, b: Body, stuff: Stuff, color: number, trim: number, point: number): void {
  const k = b.foot
  const ankle = f.hipY - f.thigh - f.shin
  const sole = loft(curved([
    { y: -0.3 * k, rx: 0.13 * k, rz: 0.1 }, { y: -0.2 * k, rx: 0.19 * k, rz: 0.17 }, { y: 0.1 * k, rx: 0.19 * k, rz: 0.17 }, { y: 0.4 * k, rx: 0.22 * k, rz: 0.12 }, { y: 0.62 * k, rx: 0.15 * k, rz: 0.075 }, { y: (0.68 + point) * k, rx: 0.03, rz: 0.03 },
  ], s.n(14, 8)), { seg: s.n(14, 8), square: 2.6, capTop: true, capBottom: true })
  s.add('cloth', put(sole, { at: [f.hipX, 0.14, 0], turn: [Math.PI / 2, 0, 0] }), 'footL', 0x14100e, { both: true })
  for (let i = 0; i < 4; i++) {
    const z = 0.08 + i * 0.14
    const h = [0.31, 0.27, 0.22, 0.17][i]
    const rings: Ring[] = [{ y: z * k, rx: (0.24 + (i === 2 ? 0.02 : 0)) * k, rz: h }, { y: (z + 0.19) * k, rx: (0.225 - i * 0.012) * k, rz: h * 0.86 }]
    const lame = loft(rings, { arc: [88, 272], seg: s.n(12), thick: 0.03 })
    s.add(stuff, put(lame, { at: [f.hipX, 0.03, 0], turn: [Math.PI / 2, 0, 0] }), 'footL', color, { both: true, shade: 0.1 })
    s.add('trim', put(tube(rimLine(rings[1], { arc: [88, 272], seg: s.n(12) }), 0.014, 5), { at: [f.hipX, 0.03, 0], turn: [Math.PI / 2, 0, 0] }), 'footL', trim, { both: true })
  }
  s.add(stuff, put(loft(curved([{ y: 0.58 * k, rx: 0.19 * k, rz: 0.16 }, { y: 0.74 * k, rx: 0.13 * k, rz: 0.11 }, { y: (0.86 + point) * k, rx: 0.015, rz: 0.015 }], 6), { arc: [80, 280], seg: s.n(12), thick: 0.02 }), { at: [f.hipX, 0.03, 0], turn: [Math.PI / 2, 0, 0] }), 'footL', color, { both: true })
  s.add(stuff, new THREE.SphereGeometry(0.2 * k, s.n(14), s.n(10)).scale(1, 0.95, 1.05).translate(f.hipX, ankle + 0.02, -0.02), 'footL', color, { both: true })
}

/** Greaves, knees, cuisses, bracers, elbows and upper arms in plate: what the three armoured ones share, each in its own cut. */
function limbs(s: Smith, f: Frame, b: Body, c: Colours, cut: { keel: number; flutes?: readonly [number, number]; rim: number; knee: 'round' | 'spike' | 'wing'; stuff?: Stuff }): void {
  const seg = s.n(20)
  const knee = f.hipY - f.thigh
  const ankle = knee - f.shin
  const elbow = f.shY - f.upper
  const wrist = elbow - f.fore
  const stuff = cut.stuff ?? 'plate'
  const rim = { color: c.trim, r: cut.rim, both: true }
  const o: LoftOptions = { seg, keel: cut.keel, flutes: cut.flutes }
  const [x, sr] = [f.hipX, b.shin]
  plate(s, stuff, c.plate, 'shinL', curved([
    { y: ankle + 0.05, rx: sr * 1.12, rz: sr * 1.14, x }, { y: ankle + f.shin * 0.3, rx: sr * 1.18, rz: sr * 1.24, x, z: -0.01 }, { y: ankle + f.shin * 0.64, rx: sr * 1.5, rz: sr * 1.56, x, z: -0.04 }, { y: knee - 0.12, rx: sr * 1.44, rz: sr * 1.5, x, z: 0.01 },
  ], s.n(9, 5)), o, rim)
  s.add('trim', tube([vec(x, ankle + 0.1, sr * 1.18 + cut.keel), vec(x, ankle + f.shin * 0.4, sr * 1.3 + cut.keel), vec(x, knee - 0.16, sr * 1.52 + cut.keel)], cut.rim * 0.9, 6), 'shinL', c.trim, { both: true })
  // the knee
  plate(s, stuff, c.plate, 'shinL', curved([{ y: knee - 0.2, rx: sr * 1.1, rz: sr * 1.2, x, z: 0.05 }, { y: knee, rx: sr * 1.42, rz: sr * 1.72, x, z: 0.05 }, { y: knee + 0.2, rx: sr * 1.16, rz: sr * 1.3, x, z: 0.05 }], s.n(8, 5)), { ...o, arc: [-105, 105], flutes: undefined }, rim)
  if (cut.knee === 'spike') s.add(stuff, put(loft(curved([{ y: 0, rx: 0.13, rz: 0.13 }, { y: 0.16, rx: 0.075, rz: 0.085, z: 0.03 }, { y: 0.42, rx: 0.005, rz: 0.005, z: 0.14 }], 7), { seg: s.n(10), keel: 0.02 }), { at: [x, knee + 0.02, sr * 1.7], turn: [1.05, 0, 0] }), 'shinL', c.plate, { both: true })
  if (cut.knee === 'wing') s.add('trim', put(blade([{ y: -0.16, edge: 0.05, back: 0.1, thick: 0.02 }, { y: 0.05, edge: 0.13, back: 0.13, thick: 0.03 }, { y: 0.34, edge: 0.0, back: 0.18, thick: 0.01 }]), { at: [x + sr * 1.45, knee, 0.02], turn: [-0.2, 0, -0.25] }), 'shinL', c.trim, { both: true })
  if (cut.knee === 'round') s.add('trim', put(new THREE.TorusGeometry(0.1, 0.022, 6, s.n(18)), { at: [x, knee, sr * 1.77 + 0.02] }), 'shinL', c.trim, { both: true })
  // thighs: three lames
  for (let i = 0; i < 3; i++) {
    const y = knee + 0.16 + i * f.thigh * 0.22
    const r = b.thigh * (0.98 + i * 0.09)
    plate(s, stuff, i % 2 ? c.dark : c.plate, 'thighL', [{ y, rx: r * 1.08, rz: r * 1.1, x: x + 0.02 }, { y: y + f.thigh * 0.27, rx: r * 1.02, rz: r * 1.05, x: x + 0.02 }], { ...o, arc: [-80, 150] }, { ...rim, r: cut.rim * 0.8, ends: 'bottom' })
  }
  // arms
  const [ax, az, fr] = [f.shX, f.shZ, b.fore]
  plate(s, stuff, c.plate, 'foreL', curved([
    { y: wrist + 0.02, rx: fr * 1.45, rz: fr * 1.45, x: ax, z: az }, { y: wrist + f.fore * 0.2, rx: fr * 1.16, rz: fr * 1.18, x: ax, z: az }, { y: wrist + f.fore * 0.62, rx: fr * 1.5, rz: fr * 1.56, x: ax, z: az }, { y: elbow - 0.1, rx: fr * 1.42, rz: fr * 1.44, x: ax, z: az },
  ], s.n(9, 5)), { ...o, keel: 0 }, rim)
  plate(s, stuff, c.plate, 'foreL', curved([{ y: elbow - 0.16, rx: fr * 1.1, rz: fr * 1.2, x: ax, z: az }, { y: elbow, rx: fr * 1.4, rz: fr * 1.65, x: ax, z: az }, { y: elbow + 0.16, rx: fr * 1.1, rz: fr * 1.2, x: ax, z: az }], s.n(7, 5)), { seg, arc: [70, 290] }, rim)
  for (let i = 0; i < 2; i++) {
    const y = elbow + 0.17 + i * f.upper * 0.2
    plate(s, stuff, i ? c.plate : c.dark, 'upperL', [{ y, rx: b.arm * 1.2, rz: b.arm * 1.22, x: ax, z: az }, { y: y + f.upper * 0.25, rx: b.arm * 1.14, rz: b.arm * 1.16, x: ax, z: az }], { seg: s.n(16) }, { ...rim, r: cut.rim * 0.8, ends: 'bottom' })
  }
}

/** Overlapping shoulder plates, from the lowest up. */
function shoulder(s: Smith, f: Frame, c: Colours, n: number, r: number, drop: number, out: number, rim: number, o: LoftOptions = {}, stuff: Stuff = 'plate'): void {
  const x = f.shX + out
  for (let i = 0; i < n; i++) {
    const k = i / n
    const y = f.shY - drop + k * drop * 1.25
    const rr = r * (0.86 + 0.14 * Math.sin((1 - k) * 2.6))
    const rings = curved([{ y, rx: rr * 1.04, rz: rr * 1.08, x, z: f.shZ }, { y: y + drop * 0.42, rx: rr * 0.94, rz: rr * 0.98, x: x - 0.04, z: f.shZ }], 3)
    plate(s, stuff, i % 2 ? c.dark : c.plate, 'pauldronL', rings, { seg: s.n(20), arc: [-62, 242], ...o }, { color: c.trim, r: rim, both: true, ends: 'bottom' })
  }
  const y = f.shY + drop * 0.3
  plate(s, stuff, c.plate, 'pauldronL', curved([
    { y, rx: r * 1.02, rz: r * 1.06, x, z: f.shZ }, { y: y + r * 0.42, rx: r * 0.86, rz: r * 0.9, x: x - 0.05, z: f.shZ }, { y: y + r * 0.7, rx: r * 0.48, rz: r * 0.52, x: x - 0.1, z: f.shZ }, { y: y + r * 0.78, rx: 0.02, rz: 0.02, x: x - 0.12, z: f.shZ },
  ], s.n(9, 6)), { seg: s.n(24), ...o, arc: undefined }, { color: c.trim, r: rim * 1.2, both: true, ends: 'bottom' })
}

/** The chest, in two halves with a belly of lames under it. */
function cuirass(s: Smith, f: Frame, b: Body, c: Colours, o: LoftOptions, rim: number, stuff: Stuff = 'plate'): void {
  const seg = s.n(30)
  const top = f.shY + 0.05
  plate(s, stuff, c.plate, 'chest', curved([
    { y: f.chest - 0.12, rx: b.waist * 1.14, rz: b.waist * 1.0 }, { y: f.chest + 0.14, rx: b.chest * 0.86, rz: b.deep * 1.02, z: 0.02 }, { y: (f.chest + top) / 2 + 0.08, rx: b.chest * 0.98, rz: b.deep * 1.16, z: 0.03 },
    { y: top - 0.14, rx: b.chest * 0.88, rz: b.deep * 0.98, z: 0.01 }, { y: top + 0.08, rx: b.chest * 0.58, rz: b.deep * 0.72 },
  ], s.n(14, 8)), { seg, ...o }, { color: c.trim, r: rim, ends: 'all' })
  for (let i = 0; i < 3; i++) {
    const y = f.hipY + 0.02 + ((f.chest - f.hipY) / 3) * i
    const r = b.hip + (b.waist - b.hip) * (i / 2)
    plate(s, stuff, i % 2 ? c.plate : c.dark, i < 2 ? 'pelvis' : 'belly', [{ y, rx: r * 1.1, rz: r * 0.94 }, { y: y + (f.chest - f.hipY) / 2.5, rx: r * 1.03, rz: r * 0.88 }], { seg, keel: (o.keel ?? 0) * 0.6 }, { color: c.trim, r: rim * 0.8, ends: 'bottom' })
  }
}

/** Belt and hanging hip plates. */
function hips(s: Smith, f: Frame, b: Body, c: Colours, rows: number, long: number, rim: number, o: LoftOptions = {}, stuff: Stuff = 'plate'): void {
  s.add('cloth', loft([{ y: f.hipY - 0.06, rx: b.hip * 1.16, rz: b.hip * 1.0 }, { y: f.hipY + 0.12, rx: b.hip * 1.14, rz: b.hip * 0.98 }], { seg: s.n(26), thick: 0.05 }), 'pelvis', c.lining)
  const belt = rimLine({ y: f.hipY + 0.03, rx: b.hip * 1.18, rz: b.hip * 1.02 }, { seg: s.n(48, 24) })
  rivets(s, every(belt, s.n(18, 9)), 0.026, 'pelvis', c.trim)
  for (let i = rows - 1; i >= 0; i--) {
    const y = f.hipY - 0.08 - ((i + 1) / rows) * long
    const r = b.thigh * (1.3 + i * 0.09)
    const rings = [{ y, rx: r * 1.08, rz: r * 1.18, x: f.hipX * 0.92 }, { y: y + (long / rows) * 1.35, rx: r, rz: r * 1.08, x: f.hipX * 0.92 }]
    plate(s, stuff, i % 2 ? c.dark : c.plate, 'tassetL', rings, { seg: s.n(16), arc: [12, 168], ...o }, { color: c.trim, r: rim, both: true, ends: 'bottom' })
    rivets(s, every(rimLine(rings[1], { arc: [22, 158], seg: 12 }, 0.012), 4), 0.02, 'tassetL', c.trim, true)
  }
}

/** Hanging cloth: rows of points from `top` down, folded, its hem torn. `bones` from top to bottom. */
function drape(s: Smith, color: number, bones: readonly BoneId[], top: number, long: number, wide: (t: number) => number, z: (t: number, u: number) => number, folds: number, deep: number, torn: number, seed: number, trim?: number): void {
  const [nu, nv] = [s.n(40, 16), s.n(26, 10)]
  const rnd = makeRng(seed)
  const g = new THREE.PlaneGeometry(1, 1, nu, nv)
  const p = g.attributes.position
  const hem = Array.from({ length: nu + 1 }, (_, i) => (torn ? 1 - torn * (0.25 + 0.75 * rnd()) * (i % 2 ? 1 : 0.35) : 1))
  const at = (u: number, t: number, out: THREE.Vector3): THREE.Vector3 => {
    const fold = Math.sin(u * Math.PI * folds + seed) * deep * (0.25 + 0.75 * t) + Math.sin(u * Math.PI * folds * 2.3 + t * 3) * deep * 0.3 * t
    return out.set(u * wide(t), top - t * long, z(t, u) + fold)
  }
  const v = new THREE.Vector3()
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1
      const t = (j / nv) * (j > nv * 0.6 ? 1 - (1 - hem[i]) * ((j / nv - 0.6) / 0.4) : 1)
      at(u, t, v)
      p.setXYZ(j * (nu + 1) + i, v.x, v.y, v.z)
    }
  }
  g.computeVertexNormals()
  const bind = bones.length === 1 ? bones[0] : (_x: number, y: number): readonly [BoneId, BoneId, number] => {
    // each stretch of cloth hangs half from the bone above
    const at2 = Math.max(0, Math.min(bones.length - 1.001, ((top - y) / long) * bones.length - 0.5))
    const i = Math.floor(at2)
    return [bones[i], bones[Math.min(bones.length - 1, i + 1)], at2 - i]
  }
  s.add('cloth', g, bind, color, { shade: 0.35, grain: 1.2 })
  if (trim !== undefined) {
    for (const u of [-0.985, 0.985]) {
      const line = Array.from({ length: s.n(20, 8) }, (_, i, t = (i / (s.n(20, 8) - 1)) * 0.94) => at(u, t, new THREE.Vector3()))
      s.add('trim', tube(line, 0.022, 5), bind, trim)
    }
  }
}

const horn = (points: readonly THREE.Vector3[], r: number, s: Smith, ribs = 0): THREE.BufferGeometry =>
  tube(bent(points, s.n(22, 10)), (t) => r * (1 - t) ** 0.8 * (1 + (ribs ? 0.07 * Math.sin(t * ribs * TAU) : 0)) + 0.004, s.n(12, 7))

/** Two eyes behind a visor. */
const eyes = (s: Smith, x: number, y: number, z: number, wide: number, high: number, slant: number, color: number): void => {
  s.add('glow', put(new THREE.SphereGeometry(1, 10, 6), { at: [x, y, z], turn: [0, 0.25, slant], size: [wide, high, 0.02] }), 'head', color, { both: true, shade: 0 })
}

// ---- Tide: the Glacier Warden ----

function tide(s: Smith, f: Frame, b: Body, c: Colours): void {
  under(s, f, b, c, { stuff: 'trim', color: 0x8093a3 })
  boots(s, f, b, 'plate', c.plate, c.trim, 0.12)
  limbs(s, f, b, c, { keel: 0.035, rim: 0.02, knee: 'round' })
  cuirass(s, f, b, c, { keel: 0.08 }, 0.026)
  hips(s, f, b, c, 4, 0.98, 0.018)
  shoulder(s, f, c, 3, 0.5, 0.34, 0.04, 0.024)
  // a glacier has grown over each shoulder
  const spikes: readonly [number, number, number, number, number, number][] = [
    [0.1, 0.3, -0.02, 0.98, 0.17, -0.2], [0.32, 0.22, 0.1, 0.72, 0.15, -0.55], [0.3, 0.2, -0.22, 0.8, 0.14, -0.5], [-0.12, 0.3, -0.2, 0.7, 0.13, 0.02], [0.46, 0.02, -0.04, 0.55, 0.13, -0.95], [-0.05, 0.3, 0.2, 0.42, 0.11, -0.1], [0.42, 0.06, 0.24, 0.4, 0.1, -0.85],
  ]
  spikes.forEach(([x, y, z, l, r, lean], i) => s.add('accent', put(crystal(l, r, 40 + i), { at: [f.shX + x, f.shY + y, z], turn: [z * -0.7, 0, lean] }), 'pauldronL', c.accent, { both: true, shade: 0.45, grain: 0.8 }))
  // collar
  plate(s, 'plate', c.dark, 'chest', curved([{ y: f.neckY - 0.2, rx: 0.44, rz: 0.4 }, { y: f.neckY + 0.02, rx: 0.36, rz: 0.36 }, { y: f.neckY + 0.2, rx: 0.42, rz: 0.42 }], 6), { seg: s.n(22), arc: [28, 332] }, { color: c.trim, r: 0.02 })

  // a tall closed helm with a narrow face of cold light
  const y = f.neckY
  plate(s, 'plate', c.plate, 'head', curved([
    { y: y - 0.02, rx: 0.25, rz: 0.29, z: 0.03 }, { y: y + 0.2, rx: 0.27, rz: 0.33, z: 0.03 }, { y: y + 0.45, rx: 0.275, rz: 0.33, z: 0.01 }, { y: y + 0.66, rx: 0.21, rz: 0.25, z: -0.02 }, { y: y + 0.8, rx: 0.03, rz: 0.04, z: -0.05 },
  ], s.n(14, 8)), { seg: s.n(26), keel: 0.09 }, { color: c.trim, r: 0.018, ends: 'bottom' })
  s.add('cloth', put(new THREE.BoxGeometry(0.4, 0.075, 0.1), { at: [0, y + 0.4, 0.32] }), 'head', 0x020508)
  eyes(s, 0.095, y + 0.4, 0.375, 0.07, 0.02, 0.12, c.glow)
  s.add('trim', tube(rimLine({ y: y + 0.465, rx: 0.285, rz: 0.345, z: 0.015 }, { arc: [-100, 100], seg: s.n(24), keel: 0.09 }), 0.024, 6), 'head', c.trim)
  s.add('trim', tube([vec(0, y + 0.02, 0.41), vec(0, y + 0.2, 0.455), vec(0, y + 0.35, 0.455)], 0.022, 6), 'head', c.trim)
  for (let i = 0; i < 3; i++) for (const k of [0.09, 0.15]) s.add('cloth', put(new THREE.BoxGeometry(0.014, 0.09, 0.03), { at: [k, y + 0.12 + i * 0.001, 0.36 - k * 0.42] }), 'head', 0x020508, { both: true })
  // the crown: seven blades of ice, the middle one highest
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.42
    s.add('accent', put(crystal(0.92 - Math.abs(i) * 0.15, 0.085, 60 + i, 0.06), { at: [Math.sin(a) * 0.24, y + 0.5, 0.02 - Math.cos(a) * 0.17 * (i === 0 ? -0.2 : 1)], turn: [-0.28, 0, -a * 0.62], size: [1, 1, 0.62] }), 'head', c.accent, { shade: 0.3, grain: 0.7 })
  }
  // breastplate: a wave between two bands, a frozen heart
  s.add('accent', put(crystal(0.34, 0.12, 81, 0), { at: [0, f.shY - 0.56, b.deep * 1.2 + 0.06], turn: [0, 0.3, 0], size: [1, 1, 0.6] }), 'chest', c.accent, { shade: 0 })
  s.add('glow', put(new THREE.TorusGeometry(0.17, 0.014, 6, s.n(28)), { at: [0, f.shY - 0.4, b.deep * 1.2 + 0.1], turn: [-0.12, 0, 0] }), 'chest', c.glow)
  s.add('trim', put(new THREE.TorusGeometry(0.21, 0.028, 8, s.n(28)), { at: [0, f.shY - 0.4, b.deep * 1.2 + 0.08], turn: [-0.12, 0, 0] }), 'chest', c.trim)

  // a long coat split for walking, a heavy cape with frost on its hem
  drape(s, c.cloth, ['skirtF'], f.hipY + 0.02, 1.5, (t) => 0.2 + 0.06 * t, () => b.hip * 1.05, 3, 0.025, 0.03, 3, c.trim)
  drape(s, c.cloth, ['skirtB'], f.hipY + 0.02, 1.7, (t) => 0.42 + 0.2 * t, () => -b.hip * 1.0, 6, 0.05, 0.05, 7)
  drape(s, c.cloth, ['cape0', 'cape1', 'cape2', 'cape3'], f.capeY + 0.1, f.cape, (t) => 0.62 + 0.42 * t, (_t, u) => f.capeZ - 0.02 + u * u * 0.16, 7, 0.085, 0.07, 12, c.trim)
  for (const x of [0.52]) s.add('trim', put(new THREE.CylinderGeometry(0.1, 0.12, 0.05, s.n(16)), { at: [x, f.shY - 0.1, b.deep * 0.92], turn: [1.35, 0, 0] }), 'chest', c.trim, { both: true })

  // the glacier axe
  const wood = 0x2b3f50
  s.add('plate', tube([vec(0, -f.butt + 0.18, 0), vec(0, 0, 0), vec(0, f.tip - 0.75, 0)], 0.052, s.n(10, 6)), 'weapon', wood)
  for (const [y0, y1] of [[-0.32, 0.3], [-1.2, -0.65]] as const) s.add('cloth', tube(Array.from({ length: s.n(80, 30) }, (_, i, t = i / (s.n(80, 30) - 1)) => vec(Math.sin(t * 60) * 0.05, y0 + (y1 - y0) * t, Math.cos(t * 60) * 0.05)), 0.016, 5), 'weapon', c.lining)
  s.add('accent', put(crystal(0.42, 0.075, 90, 0), { at: [0, -f.butt + 0.36, 0], turn: [Math.PI, 0, 0] }), 'weapon', c.accent)
  for (const h of [-f.butt + 0.34, 0.95, 1.5, f.tip - 0.78]) s.add('trim', loft([{ y: h - 0.07, rx: 0.075, rz: 0.075 }, { y: h, rx: 0.1, rz: 0.1 }, { y: h + 0.07, rx: 0.075, rz: 0.075 }], { seg: s.n(12, 7) }), 'weapon', c.trim)
  s.add('accent', put(blade([{ y: 0, edge: 0.12, back: 0.12, thick: 0.05 }, { y: 0.2, edge: 0.17, back: 0.17, thick: 0.06 }, { y: 0.78, edge: 0.004, back: 0.004, thick: 0.004 }]), { at: [0, f.tip - 0.78, 0] }), 'weapon', c.accent, { shade: 0 })
  // its great bit: a crescent of ice in a steel frame
  const bit = blade([
    { y: -0.62, edge: 0.72, back: -0.68, thick: 0.01 }, { y: -0.45, edge: 0.84, back: -0.5, thick: 0.035 }, { y: -0.2, edge: 0.94, back: -0.12, thick: 0.06 }, { y: 0, edge: 0.97, back: 0, thick: 0.07 },
    { y: 0.22, edge: 0.95, back: -0.12, thick: 0.06 }, { y: 0.5, edge: 0.86, back: -0.48, thick: 0.035 }, { y: 0.74, edge: 0.7, back: -0.66, thick: 0.01 },
  ])
  s.add('accent', put(bit, { at: [0, 1.62, 0] }), 'weapon', c.accent, { shade: 0 })
  s.add('plate', put(blade([{ y: -0.2, edge: 0.46, back: 0.3, thick: 0.075, ridge: 0.1 }, { y: 0, edge: 0.56, back: 0.42, thick: 0.095, ridge: 0.1 }, { y: 0.22, edge: 0.46, back: 0.3, thick: 0.075, ridge: 0.1 }]), { at: [0, 1.62, 0] }), 'weapon', c.plate, { shade: 0 })
  for (let i = 0; i < 3; i++) s.add('accent', put(crystal(0.5 - i * 0.08, 0.085, 95 + i, 0), { at: [0, 1.5 + i * 0.15, -0.3], turn: [-1.75 + i * 0.22, 0, 0] }), 'weapon', c.accent, { shade: 0 })

  // the wall of a shield, before its left arm
  const [sx, sy, sz] = [f.shX, f.shY - f.upper - f.fore * 0.55, f.shZ + 0.36]
  const face = (inset: number, bulge: number): THREE.BufferGeometry => {
    const shape = new THREE.Shape()
    const w = 0.74 - inset
    shape.moveTo(-w, 0.98 - inset)
    shape.quadraticCurveTo(0, 1.3 - inset, w, 0.98 - inset)
    shape.lineTo(w * 1.02, -0.2)
    shape.quadraticCurveTo(w * 0.8, -1.05 + inset, 0, -1.5 + inset)
    shape.quadraticCurveTo(-w * 0.8, -1.05 + inset, -w * 1.02, -0.2)
    shape.closePath()
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: s.n(14, 6), steps: 1 })
    const p = g.attributes.position
    // bowed round the arm
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - (p.getX(i) / 0.74) ** 2 * 0.24 + bulge)
    g.computeVertexNormals()
    return put(g, { at: [sx, sy, sz] })
  }
  s.add('trim', face(0, 0), 'shield', c.trim, { shade: 0.2 })
  s.add('plate', face(0.075, 0.035), 'shield', c.dark, { shade: 0.2 })
  s.add('trim', put(tube([vec(0, -1.36, 0), vec(0, 0, 0.03), vec(0, 1.08, 0)], 0.032, 6), { at: [sx, sy, sz + 0.12] }), 'shield', c.trim)
  s.add('accent', put(crystal(0.85, 0.24, 100, 0.02), { at: [sx, sy - 0.2, sz + 0.08], size: [1, 1, 0.55] }), 'shield', c.accent, { shade: 0.2 })
  s.add('accent', put(crystal(0.7, 0.2, 101, 0.02), { at: [sx, sy - 0.16, sz + 0.08], turn: [Math.PI, 0, 0], size: [1, 1, 0.55] }), 'shield', c.accent, { shade: 0.2 })
  const rnd = makeRng(8)
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + (i / 8) * 1.8
    s.add('accent', put(crystal(0.2 + rnd() * 0.3, 0.07, 110 + i), { at: [sx + a * 0.7, sy + 1.05 - a * a * 0.12, sz - a * a * 0.2], turn: [0, 0, -a * 0.5] }), 'shield', c.accent)
  }
}

// ---- Stone: the Granite Juggernaut ----

function stone(s: Smith, f: Frame, b: Body, c: Colours): void {
  under(s, f, b, c, null)
  const d = s.n(8, 4)
  let seed = 200
  /** A split block; `both`: on each side, broken alike. */
  const rock = (bone: BoneId, w: number, h: number, dp: number, at: readonly [number, number, number], turn: readonly [number, number, number] = [0, 0, 0], color = c.plate, both = false, rough = 0.05): void => {
    s.add('plate', put(hewn(w, h, dp, seed++, d, rough), { at, turn }), bone, color, { both, grain: 1.7, shade: 0.35 })
  }
  const knee = f.hipY - f.thigh
  const ankle = knee - f.shin
  const elbow = f.shY - f.upper
  const wrist = elbow - f.fore
  // legs like gate posts
  rock('footL', 0.92, 0.5, 1.25, [f.hipX + 0.02, 0.24, 0.16], [0, 0, 0], c.dark, true)
  for (const x of [-0.24, 0.02, 0.27]) rock('footL', 0.3, 0.36, 0.42, [f.hipX + x, 0.17, 0.78 - Math.abs(x) * 0.25], [0, x * 0.5, 0], c.plate, true)
  rock('shinL', 0.8, 0.82, 0.86, [f.hipX + 0.02, ankle + f.shin * 0.42, 0], [0, 0.3, 0.03], c.plate, true)
  rock('shinL', 0.6, 0.56, 0.42, [f.hipX, knee - 0.02, 0.38], [-0.1, 0, 0.78], c.dark, true)
  rock('thighL', 0.88, 0.74, 0.94, [f.hipX + 0.05, knee + f.thigh * 0.52, 0], [0, 0.6, -0.05], c.plate, true)
  // the trunk: a waist of three courses, a chest of slabs, a hill on its back
  rock('pelvis', 1.5, 0.62, 1.2, [0, f.hipY + 0.02, 0], [0, 0, 0], c.dark)
  rock('belly', 1.62, 0.52, 1.34, [0, f.belly + 0.1, 0.03], [0, 0.1, 0.02])
  rock('chest', 2.05, 1.0, 1.5, [0, f.chest + 0.42, 0], [0.08, 0, 0], c.dark)
  rock('chest', 1.08, 0.78, 0.62, [0.52, f.chest + 0.5, 0.62], [-0.12, 0.2, 0.09], c.plate, true)
  rock('chest', 0.72, 0.42, 0.42, [0.36, f.chest - 0.02, 0.62], [0.2, 0.15, -0.1], c.plate, true)
  rock('chest', 2.3, 0.72, 1.3, [0, f.shY - 0.02, -0.18], [0.12, 0, 0])
  rock('chest', 1.35, 0.95, 0.85, [0.55, f.shY + 0.12, -0.62], [0.5, 0.2, -0.15], c.dark, true)
  rock('chest', 1.05, 1.15, 0.8, [0, f.shY + 0.2, -0.8], [0.35, 0, 0.05])
  // standing stones along the spine, as an old hill has them
  const stones: readonly [number, number, number, number, number][] = [[0, 0.72, -0.72, 1.15, 0.02], [0.46, 0.58, -0.82, 0.86, -0.22], [-0.5, 0.56, -0.78, 0.94, 0.2], [0.86, 0.42, -0.62, 0.58, -0.42], [-0.9, 0.4, -0.64, 0.62, 0.4]]
  for (const [x, y, z, h, lean] of stones) rock('chest', 0.36, h, 0.3, [x, f.shY + y + 0.12, z], [-0.42, x * 0.6, lean], c.plate, false, 0.035)
  // shoulders like two boulders
  rock('pauldronL', 1.35, 1.0, 1.4, [f.shX + 0.16, f.shY + 0.2, f.shZ], [0, 0.3, -0.24], c.plate, true, 0.06)
  rock('pauldronL', 1.0, 0.52, 1.12, [f.shX + 0.3, f.shY - 0.26, f.shZ], [0, 0.1, -0.12], c.dark, true)
  rock('pauldronL', 0.6, 0.62, 0.62, [f.shX + 0.3, f.shY + 0.68, f.shZ - 0.12], [0.2, 0.5, -0.4], c.dark, true)
  rock('upperL', 0.82, 0.82, 0.84, [f.shX, f.shY - f.upper * 0.6, f.shZ], [0, 0.4, 0], c.plate, true)
  rock('foreL', 0.76, 0.5, 0.8, [f.shX + 0.02, elbow - 0.02, f.shZ - 0.12], [0, 0.2, 0.5], c.dark, true)
  rock('foreL', 1.02, 1.05, 1.06, [f.shX + 0.04, wrist + f.fore * 0.38, f.shZ], [0, 0.35, 0.03], c.plate, true, 0.06)
  // iron hoops hold the forearms together
  for (const k of [0.18, 0.6]) {
    const line = rimLine({ y: wrist + f.fore * k, rx: 0.55, rz: 0.57, x: f.shX + 0.04, z: f.shZ }, { seg: s.n(28), square: 2.8 })
    s.add('accent', tube(line, 0.075, 6, true, 1.6), 'foreL', c.accent, { both: true })
    rivets(s, every(line, 10), 0.05, 'foreL', c.trim, true)
  }
  // fists
  const hy = wrist - 0.36
  rock('handL', 0.92, 0.8, 1.02, [f.shX, hy + 0.06, f.shZ], [0, 0, 0], c.dark, true)
  for (let i = 0; i < 4; i++) {
    const z = f.shZ + (i - 1.5) * 0.25
    rock('handL', 0.4, 0.34, 0.25, [f.shX + 0.3, hy - 0.3, z], [0, 0, 0.35], c.plate, true, 0.03)
    rock('handL', 0.36, 0.3, 0.24, [f.shX - 0.06, hy - 0.42, z], [0, 0, -0.1], c.plate, true, 0.03)
    rock('handL', 0.28, 0.36, 0.23, [f.shX - 0.34, hy - 0.18, z], [0, 0, -0.2], c.dark, true, 0.03)
  }
  rock('handL', 0.32, 0.34, 0.5, [f.shX - 0.3, hy + 0.12, f.shZ + 0.44], [0.4, -0.4, 0.2], c.plate, true, 0.03)

  // a small head between the shoulders: a brow like a lintel, light in the dark under it
  const [hy2, hz] = [f.neckY, f.neckZ]
  rock('head', 0.74, 0.66, 0.72, [0, hy2 + 0.22, hz + 0.06], [0.1, 0, 0], c.dark)
  rock('head', 0.86, 0.24, 0.5, [0, hy2 + 0.42, hz + 0.26], [0.22, 0, 0.02])
  rock('head', 0.62, 0.34, 0.42, [0, hy2 - 0.08, hz + 0.28], [-0.12, 0, 0])
  rock('head', 0.2, 0.3, 0.2, [0, hy2 + 0.2, hz + 0.44], [0.15, 0, 0])
  s.add('cloth', put(new THREE.BoxGeometry(0.56, 0.15, 0.1), { at: [0, hy2 + 0.24, hz + 0.37] }), 'head', 0x050403)
  eyes(s, 0.16, hy2 + 0.24, hz + 0.44, 0.075, 0.042, -0.18, c.glow)
  for (const [x, l, lean] of [[0.3, 0.42, -0.9], [0.18, 0.3, -0.35]] as const) rock('head', 0.17, l, 0.17, [x, hy2 + 0.56, hz + 0.02], [-0.4, 0, lean], c.plate, true, 0.03)
  // beard of roots
  const rnd = makeRng(77)
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.065
    s.add('cloth', tube(bent([vec(x, hy2 - 0.14, hz + 0.42), vec(x * 1.2, hy2 - 0.36, hz + 0.5), vec(x * 1.1 + (rnd() - 0.5) * 0.1, hy2 - 0.6 - rnd() * 0.25, hz + 0.46)], s.n(8, 5)), (t) => 0.036 * (1 - t) + 0.006, 5), 'head', 0x3a2c1a)
  }
  // iron: a chain across the chest, an oath stone on it, a belt with a great buckle
  const chain = bent([vec(-1.08, f.shY + 0.2, 0.42), vec(-0.6, f.shY - 0.2, 0.98), vec(0, f.shY - 0.52, 1.06), vec(0.6, f.shY - 0.2, 0.98), vec(1.08, f.shY + 0.2, 0.42)], s.n(23, 13))
  chain.forEach((p, i) => {
    const n = chain[Math.min(chain.length - 1, i + 1)].clone().sub(chain[Math.max(0, i - 1)]).normalize()
    const g = new THREE.TorusGeometry(0.085, 0.024, 6, s.n(12, 8)).scale(1, 1.25, 1)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(vec(0, 1, 0), i % 2 ? 0.4 : 1.8)))
    s.add('accent', g.translate(p.x, p.y, p.z), 'chest', c.accent)
  })
  rock('chest', 0.4, 0.5, 0.2, [0, f.shY - 0.74, 1.1], [0.05, 0, 0], c.dark, false, 0.02)
  s.add('glow', put(new THREE.TorusGeometry(0.11, 0.017, 5, 4), { at: [0, f.shY - 0.72, 1.21], turn: [0.05, 0, 0] }), 'chest', c.glow)
  s.add('glow', put(new THREE.BoxGeometry(0.02, 0.3, 0.02), { at: [0, f.shY - 0.74, 1.205] }), 'chest', c.glow)
  s.add('accent', loft([{ y: f.hipY + 0.12, rx: 0.84, rz: 0.7 }, { y: f.hipY + 0.36, rx: 0.86, rz: 0.72 }], { seg: s.n(30), square: 2.6, thick: 0.05 }), 'pelvis', c.accent)
  s.add('trim', put(new THREE.CylinderGeometry(0.27, 0.3, 0.1, 8), { at: [0, f.hipY + 0.24, 0.74], turn: [Math.PI / 2, 0, 0] }), 'pelvis', c.trim)
  drape(s, c.cloth, ['skirtF'], f.hipY + 0.12, 1.0, (t) => 0.4 - 0.06 * t, () => 0.72, 4, 0.04, 0.14, 21)
  drape(s, c.cloth, ['skirtB'], f.hipY + 0.12, 1.05, (t) => 0.62 - 0.06 * t, () => -0.68, 6, 0.05, 0.16, 25)
}

// ---- Flame: the Obsidian Warlord ----

function flame(s: Smith, f: Frame, b: Body, c: Colours): void {
  under(s, f, b, c, null)
  gauntlets(s, f, b, c)
  boots(s, f, b, 'plate', c.plate, c.trim, 0.2)
  limbs(s, f, b, c, { keel: 0.07, rim: 0.017, knee: 'spike' })
  cuirass(s, f, b, c, { keel: 0.13 }, 0.022)
  hips(s, f, b, c, 4, 0.92, 0.015, { keel: 0 })
  shoulder(s, f, c, 4, 0.56, 0.46, 0.08, 0.02)
  const shard = (l: number, w: number, thick: number): THREE.BufferGeometry =>
    blade([{ y: 0, edge: w * 0.75, back: w * 0.6, thick }, { y: l * 0.3, edge: w, back: w * 0.7, thick: thick * 1.1 }, { y: l * 0.72, edge: w * 0.5, back: w * 0.66, thick: thick * 0.7 }, { y: l, edge: -0.12 * w, back: w * 0.2, thick: 0.004 }])
  // blades of volcanic glass out of each shoulder
  const blades: readonly [number, number, number, number, number, number, number][] = [
    [0.12, 0.34, 0.02, 1.1, 0.17, -0.62, -0.05], [0.3, 0.24, -0.16, 0.92, 0.15, -0.95, -0.25], [-0.02, 0.38, -0.2, 0.86, 0.14, -0.3, -0.4], [0.42, 0.06, 0.06, 0.72, 0.13, -1.3, 0.1], [0.3, 0.2, 0.26, 0.6, 0.12, -0.95, 0.4],
  ]
  for (const [x, y, z, l, w, lean, pitch] of blades) s.add('accent', put(shard(l, w, 0.05), { at: [f.shX + x, f.shY + y, z], turn: [pitch, 0, lean] }), 'pauldronL', c.accent, { both: true, shade: 0 })
  // and down the forearms
  for (let i = 0; i < 3; i++) s.add('accent', put(shard(0.46 - i * 0.07, 0.085, 0.03), { at: [f.shX + b.fore * 1.5, f.shY - f.upper - 0.22 - i * 0.17, f.shZ - 0.06], turn: [0, 0, -0.55] }), 'foreL', c.accent, { both: true, shade: 0 })
  // a high collar
  plate(s, 'plate', c.dark, 'chest', curved([{ y: f.neckY - 0.22, rx: 0.5, rz: 0.42 }, { y: f.neckY + 0.05, rx: 0.42, rz: 0.42, z: -0.03 }, { y: f.neckY + 0.42, rx: 0.56, rz: 0.56, z: -0.1 }], 6), { seg: s.n(22), arc: [62, 298], keel: 0 }, { color: c.trim, r: 0.018 })

  // the helm: a low brow, a grated jaw, four horns
  const y = f.neckY
  plate(s, 'plate', c.plate, 'head', curved([
    { y: y + 0.28, rx: 0.3, rz: 0.36, z: 0.0 }, { y: y + 0.46, rx: 0.3, rz: 0.36, z: -0.01 }, { y: y + 0.62, rx: 0.22, rz: 0.28, z: -0.04 }, { y: y + 0.72, rx: 0.03, rz: 0.05, z: -0.07 },
  ], s.n(11, 7)), { seg: s.n(26), keel: 0.07 }, { color: c.trim, r: 0.022, ends: 'bottom' })
  // neck guard in three flared lames
  for (let i = 0; i < 3; i++) plate(s, 'plate', i % 2 ? c.plate : c.dark, 'head', [{ y: y + 0.12 - i * 0.13, rx: 0.4 + i * 0.07, rz: 0.42 + i * 0.07, z: -0.03 }, { y: y + 0.3 - i * 0.12, rx: 0.31 + i * 0.06, rz: 0.35 + i * 0.05, z: -0.01 }], { seg: s.n(20), arc: [58, 302] }, { color: c.trim, r: 0.014, ends: 'bottom' })
  // a demon's half mask with the forge behind it
  plate(s, 'plate', c.dark, 'head', curved([{ y: y - 0.06, rx: 0.13, rz: 0.27, z: 0.08 }, { y: y + 0.08, rx: 0.2, rz: 0.31, z: 0.06 }, { y: y + 0.2, rx: 0.24, rz: 0.32, z: 0.03 }], 6), { seg: s.n(18), arc: [-85, 85], keel: 0.05 }, { color: c.trim, r: 0.014 })
  s.add('cloth', put(new THREE.BoxGeometry(0.44, 0.1, 0.16), { at: [0, y + 0.24, 0.24] }), 'head', 0x070202)
  eyes(s, 0.105, y + 0.245, 0.335, 0.075, 0.028, 0.32, c.glow)
  for (let i = -2; i <= 2; i++) {
    const [mx, mz] = [i * 0.05, 0.41 - Math.abs(i) * 0.026]
    s.add('glow', put(new THREE.BoxGeometry(0.02, 0.1, 0.02), { at: [mx, y + 0.06, mz] }), 'head', c.glow)
  }
  s.add('accent', horn([vec(0.22, y + 0.46, 0.14), vec(0.5, y + 0.56, 0.24), vec(0.74, y + 0.92, 0.2), vec(0.62, y + 1.4, 0.04)], 0.1, s, 9), 'head', c.accent, { both: true, shade: 0 })
  s.add('accent', horn([vec(0.12, y + 0.58, 0.16), vec(0.22, y + 0.78, 0.26), vec(0.27, y + 1.02, 0.2)], 0.055, s, 5), 'head', c.accent, { both: true, shade: 0 })
  s.add('trim', loft([{ y: 0, rx: 0.12, rz: 0.12 }, { y: 0.07, rx: 0.115, rz: 0.115 }], { seg: s.n(14), thick: 0.02 }).applyMatrix4(new THREE.Matrix4().makeRotationZ(-1.25)).translate(0.25, y + 0.48, 0.15), 'head', c.trim, { both: true })

  // the furnace in its chest, behind three bars
  const cz = b.deep * 1.16 + 0.1
  s.add('trim', put(new THREE.TorusGeometry(0.21, 0.035, 8, s.n(30)), { at: [0, f.shY - 0.42, cz + 0.04], turn: [-0.08, 0, 0] }), 'chest', c.trim)
  s.add('glow', put(new THREE.CircleGeometry(0.2, s.n(24)), { at: [0, f.shY - 0.42, cz + 0.035], turn: [-0.08, 0, 0] }), 'chest', 0xd8420c)
  for (const x of [-0.1, 0, 0.1]) s.add('plate', put(new THREE.CylinderGeometry(0.022, 0.022, 0.4, 7), { at: [x, f.shY - 0.42, cz + 0.055], turn: [-0.08, 0, 0] }), 'chest', c.dark)

  drape(s, c.cloth, ['skirtF'], f.hipY + 0.02, 1.35, (t) => 0.24 + 0.02 * t, () => b.hip * 1.06, 3, 0.03, 0.12, 5)
  drape(s, c.cloth, ['skirtB'], f.hipY + 0.02, 1.5, (t) => 0.45 + 0.12 * t, () => -b.hip * 1.0, 6, 0.05, 0.16, 9)
  drape(s, c.cloth, ['cape0', 'cape1', 'cape2', 'cape3'], f.capeY + 0.1, f.cape, (t) => 0.66 + 0.5 * t, (_t, u) => f.capeZ - 0.02 + u * u * 0.18, 8, 0.1, 0.26, 14)
  // a mantle of dark fur over the cape's top
  const rnd = makeRng(14)
  for (let i = 0; i < s.n(90, 36); i++) {
    const a = rnd() * 2 - 1
    const p = vec(a * 0.68, f.capeY + 0.16 - a * a * 0.1 + rnd() * 0.08, f.capeZ + a * a * 0.2 + rnd() * 0.12)
    s.add('cloth', put(new THREE.ConeGeometry(0.05, 0.3 + rnd() * 0.16, 4).translate(0, -0.14, 0), { at: [p.x, p.y, p.z], turn: [0.35 + rnd() * 0.5, 0, a * 0.7 + (rnd() - 0.5) * 0.5] }), 'cape0', 0x1d1614)
  }

  // the black cleaver: as long as a man is high, twice, chipped along its edge, the forge still in its fuller
  const L = f.tip
  const rows = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12
    const chip = i > 0 && i < 11 ? (i % 2 ? 0.035 : 0) : 0
    return { y: 0.5 + t * (L - 0.95), edge: 0.23 + 0.1 * t - chip, back: 0.17 + 0.03 * Math.sin(t * 9), thick: 0.06 - 0.018 * t, ridge: -0.02 }
  })
  rows.push({ y: L - 0.12, edge: 0.12, back: 0.13, thick: 0.03, ridge: 0 }, { y: L, edge: -0.1, back: 0.12, thick: 0.004, ridge: 0 })
  s.add('accent', blade(rows), 'weapon', c.accent, { shade: 0 })
  for (const x of [-1, 1]) s.add('glow', put(new THREE.BoxGeometry(0.012, L - 1.5, 0.028), { at: [x * 0.052, 0.4 + L / 2 - 0.2, -0.02] }), 'weapon', c.glow)
  s.add('plate', put(blade([{ y: -0.46, edge: 0.05, back: 0.1, thick: 0.02 }, { y: -0.2, edge: 0.1, back: 0.09, thick: 0.06 }, { y: 0, edge: 0.13, back: 0.1, thick: 0.08 }, { y: 0.2, edge: 0.1, back: 0.09, thick: 0.06 }, { y: 0.46, edge: 0.05, back: 0.1, thick: 0.02 }]), { at: [0, 0.42, 0], turn: [Math.PI / 2, 0, 0] }), 'weapon', c.plate, { shade: 0 })
  s.add('trim', put(new THREE.SphereGeometry(0.1, s.n(12), s.n(8)), { at: [0, 0.42, 0] }), 'weapon', c.trim)
  s.add('cloth', tube([vec(0, 0.36, 0), vec(0, -f.butt + 0.12, 0)], 0.052, s.n(10, 6)), 'weapon', 0x2a0d0b)
  s.add('trim', tube(Array.from({ length: s.n(90, 36) }, (_, i, t = i / (s.n(90, 36) - 1)) => vec(Math.sin(t * 52) * 0.055, 0.34 - t * 0.92, Math.cos(t * 52) * 0.055)), 0.012, 4), 'weapon', c.trim)
  s.add('trim', loft(curved([{ y: -f.butt - 0.02, rx: 0.02, rz: 0.02 }, { y: -f.butt + 0.06, rx: 0.1, rz: 0.1 }, { y: -f.butt + 0.16, rx: 0.07, rz: 0.07 }], 6), { seg: 8, capBottom: true }), 'weapon', c.trim)
}

/** Clawed gauntlets (Flame). */
function gauntlets(s: Smith, f: Frame, b: Body, c: Colours): void {
  const k = b.fist
  const [hx, hy, hz] = [f.shX, f.shY - f.upper - f.fore - 0.2 * Math.sqrt(k), f.shZ]
  s.add('cloth', put(hewn(0.22 * k, 0.28 * k, 0.42 * k, 5, 4, 0.02), { at: [hx + 0.07 * k, hy + 0.05 * k, hz] }), 'handL', c.under, { both: true })
  for (const z of [-0.165, -0.055, 0.055, 0.165]) {
    const n = s.n(9, 6)
    const arc = Array.from({ length: n }, (_, j, a = -0.35 + (j / (n - 1)) * 4.1) => vec(hx + Math.cos(a) * 0.14 * k, hy - Math.sin(a) * 0.14 * k, hz + z * k))
    s.add('accent', tube(arc, (t) => (0.066 * (1 - t) ** 0.5 + 0.006) * k, s.n(8, 5)), 'handL', c.accent, { both: true, shade: 0 })
    s.add('trim', put(new THREE.ConeGeometry(0.04 * k, 0.15 * k, 6), { at: [hx + 0.2 * k, hy + 0.03 * k, hz + z * k], turn: [0, 0, -1.2] }), 'handL', c.trim, { both: true })
  }
  s.add('accent', tube(bent([vec(hx + 0.02 * k, hy + 0.12 * k, hz + 0.2 * k), vec(hx - 0.1 * k, hy + 0.08 * k, hz + 0.21 * k), vec(hx - 0.15 * k, hy - 0.06 * k, hz + 0.12 * k)], s.n(7, 5)), (t) => 0.058 * k * (1 - 0.75 * t), s.n(8, 5)), 'handL', c.accent, { both: true })
  s.add('plate', loft([{ y: hy, rx: 0.13 * k, rz: 0.26 * k, x: hx + 0.05 * k, z: hz }, { y: hy + 0.2, rx: 0.17 * k, rz: 0.21 * k, x: hx + 0.02 * k, z: hz }, { y: hy + 0.3, rx: b.fore * 1.2, rz: b.fore * 1.2, x: hx, z: hz }], { arc: [-10, 190], seg: s.n(12), thick: 0.03 }), 'handL', c.plate, { both: true })
}

// ---- Gale: the Tempest Master ----

function gale(s: Smith, f: Frame, b: Body, c: Colours): void {
  under(s, f, b, c, { stuff: 'accent', color: 0x4d5a6b })
  boots(s, f, b, 'plate', c.plate, c.trim, 0.28)
  limbs(s, f, b, c, { keel: 0.03, flutes: [14, 0.008], rim: 0.015, knee: 'wing' })
  cuirass(s, f, b, c, { keel: 0.05 }, 0.02)
  hips(s, f, b, c, 3, 0.62, 0.014, { flutes: [10, 0.01] })
  shoulder(s, f, c, 2, 0.35, 0.24, 0.0, 0.018)
  // wings folded on the shoulders: fans of long blades like feathers
  for (let i = 0; i < 7; i++) {
    const l = 1.16 - i * 0.11
    const feather = blade([{ y: 0, edge: 0.05, back: 0.05, thick: 0.014 }, { y: l * 0.4, edge: 0.095, back: 0.075, thick: 0.018 }, { y: l * 0.85, edge: 0.05, back: 0.1, thick: 0.01 }, { y: l, edge: -0.05, back: 0.1, thick: 0.003 }])
    s.add(i % 2 ? 'plate' : 'accent', put(feather, { at: [f.shX + 0.16 + i * 0.012, f.shY + 0.26 - i * 0.05, -0.02 - i * 0.02], turn: [-0.72 - i * 0.2, 0.32, -0.56 - i * 0.06] }), 'pauldronL', i % 2 ? c.plate : c.accent, { both: true, shade: 0 })
  }
  s.add('trim', put(new THREE.TorusGeometry(0.13, 0.03, 8, s.n(20)), { at: [f.shX + 0.3, f.shY + 0.2, 0.06], turn: [0, 1.1, 0] }), 'pauldronL', c.trim, { both: true })

  // the helm: smooth, faceless but for two slits, with a long swept crest
  const y = f.neckY
  plate(s, 'accent', c.accent, 'head', curved([
    { y: y - 0.06, rx: 0.12, rz: 0.2, z: 0.1 }, { y: y + 0.08, rx: 0.2, rz: 0.28, z: 0.05 }, { y: y + 0.32, rx: 0.235, rz: 0.29, z: 0.02 }, { y: y + 0.52, rx: 0.2, rz: 0.25, z: -0.02 }, { y: y + 0.66, rx: 0.03, rz: 0.05, z: -0.06 },
  ], s.n(14, 8)), { seg: s.n(26), keel: 0.035 }, null)
  for (const g of [0.1]) {
    s.add('cloth', put(new THREE.SphereGeometry(1, 12, 8), { at: [g, y + 0.3, 0.292], turn: [0, 0.35, 0.22], size: [0.082, 0.026, 0.02] }), 'head', 0x05070a, { both: true })
  }
  eyes(s, 0.1, y + 0.3, 0.303, 0.062, 0.014, 0.22, c.glow)
  // painted marks under the eyes
  s.add('trim', tube(bent([vec(0.17, y + 0.24, 0.262), vec(0.12, y + 0.14, 0.3), vec(0.06, y + 0.04, 0.3)], 8), (t) => 0.014 * (1 - t) + 0.002, 5), 'head', c.trim, { both: true })
  s.add('trim', tube(rimLine({ y: y + 0.42, rx: 0.236, rz: 0.29, z: 0.01 }, { seg: s.n(30), keel: 0.035 }), 0.022, 6, true), 'head', c.trim)
  s.add('trim', put(blade([{ y: 0, edge: 0.02, back: 0.02, thick: 0.07 }, { y: 0.16, edge: 0.025, back: 0.02, thick: 0.05 }, { y: 0.46, edge: 0.0, back: 0.01, thick: 0.003 }]), { at: [0, y + 0.42, 0.33], turn: [-0.2, 0, 0] }), 'head', c.trim)
  for (const [x, l, lean] of [[0.1, 0.62, -0.5], [0.16, 0.46, -0.85]] as const) s.add('trim', put(blade([{ y: 0, edge: 0.04, back: 0.03, thick: 0.014 }, { y: l * 0.5, edge: 0.055, back: 0.03, thick: 0.014 }, { y: l, edge: -0.02, back: 0.035, thick: 0.003 }]), { at: [x, y + 0.44, 0.24], turn: [-0.55, 0, lean] }), 'head', c.trim, { both: true })
  // the crest: white hair streaming from the crown
  for (let i = 0; i < s.n(26, 12); i++) {
    const r = makeRng(300 + i)
    const x = (r() - 0.5) * 0.26
    s.add('cloth', tube(bent([vec(x * 0.5, y + 0.6, -0.08), vec(x, y + 0.78 + r() * 0.1, -0.34), vec(x * 1.6, y + 0.4 + r() * 0.2, -0.74), vec(x * 2.2, y - 0.3 - r() * 0.4, -0.82 - r() * 0.16)], s.n(12, 7)), (t) => 0.034 * (1 - t) ** 0.6 + 0.004, 5, false, 0.6), 'head', i % 4 ? 0xe9eef2 : 0xaebfcf)
  }
  s.add('trim', put(loft([{ y: 0, rx: 0.1, rz: 0.1 }, { y: 0.14, rx: 0.075, rz: 0.075 }], { seg: s.n(14), thick: 0.02 }), { at: [0, y + 0.6, -0.1], turn: [-1.0, 0, 0] }), 'head', c.trim)

  // behind it the storm drums on their ring
  const R = 1.18
  const [hy, hz] = [f.chest + 0.98, -0.78]
  s.add('trim', new THREE.TorusGeometry(R, 0.045, 8, s.n(72, 36)).translate(0, hy, hz), 'halo', c.trim)
  s.add('plate', new THREE.TorusGeometry(R - 0.12, 0.02, 6, s.n(72, 36)).translate(0, hy, hz), 'halo', c.dark)
  s.add('glow', new THREE.TorusGeometry(R - 0.06, 0.011, 5, s.n(72, 36)).translate(0, hy, hz + 0.01), 'halo', c.glow)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU
    const [x, yy] = [Math.sin(a) * R, hy + Math.cos(a) * R]
    const drum = (g: THREE.BufferGeometry): THREE.BufferGeometry => put(g, { at: [x, yy, hz], turn: [Math.PI / 2, 0, 0] })
    s.add('plate', drum(new THREE.CylinderGeometry(0.2, 0.2, 0.22, s.n(20)).scale(1, 1, 1)), 'halo', 0x27486c)
    s.add('trim', put(new THREE.TorusGeometry(0.2, 0.026, 6, s.n(22)), { at: [x, yy, hz + 0.11] }), 'halo', c.trim)
    s.add('trim', put(new THREE.TorusGeometry(0.2, 0.026, 6, s.n(22)), { at: [x, yy, hz - 0.11] }), 'halo', c.trim)
    s.add('accent', put(new THREE.CircleGeometry(0.19, s.n(20)), { at: [x, yy, hz + 0.116] }), 'halo', c.accent)
    // three commas turning about each other
    for (let k = 0; k < 3; k++) s.add('glow', put(new THREE.TorusGeometry(0.075, 0.013, 4, 8, 1.4), { at: [x, yy, hz + 0.122], turn: [0, 0, (k / 3) * TAU + a] }), 'halo', c.glow)
    const m = ((i + 1) / 8) * TAU
    s.add('trim', put(blade([{ y: 0, edge: 0.05, back: 0.05, thick: 0.02 }, { y: 0.1, edge: 0.08, back: 0.08, thick: 0.025 }, { y: 0.4, edge: 0.003, back: 0.003, thick: 0.003 }]), { at: [Math.sin(m) * R, hy + Math.cos(m) * R, hz], turn: [0, 0, -m] }), 'halo', c.trim)
  }
  s.add('plate', tube([vec(0, f.chest + 0.4, -b.deep * 0.9), vec(0, hy - 0.4, hz), vec(0, hy - R, hz)], 0.05, 7), 'halo', c.dark)
  s.add('plate', tube([vec(-R, hy, hz), vec(0, hy - 0.2, -b.deep * 0.95), vec(R, hy, hz)], 0.036, 7), 'halo', c.dark)

  // robes and two long sashes that never hang still
  drape(s, c.cloth, ['skirtF'], f.hipY, 1.75, (t) => 0.2 + 0.05 * t, () => b.hip * 1.08, 3, 0.03, 0.05, 31, c.trim)
  drape(s, c.lining, ['skirtB'], f.hipY, 1.95, (t) => 0.4 + 0.3 * t, () => -b.hip * 1.0, 7, 0.06, 0.06, 33)
  drape(s, c.lining, ['skirtF'], f.hipY, 1.25, (t) => 0.34 + 0.06 * t, () => b.hip * 1.0, 5, 0.03, 0.04, 35)
  for (const side of [-1, 1]) {
    const n = s.n(34, 16)
    const g = new THREE.PlaneGeometry(1, 1, 3, n)
    const p = g.attributes.position
    for (let j = 0; j <= n; j++) {
      const t = j / n
      for (let i = 0; i <= 3; i++) {
        const u = i / 3 - 0.5
        p.setXYZ(j * 4 + i, side * (0.34 + 0.3 * t) + u * (0.34 - 0.12 * t), f.capeY - t * f.cape * 1.05, f.capeZ - 0.06 - 0.12 * Math.sin(t * 9 + side) * t + Math.sin(i * 2) * 0.03)
      }
    }
    g.computeVertexNormals()
    const cape: readonly BoneId[] = ['cape0', 'cape1', 'cape2', 'cape3']
    s.add('cloth', g, (_x, yy) => {
      const at = Math.max(0, Math.min(2.999, ((f.capeY - yy) / f.cape) * 4 - 0.5))
      return [cape[Math.floor(at)], cape[Math.floor(at) + 1], at % 1]
    }, side > 0 ? c.lining : c.cloth, { shade: 0.2 })
  }
  // beads across the chest
  const beads = bent([vec(-0.34, f.shY + 0.08, 0.24), vec(-0.24, f.shY - 0.3, b.deep * 1.24), vec(0, f.shY - 0.52, b.deep * 1.32 + 0.05), vec(0.24, f.shY - 0.3, b.deep * 1.24), vec(0.34, f.shY + 0.08, 0.24)], s.n(23, 13))
  rivets(s, beads, 0.045, 'chest', 0x2f5d86, false, 'accent')

  // the ringed staff
  s.add('plate', tube([vec(0, -f.butt + 0.1, 0), vec(0, f.tip - 0.9, 0)], 0.042, s.n(10, 6)), 'weapon', 0x3b4a5c)
  for (const h of [-f.butt + 0.12, -0.5, 0.45, f.tip - 0.92]) s.add('trim', loft([{ y: h - 0.08, rx: 0.055, rz: 0.055 }, { y: h, rx: 0.08, rz: 0.08 }, { y: h + 0.08, rx: 0.055, rz: 0.055 }], { seg: s.n(12, 7) }), 'weapon', c.trim)
  s.add('trim', put(new THREE.ConeGeometry(0.055, 0.24, 8), { at: [0, -f.butt + 0.1, 0], turn: [Math.PI, 0, 0] }), 'weapon', c.trim)
  const head = f.tip - 0.42
  s.add('trim', put(new THREE.TorusGeometry(0.34, 0.036, 8, s.n(36, 18)).scale(1, 1.15, 1), { at: [0, head, 0], turn: [0, Math.PI / 2, 0] }), 'weapon', c.trim)
  s.add('glow', put(new THREE.OctahedronGeometry(0.1, 1).scale(1, 1.6, 1), { at: [0, head, 0] }), 'weapon', c.glow)
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) s.add('trim', put(new THREE.TorusGeometry(0.085, 0.015, 5, s.n(14, 8)), { at: [0, head - 0.16 + i * 0.16, side * (0.36 - Math.abs(i - 1) * 0.04)], turn: [0, 0.3 * i, 0] }), 'weapon', c.trim)
  for (const side of [-1, 1]) s.add('accent', put(blade([{ y: 0, edge: 0.1, back: 0.06, thick: 0.025 }, { y: 0.3, edge: 0.13, back: 0.02, thick: 0.02 }, { y: 0.66, edge: -0.1, back: 0.14, thick: 0.003 }]), { at: [0, head + 0.08, side * 0.36], turn: [side > 0 ? 0.55 : -0.55, side > 0 ? 0 : Math.PI, 0] }), 'weapon', 0xdfe8ee, { shade: 0 })
}

const MAKERS: Readonly<Record<FactionId, (s: Smith, f: Frame, b: Body, c: Colours) => void>> = { tide, stone, flame, gale }

/** A champion that can be put into a scene: `root` stands on the ground at its feet and looks along +z. */
export class SiegeBossModel {
  readonly faction: FactionId
  readonly root = new THREE.Group()
  readonly rig: BossRig
  readonly glow: BossGlow
  readonly triangles: number
  private readonly bones: THREE.Bone[]
  private readonly skeleton: THREE.Skeleton
  private readonly meshes: THREE.SkinnedMesh[] = []
  private readonly look: ReturnType<typeof bossMaterials>

  constructor(faction: FactionId, detail: BossDetail = 'high') {
    this.faction = faction
    this.root.name = `siege-boss-${faction}`
    this.rig = new BossRig(faction)
    this.look = bossMaterials(faction)
    this.glow = this.look.glow
    // the bones lie side by side: the rig already says where each of them is in the boss's own frame
    this.bones = this.rig.rest.map((p, i) => {
      const b = new THREE.Bone()
      b.name = BONES[i]
      b.position.copy(p)
      b.updateMatrixWorld(true)
      return b
    })
    this.root.add(...this.bones)
    this.skeleton = new THREE.Skeleton(this.bones, this.rig.rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)))
    const s = new Smith(FINE[detail])
    MAKERS[faction](s, FRAMES[faction], BODY[faction], COLOURS[faction])
    let count = 0
    for (const stuff of STUFFS) {
      const g = s.finish(stuff)
      if (!g) continue
      count += g.attributes.position.count / 3
      const m = new THREE.SkinnedMesh(g, this.look.of[stuff])
      m.name = `siege-boss-${stuff}`
      m.castShadow = stuff !== 'glow'
      m.receiveShadow = stuff !== 'glow'
      m.bind(this.skeleton, new THREE.Matrix4())
      // it is as big as this whatever its pose; three would measure every vertex
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.6, 0), 6)
      m.boundingBox = new THREE.Box3(new THREE.Vector3(-6, -1, -6), new THREE.Vector3(6, 9, 6))
      this.meshes.push(m)
      this.root.add(m)
    }
    this.triangles = count
  }

  /** Puts it where the fight has it, in the pose of the moment. */
  pose(dt: number, x: number, ground: number, z: number, yaw: number, v: RigView): void {
    this.root.position.set(x, ground + v.y, z)
    this.root.rotation.y = yaw
    this.rig.update(dt, v)
    this.bones.forEach((b, i) => {
      b.position.copy(this.rig.pos[i])
      b.quaternion.copy(this.rig.rot[i])
    })
    this.glow.uTime.value = this.rig.time
  }

  /** 0..1: how much of it has crumbled. */
  crumble(k: number): void {
    this.glow.uGone.value = k
    for (const m of this.meshes) {
      m.castShadow = k < 0.5 && !m.name.endsWith('glow')
      m.visible = k < 1
    }
  }

  /** A bone's place in the world (after `pose`). `y` metres along the bone's own up. */
  at(bone: BoneId, y: number, out: THREE.Vector3): THREE.Vector3 {
    const i = BONES.indexOf(bone)
    return out.set(0, y, 0).applyQuaternion(this.rig.rot[i]).add(this.rig.pos[i])
      .applyAxisAngle(UP, this.root.rotation.y).add(this.root.position)
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const m of this.meshes) m.geometry.dispose()
    this.skeleton.dispose()
    this.look.dispose()
  }
}

const UP = new THREE.Vector3(0, 1, 0)
