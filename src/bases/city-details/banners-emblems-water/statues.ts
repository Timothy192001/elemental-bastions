// The guardians: hooded, robed keepers carved from the faction's stone, each at its own task, on inscribed pedestals.
// Stone's Holder rests on a great maul, Flame's Bearer lifts a lit cresset, Gale's Watcher weighs the wind in an open
// hand, Tide's Pourer lets a bowl run over. Figures are sculpted (sculpt.ts) at a natural height of 1.8 m, then enlarged.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { PolyCollider } from '../../walker/collide.ts'
import { copies, landmark, openKit, type Kit, type Landmark, type ThemeInput } from './kit.ts'
import { ellipsoid, limb, roundBox, sculpt, smax, smin, type Solid, type V3 } from './sculpt.ts'
import { Parts, emblemGeometry, hewn, inscription, loft, plan, pose, rod, tube, turned, type Finish } from './shapes.ts'
import { themeRng, type Detail, type Placement } from './theme.ts'

export interface GuardianOptions {
  /** Where they stand, looking along their yaw; one at the origin when left out. */
  placements?: readonly Placement[]
}

export interface GuardianStatue extends Landmark {
  readonly colliders: readonly PolyCollider[]
}

export const GUARDIAN = {
  names: { stone: 'The Holder', flame: 'The Bearer', gale: 'The Watcher', tide: 'The Pourer' },
  /** the pedestal's height, and how much larger than life the figure is */
  pedestal: 1.3,
  enlarged: 1.5,
  /** the pedestal's reach from its middle to a side (m) */
  reach: 0.98,
} as const

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

export interface Arm {
  shoulder: V3
  elbow: V3
  wrist: V3
}

interface Figure {
  /** right, left (the figure looks along +z, so its right is -x) */
  arms: readonly [Arm, Arm]
  hands: readonly [Hand, Hand]
  /** how far the wind pulls the hems (m) */
  sway: V3
  /** folds round the skirt, how deep */
  folds: number
  depth: number
  head: { nod: number; turn: number }
}

type Hand =
  | { grip: V3; along: V3; radius: number }
  | { palm: V3; fingers: V3; up: V3 }

export const FIGURES: Readonly<Record<FactionId, Figure>> = {
  stone: {
    arms: [
      { shoulder: [-0.2, 1.43, 0.02], elbow: [-0.33, 1.2, 0.18], wrist: [-0.075, 1.09, 0.32] },
      { shoulder: [0.2, 1.43, 0.02], elbow: [0.29, 1.17, 0.19], wrist: [0.075, 0.97, 0.32] },
    ],
    hands: [{ grip: [0, 1.08, 0.365], along: [0, 1, 0], radius: 0.024 }, { grip: [0, 0.965, 0.365], along: [0, 1, 0], radius: 0.024 }],
    sway: [0, 0, 0], folds: 9, depth: 0.05, head: { nod: 0.14, turn: 0 },
  },
  flame: {
    arms: [
      { shoulder: [-0.2, 1.44, 0.02], elbow: [-0.42, 1.36, 0.19], wrist: [-0.4, 1.6, 0.29] },
      { shoulder: [0.2, 1.43, 0.02], elbow: [0.37, 1.2, 0.02], wrist: [0.335, 1.06, 0.23] },
    ],
    hands: [{ grip: [-0.4, 1.665, 0.335], along: [0, 1, 0], radius: 0.02 }, { grip: [0.325, 1.02, 0.29], along: [0, 1, 0], radius: 0.019 }],
    sway: [0.02, 0, -0.05], folds: 12, depth: 0.044, head: { nod: 0, turn: -0.3 },
  },
  gale: {
    arms: [
      { shoulder: [-0.195, 1.44, 0.02], elbow: [-0.38, 1.24, 0.12], wrist: [-0.43, 1.35, 0.35] },
      { shoulder: [0.195, 1.44, 0.02], elbow: [0.38, 1.21, 0.04], wrist: [0.37, 1.24, 0.29] },
    ],
    hands: [{ palm: [-0.435, 1.375, 0.41], fingers: [-0.05, 0.16, 0.98], up: [0.1, 0.98, -0.14] }, { grip: [0.365, 1.255, 0.35], along: [0, 1, 0], radius: 0.017 }],
    sway: [0.15, 0, -0.13], folds: 11, depth: 0.052, head: { nod: -0.05, turn: -0.35 },
  },
  tide: {
    arms: [
      { shoulder: [-0.195, 1.43, 0.02], elbow: [-0.32, 1.17, 0.07], wrist: [-0.185, 1.13, 0.28] },
      { shoulder: [0.195, 1.43, 0.02], elbow: [0.32, 1.17, 0.07], wrist: [0.185, 1.13, 0.28] },
    ],
    hands: [{ palm: [-0.145, 1.12, 0.335], fingers: [0.62, -0.1, 0.78], up: [0.45, 0.85, 0.1] }, { palm: [0.145, 1.12, 0.335], fingers: [-0.62, -0.1, 0.78], up: [-0.45, 0.85, 0.1] }],
    sway: [0.03, 0, -0.03], folds: 10, depth: 0.044, head: { nod: 0.24, turn: 0 },
  },
}

/** Where the skirt ends and the chest begins. */
const WAIST = 1.06

/** The robes, the mantle, the hood and the sleeves. */
function bodySolid(faction: FactionId, fig: Figure): Solid {
  const { sway, folds, depth } = fig
  const sleeve = fig.arms.map((a) => {
    const along = unit(sub(a.wrist, a.elbow))
    return { ...a, along, under: plus(a.elbow, [0, -0.035, 0]), cuff: plus(a.wrist, [0, -0.085, 0]), mouth: plus(plus(a.wrist, along, 0.05), [0, -0.055, 0]) }
  })
  return (x, y, z) => {
    const t = Math.max(0, (WAIST - y) / WAIST)
    const px = x - sway[0] * t * t
    const pz = z - sway[2] * t * t
    const theta = Math.atan2(px, pz)
    const front = Math.abs(theta)
    const flat = Math.hypot(px / 1.06, pz / 0.86)
    const swing = theta * folds + 1.3 * Math.sin(theta * 2 + t * 2.2) + t * 0.8
    const pleat = (1 - Math.abs(Math.sin(swing / 2 + 0.6)) * 2) * depth * Math.min(1, t * 1.6 + 0.12)
    // Under-robe, a panel hanging down its front.
    const r = 0.158 + 0.155 * Math.pow(t, 0.85)
    let panel = Math.min(1, Math.max(0, (0.098 - Math.abs(px)) / 0.014)) * (pz > 0 ? 1 : 0)
    panel *= Math.min(1, Math.max(0, (y - 0.2) / 0.012))
    let d = (flat - r + 0.012 - pleat * (1 - panel) * 0.55 - panel * 0.024) * 0.84
    d = smax(d, y - 1.12, 0.05)
    // Over-robe, open in front, its hem short of the ground; at the back the cloak lies over it.
    const cloak = Math.min(1, Math.max(0, (front - 1.75) / 0.16))
    const gap = 0.34 + 0.42 * t
    let over = (flat - r - 0.026 - pleat - cloak * (0.03 + 0.05 * t)) * 0.84
    over = smax(over, (gap - front) * (0.12 + r * 0.8), 0.025)
    over = smax(over, 0.13 - 0.07 * cloak + 0.03 * Math.cos(theta * 2) - y, 0.02)
    over = smax(over, y - 1.12, 0.05)
    d = Math.min(d, over)
    d = Math.max(d, -y)

    if (y > 0.92) {
      // Chest, with its crossed lapels.
      let chest = ellipsoid(x, y - 1.28, z + 0.005, 0.188, 0.3, 0.132)
      if (z > 0) {
        const fall = 1.5 - y
        const lap = Math.min(Math.abs(x - 0.09 + fall * 0.36), Math.abs(x + 0.09 - fall * 0.36))
        chest -= 0.013 * Math.max(0, 1 - lap / 0.032)
      }
      d = smin(d, chest, 0.04)
      // Sash: two turns of cloth and a knot.
      const waist = Math.hypot(x / 1.08, z / 0.86)
      const sash = Math.hypot(Math.max(0, Math.abs(waist - 0.168) - 0.012), Math.max(0, Math.abs(y - 1.075 + 0.02 * Math.cos(theta)) - 0.032)) - 0.012 + 0.006 * Math.abs(Math.sin(y * 95))
      d = Math.min(d, sash)
      d = Math.min(d, ellipsoid(x - 0.06, y - 1.06, z - 0.155, 0.036, 0.042, 0.03))
    }
    // The sash's two ends.
    if (y < 1.1 && y > 0.5 && z > 0) {
      const lie = (r + 0.05) * 0.86
      d = Math.min(d, roundBox(x - 0.045 - t * 0.05, y - 0.86, pz - lie + 0.03, 0.03, 0.2, 0.05, 0.012), roundBox(x - 0.105 - t * 0.09, y - 0.91, pz - lie + 0.052, 0.028, 0.15, 0.05, 0.012))
    }

    if (y > 0.9) {
      for (const a of sleeve) {
        if (x * a.shoulder[0] < -0.02 && faction !== 'stone') continue
        let arm = limb(x, y, z, a.shoulder, a.elbow, 0.074, 0.062)
        arm = smin(arm, limb(x, y, z, a.elbow, a.wrist, 0.06, 0.05), 0.03)
        // The sleeve hangs from the forearm and widens to its mouth.
        arm = smin(arm, limb(x, y, z, a.under, a.cuff, 0.05, 0.08), 0.05)
        const q: V3 = [x - a.elbow[0], y - a.elbow[1], z - a.elbow[2]]
        const run = dot(q, a.along)
        arm -= 0.012 * Math.sin(run * 44 + y * 26) * Math.min(1, Math.max(0, 1.4 - Math.abs(run) * 7))
        arm = smax(arm, run - Math.hypot(...sub(a.wrist, a.elbow)) - 0.012, 0.014)
        arm = smax(arm, 0.066 - Math.hypot(x - a.mouth[0], y - a.mouth[1], z - a.mouth[2]), 0.01)
        d = smin(d, arm, 0.035)
      }
      // The mantle over the shoulders: feathers for Gale, scales for Tide, laid plates for Stone, a ragged edge for Flame.
      const ma = Math.atan2(x, z)
      const down = 1.57 - y
      const edge = { stone: 0.33, flame: 0.36 + 0.035 * Math.abs(Math.sin(ma * 4.5)), gale: 0.37, tide: 0.34 }[faction] - (Math.abs(x) / 0.3) * 0.05
      const k = Math.min(1, Math.max(0, down / 0.37))
      const wide = 0.085 + 0.2 * Math.pow(k, 0.62)
      let relief = 0
      if (faction === 'gale' || faction === 'tide') {
        const row = down / 0.092
        const n = Math.floor(row)
        const lobe = Math.abs(Math.sin(ma * 5 + (n % 2) * 1.5708))
        relief = 0.02 * (row - n) * (0.35 + 0.65 * lobe)
      } else if (faction === 'stone') relief = 0.02 * ((down / 0.115) % 1)
      else relief = 0.009 * Math.sin(ma * 9)
      let mantle = (Math.hypot(x / 1.02, z / 0.76) - wide - relief) * 0.72
      mantle = smax(mantle, down - edge, 0.02)
      mantle = smax(mantle, -down - 0.02, 0.03)
      d = Math.min(d, mantle)
      if (faction === 'stone') {
        const ax = Math.abs(x)
        for (let i = 0; i < 2; i++) {
          const plate = ellipsoid(ax - 0.2 - i * 0.035, y - 1.4 + i * 0.055, z - 0.01, 0.12, 0.115, 0.14)
          d = Math.min(d, smax(plate, 1.41 - i * 0.055 - y, 0.012))
        }
      }
    }

    if (y > 1.42) {
      const { nod, turn } = fig.head
      const ct = Math.cos(turn)
      const st = Math.sin(turn)
      const hx = x * ct - z * st
      const hz0 = x * st + z * ct
      const hy = y - 1.56
      const hh = hy * Math.cos(nod) + hz0 * Math.sin(nod)
      const hz = hz0 * Math.cos(nod) - hy * Math.sin(nod)
      let hood = ellipsoid(hx, hh - 0.115, hz + 0.012, 0.128, 0.168, 0.148)
      hood = smin(hood, limb(hx, hh, hz, [0, 0.22, -0.07], [0, -0.02, -0.15], 0.05, 0.075), 0.07)
      hood = smin(hood, ellipsoid(hx, hh + 0.02, hz + 0.01, 0.13, 0.06, 0.125), 0.05)
      hood -= 0.006 * Math.sin(hz * 46 + hh * 16) * Math.min(1, Math.max(0, -hz * 14 + 0.4))
      hood = smax(hood, -ellipsoid(hx, hh - 0.1, hz - 0.115, 0.09, 0.135 , 0.16), 0.016)
      d = smin(d, hood, 0.02)
    }
    return d
  }
}

/** The face in the hood: brow, eyes closed in shadow, nose, mouth, chin. */
function faceSolid(fig: Figure): Solid {
  const { nod, turn } = fig.head
  const ct = Math.cos(turn)
  const st = Math.sin(turn)
  return (x, y, z) => {
    const hx = x * ct - z * st
    const hz0 = x * st + z * ct
    const hy = y - 1.56
    const h = hy * Math.cos(nod) + hz0 * Math.sin(nod)
    const f = hz0 * Math.cos(nod) - hy * Math.sin(nod)
    const ax = Math.abs(hx)
    let d = ellipsoid(hx, h - 0.115, f + 0.012, 0.072, 0.105, 0.088)
    d = smin(d, ellipsoid(hx, h - 0.045, f - 0.018, 0.05, 0.042, 0.054), 0.04)
    d = smin(d, limb(ax, h, f, [0.008, 0.128, 0.076], [0.052, 0.13, 0.052], 0.011, 0.009), 0.016)
    d = smax(d, -ellipsoid(ax - 0.03, h - 0.106, f - 0.085, 0.019, 0.011, 0.016), 0.012)
    d = smin(d, ellipsoid(ax - 0.03, h - 0.105, f - 0.057, 0.017, 0.0115, 0.013), 0.005)
    d = smin(d, limb(hx, h, f, [0, 0.12, 0.074], [0, 0.079, 0.094], 0.0075, 0.0115), 0.009)
    d = smin(d, ellipsoid(ax - 0.045, h - 0.077, f - 0.045, 0.02, 0.016, 0.02), 0.022)
    d = smin(d, ellipsoid(hx, h - 0.057, f - 0.069, 0.021, 0.0055, 0.011), 0.005)
    d = smin(d, ellipsoid(hx, h - 0.0465, f - 0.067, 0.018, 0.0065, 0.011), 0.005)
    return smin(d, limb(hx, h, f, [0, 0.02, -0.01], [0, -0.1, -0.03], 0.046, 0.052), 0.02)
  }
}

/** A hand closed round a shaft, or lying open. */
function handSolid(hand: Hand, wrist: V3, side: number): { solid: Solid; middle: V3 } {
  const bones: { a: V3; b: V3; ra: number; rb: number }[] = []
  const bone = (a: V3, b: V3, ra: number, rb: number): void => { bones.push({ a, b, ra, rb }) }
  let middle: V3
  if ('grip' in hand) {
    middle = hand.grip
    const back = sub(wrist, hand.grip)
    const n = unit(plus(back, hand.along, -dot(back, hand.along)))
    const b0 = cross(hand.along, n)
    const b = [b0[0] * side, b0[1] * side, b0[2] * side] as V3
    const at = (angle: number, r: number, along: number): V3 => plus(plus(plus(hand.grip, n, Math.cos(angle) * r), b, Math.sin(angle) * r), hand.along, along)
    const r = hand.radius + 0.0105
    for (let i = 0; i < 4; i++) {
      const y = 0.033 - i * 0.022
      bone(wrist, at(-0.25, r + 0.014, y), 0.021, 0.0135)
      const reach = [2.5, 2.7, 2.6, 2.3][i]
      let from = at(-0.25, r + 0.014, y)
      for (let s = 1; s <= 3; s++) {
        const to = at(-0.25 + ((reach + 0.4) * s) / 3, r + 0.002, y)
        bone(from, to, 0.013 - s * 0.0008, 0.0122 - s * 0.0008)
        from = to
      }
    }
    bone(plus(wrist, n, -0.01), at(-1.1, r + 0.006, 0.045), 0.019, 0.0145)
    bone(at(-1.1, r + 0.006, 0.045), at(-2.3, r + 0.003, 0.05), 0.0145, 0.0115)
  } else {
    middle = hand.palm
    const f = unit(hand.fingers)
    const up = unit(plus(hand.up, f, -dot(hand.up, f)))
    const across = cross(f, up)
    for (let i = 0; i < 4; i++) {
      const s = (i - 1.5) * 0.0215
      const knuckle = plus(plus(hand.palm, across, s), f, 0.035 - Math.abs(i - 1.3) * 0.004)
      bone(plus(wrist, across, s * 0.5), knuckle, 0.019, 0.0125)
      const len = [0.07, 0.08, 0.075, 0.058][side > 0 ? 3 - i : i]
      const mid = plus(plus(knuckle, f, len * 0.5), up, 0.006)
      bone(knuckle, mid, 0.0125, 0.011)
      bone(mid, plus(plus(mid, f, len * 0.42), up, 0.022), 0.011, 0.0092)
    }
    const thumb = plus(plus(hand.palm, across, -side * 0.045), f, -0.005)
    bone(wrist, thumb, 0.019, 0.0145)
    bone(thumb, plus(plus(plus(thumb, f, 0.035), up, 0.02), across, -side * 0.018), 0.014, 0.0105)
  }
  const solid: Solid = (x, y, z) => {
    let d = 1
    for (const k of bones) d = smin(d, limb(x, y, z, k.a, k.b, k.ra, k.rb), 0.007)
    return d
  }
  return { solid, middle }
}

/** What each guardian holds, in the figure's own space. */
function tools(faction: FactionId, detail: Detail, parts: Parts, stone: Finish, metal: Finish, iron: Finish, glow: Finish, at: THREE.Matrix4, kit: Kit): void {
  const rng = themeRng(kit.theme, 'guardian-tools')
  const add = (g: THREE.BufferGeometry, f: Finish, p?: THREE.Matrix4): void => { parts.add(g, f, p ? at.clone().multiply(p) : at) }
  if (faction === 'stone') {
    const z = 0.365
    add(rod([0, 0.2, z], [0, 1.2, z], 0.023, 0.021, 8), iron)
    add(turned([[0.024, 1.18], [0.04, 1.2], [0.046, 1.235], [0.032, 1.27], [0.001, 1.285]], 10), metal, pose({ z }))
    for (const y of [0.42, 0.62, 0.82]) add(turned([[0.022, y], [0.032, y + 0.012], [0.032, y + 0.028], [0.022, y + 0.04]], 8), metal, pose({ z }))
    add(hewn(rng, 0.19, 0.125, 0.115, detail === 'low' ? 0.05 : 0.034), stone, pose({ y: 0.13, z: z + 0.005 }))
    for (const x of [-0.105, 0.105]) add(loft(plan(4, 0.12), [[0.108, -0.02], [0.122, -0.012], [0.122, 0.012], [0.108, 0.02]], true), metal, pose({ x, y: 0.13, z: z + 0.005, rz: Math.PI / 2 }))
    add(emblemGeometry('stone', 0.07, 0.02, false), metal, pose({ y: 0.13, z: z + 0.108 }))
  } else if (faction === 'flame') {
    const [x, z] = [-0.4, 0.335]
    add(rod([x, 1.42, z], [x, 1.86, z], 0.017, 0.021, 8), iron)
    add(turned([[0.001, 1.36], [0.02, 1.4], [0.026, 1.43], [0.016, 1.46]], 8), metal, pose({ x, z }))
    add(turned([[0.022, 1.84], [0.045, 1.86], [0.03, 1.885], [0.075, 1.92], [0.115, 1.985], [0.122, 2.03], [0.108, 2.03], [0.09, 1.98], [0.001, 1.95]], 14), metal, pose({ x, z }))
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const c = Math.sin(a)
      const s = Math.cos(a)
      add(tube([[x + c * 0.11, 1.98, z + s * 0.11], [x + c * 0.145, 2.05, z + s * 0.145], [x + c * 0.115, 2.14, z + s * 0.115]], 0.0085, 5, 4), iron)
    }
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      const q = i === 0 ? 0 : 0.055
      add(new THREE.IcosahedronGeometry(0.038, 0), glow, pose({ x: x + Math.sin(a) * q, y: 2.0, z: z + Math.cos(a) * q, rx: a, rz: a * 2 }))
    }
    // The sword, point down.
    const [sx, sz] = [0.325, 0.29]
    add(rod([sx, 0.92, sz], [sx, 1.1, sz], 0.016, 0.016, 8), iron)
    add(turned([[0.001, 1.1], [0.026, 1.105], [0.03, 1.13], [0.02, 1.15], [0.001, 1.157]], 10), metal, pose({ x: sx, z: sz }))
    add(tube([[sx - 0.12, 0.945, sz], [sx - 0.06, 0.92, sz], [sx, 0.912, sz], [sx + 0.06, 0.92, sz], [sx + 0.12, 0.945, sz]], 0.014, 8, 6), metal)
    const edge: [number, number][] = [[-0.036, 0], [0, 0.011], [0.036, 0], [0, -0.011]]
    add(loft(edge, [[0.02, 0.0], [0.72, 0.1], [0.9, 0.5], [1, 0.91]]), iron, pose({ x: sx, z: sz }))
  } else if (faction === 'gale') {
    const [x, z] = [0.365, 0.35]
    add(rod([x, 0, z], [x, 2.02, z], 0.018, 0.015, 8), iron)
    for (const y of [0.05, 0.95, 1.55, 1.98]) add(turned([[0.016, y - 0.03], [0.028, y - 0.015], [0.022, y], [0.028, y + 0.015], [0.016, y + 0.03]], 8), metal, pose({ x, z }))
    // The staff's head: an open ring that a kite hangs in.
    const ring: [number, number, number][] = Array.from({ length: 9 }, (_, i) => {
      const a = -Math.PI / 2 + 0.42 + (i / 8) * (Math.PI * 2 - 0.84)
      return [x + Math.cos(a) * 0.155, 2.16 + Math.sin(a) * 0.155, z]
    })
    add(tube(ring, 0.014, 28, 6), metal)
    add(emblemGeometry('gale', 0.115, 0.018, false), metal, pose({ x, y: 2.16, z: z - 0.009 }))
    // A coil of wind over the open hand.
    const coil: [number, number, number][] = Array.from({ length: 15 }, (_, i) => {
      const a = i * 0.95
      const r = 0.022 + i * 0.0062
      return [-0.44 + Math.cos(a) * r, 1.42 + i * 0.0155, 0.445 + Math.sin(a) * r]
    })
    add(tube(coil, 0.0085, 56, 5), glow)
  } else {
    add(turned([[0.03, 1.115], [0.06, 1.12], [0.115, 1.145], [0.16, 1.195], [0.172, 1.235], [0.158, 1.238], [0.145, 1.21]], detail === 'low' ? 24 : 40, { n: 8, amp: 0.035 }), metal, pose({ z: 0.375 }))
    add(turned([[0.028, 1.085], [0.036, 1.095], [0.032, 1.12]], 10), metal, pose({ z: 0.375 }))
  }
}

/** A robed keeper with everything carried, standing at `at`. */
function figure(kit: Kit, parts: Parts, at: THREE.Matrix4, stone: Finish, metal: Finish, iron: Finish, glow: Finish): void {
  const { faction, detail } = kit.theme
  const fig = FIGURES[faction]
  const cell = kit.level.body
  parts.add(sculpt(bodySolid(faction, fig), { min: [-0.56, -0.06, -0.52], max: [0.56, 1.94, 0.46] }, cell), stone, at)
  const fine = detail === 'low' ? 0.019 : detail === 'medium' ? 0.0125 : 0.0075
  parts.add(sculpt(faceSolid(fig), { min: [-0.12, 1.5, -0.03], max: [0.12, 1.8, 0.17] }, fine, 0.35), stone, at)
  fig.hands.forEach((h, i) => {
    const { solid, middle: m } = handSolid(h, fig.arms[i].wrist, i === 0 ? -1 : 1)
    parts.add(sculpt(solid, { min: [m[0] - 0.13, m[1] - 0.12, m[2] - 0.14], max: [m[0] + 0.13, m[1] + 0.12, m[2] + 0.14] }, fine, 0.3), stone, at)
  })
  tools(faction, detail, parts, stone, metal, iron, glow, at, kit)
}

function pedestal(kit: Kit, parts: Parts, stone: Finish, dark: Finish, metal: Finish, glow: Finish): void {
  const { faction } = kit.theme
  const rng = themeRng(kit.theme, 'pedestal')
  const sides = { stone: 4, flame: 6, gale: 8, tide: 8 }[faction]
  const shape = plan(sides, 0.07)
  const top = GUARDIAN.pedestal
  parts.add(loft(shape, [[0.98, 0], [0.98, 0.13], [0.95, 0.16], [0.9, 0.16], [0.9, 0.25], [0.87, 0.28], [0.82, 0.31]]), dark)
  parts.add(loft(shape, [[0.8, 0.3], [0.8, 1.0], [0.82, 1.03], [0.86, 1.05], [0.92, 1.1], [0.92, 1.2], [0.88, top - 0.04], [0.8, top]]), stone)
  const half = 0.8 * Math.tan(Math.PI / sides)
  for (let i = 0; i < sides; i++) {
    const turn = new THREE.Matrix4().makeRotationY((i / sides) * Math.PI * 2)
    const on = (x: number, y: number, z = 0.8): THREE.Matrix4 => turn.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z))
    // A raised frame round each face.
    const w = half * 0.84
    for (const [a, b] of [[[-w, 0.39], [w, 0.39]], [[w, 0.39], [w, 0.95]], [[w, 0.95], [-w, 0.95]], [[-w, 0.95], [-w, 0.39]]] as const) {
      parts.add(rod([a[0], a[1], 0], [b[0], b[1], 0], 0.022, 0.022, 4), stone, on(0, 0))
    }
    if (i === 0) {
      parts.add(emblemGeometry(faction, Math.min(0.25, w * 0.86), 0.035, kit.theme.detail !== 'low'), metal, on(0, 0.67))
    } else {
      const size = Math.min(0.17, w * 0.42)
      const n = Math.max(2, Math.floor((w * 1.75) / size))
      for (const y of kit.theme.detail === 'low' ? [0.67] : [0.79, 0.55]) parts.add(inscription(faction, rng, n, size, 0.018), glow, on(0, y))
    }
  }
  if (faction === 'tide') {
    // The shell that catches what the bowl spills.
    parts.add(turned([[0.03, 0.98], [0.1, 1.0], [0.21, 1.08], [0.25, 1.17], [0.225, 1.175], [0.19, 1.11]], 45, { n: 9, amp: 0.03 }), metal, { z: 0.98 })
    parts.add(tube([[0, 1.0, 0.98], [0, 0.92, 0.9], [0, 0.9, 0.78]], 0.035, 6, 6), metal)
  }
}

function guardianGeometry(kit: Kit): THREE.BufferGeometry {
  const p = kit.theme.palette
  const stone: Finish = { color: p.stone, rough: 0.86, grain: 0.3 }
  const block: Finish = { color: p.stone, rough: 0.9, grain: 1 }
  const dark: Finish = { color: p.stoneDark, rough: 0.94, grain: 1 }
  const metal: Finish = { color: p.metal, rough: 0.36, metal: 0.9, grain: 0.08 }
  const iron: Finish = { color: p.metalDark, rough: 0.46, metal: 0.8, grain: 0.12 }
  const glow: Finish = { color: p.glow, rough: 0.6, glow: 0.55, grain: 0.1 }
  const parts = new Parts()
  pedestal(kit, parts, block, dark, metal, { ...glow, glow: 0.22 })
  figure(kit, parts, pose({ y: GUARDIAN.pedestal - 0.01, z: -0.06, s: GUARDIAN.enlarged }), stone, metal, iron, { ...glow, glow: kit.theme.faction === 'flame' ? 1.6 : 0.5 })
  return parts.build()
}

/** The Pourer's water: what lies in the bowl and the shell, and what runs from one to the other. */
function pourings(): { pool: THREE.BufferGeometry; fall: THREE.BufferGeometry } {
  const s = GUARDIAN.enlarged
  const y0 = GUARDIAN.pedestal - 0.01
  const disc = (r: number): THREE.BufferGeometry => {
    const g = new THREE.CircleGeometry(r, 16)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    g.setAttribute('aFlow', new THREE.Float32BufferAttribute(Array.from({ length: pos.count }, (_, i) => [pos.getX(i) * 2, pos.getZ(i) * 2, 0]).flat(), 3))
    return g
  }
  const bowl = disc(0.15 * s).translate(0, y0 + 1.222 * s, -0.06 + 0.375 * s)
  const shell = disc(0.22).translate(0, 1.14, 0.98)
  const parts = [bowl, shell]
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (const g of parts) {
    const base = pos.length / 3
    pos.push(...g.attributes.position.array)
    uv.push(...g.attributes.aFlow.array)
    index.push(...Array.from(g.index!.array, (i) => i + base))
    g.dispose()
  }
  const pool = new THREE.BufferGeometry()
  pool.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  pool.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  pool.setAttribute('aFlow', new THREE.Float32BufferAttribute(uv, 3))
  pool.setIndex(index)
  const from: V3 = [0, y0 + 1.228 * s, -0.06 + 0.562 * s]
  return { pool, fall: fallSheet(from, [0, 1.13, 0.98], 0.13, 0.09, 12) }
}

/** Water dropping from a lip: a curved sheet, `wide` at the top and `narrow` at the foot. `aFlow`: across, down (m), share. */
export function fallSheet(from: V3, to: V3, wide: number, narrow: number, rows: number, bow = 0.35): THREE.BufferGeometry {
  const pos: number[] = []
  const normal: number[] = []
  const flow: number[] = []
  const index: number[] = []
  const out = new THREE.Vector3(to[0] - from[0], 0, to[2] - from[2])
  const reach = out.length()
  if (reach > 1e-5) out.divideScalar(reach)
  else out.set(0, 0, 1)
  const cols = 4
  const seed = from[0] * 3.1 + from[2] * 1.7
  for (let j = 0; j <= rows; j++) {
    const t = j / rows
    const along = reach * Math.sqrt(t)
    const y = from[1] + (to[1] - from[1]) * t
    const w = wide + (narrow - wide) * Math.sqrt(t)
    for (let i = 0; i <= cols; i++) {
      const u = i / cols - 0.5
      const belly = along - Math.abs(u) * 2 * Math.abs(u) * 2 * w * bow
      pos.push(from[0] + out.x * belly + out.z * u * w, y, from[2] + out.z * belly - out.x * u * w)
      const n = new THREE.Vector3(out.x + out.z * u * 1.6, 0.25 * (1 - t), out.z - out.x * u * 1.6).normalize()
      normal.push(n.x, n.y, n.z)
      flow.push(seed + u * w * 3, (from[1] - to[1]) * t, t)
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i
    const b = a + cols + 1
    index.push(a, b, b + 1, a, b + 1, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3))
  g.setIndex(index)
  return g
}

/** The faction's guardian on its pedestal, as many as there are placements. */
export function createGuardianStatue(input: ThemeInput, options: GuardianOptions = {}): GuardianStatue {
  const { kit, shared } = openKit(input)
  const { faction } = kit.theme
  const at = options.placements ?? [{ x: 0, z: 0 }]
  const object = new THREE.Group()
  object.name = `eb-guardian-${faction}`
  if (at.length > 0) {
    const body = copies(kit.shared('guardian', () => guardianGeometry(kit)), kit.solid, at)
    body.name = 'guardian'
    body.castShadow = true
    body.receiveShadow = true
    object.add(body)
    if (faction === 'tide') {
      const water = pourings()
      object.add(copies(kit.own(water.pool), kit.water('pool'), at), copies(kit.own(water.fall), kit.water('fall'), at))
    } else if (faction === 'flame') {
      const s = GUARDIAN.enlarged
      const g = kit.own(new THREE.PlaneGeometry(1, 1, 1, 6))
      const lit = at.flatMap((p): Placement[] => {
        const k = p.scale ?? 1
        const c = Math.cos(p.yaw ?? 0)
        const n = Math.sin(p.yaw ?? 0)
        const lx = -0.4 * s * k
        const lz = (0.335 * s - 0.06) * k
        const spot = { x: p.x + lx * c + lz * n, y: (p.y ?? 0) + (GUARDIAN.pedestal + 1.97 * s) * k, z: p.z - lx * n + lz * c, scale: k }
        return [spot, { ...spot, x: spot.x + 0.03 }]
      })
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(lit.flatMap((_, i) => [(i * 0.37) % 1, i % 2 ? 0.34 : 0.42, i % 2 ? 0.55 : 0.8, i % 2 ? 0.1 : -0.05])), 4))
      const fire = copies(g, kit.fire, lit, 1)
      fire.name = 'fire'
      object.add(fire)
    }
  }
  const outline = plan({ stone: 4, flame: 6, gale: 8, tide: 8 }[faction], 0)
  const colliders = at.map((p): PolyCollider => {
    const s = (p.scale ?? 1) * GUARDIAN.reach
    const c = Math.cos(p.yaw ?? 0)
    const n = Math.sin(p.yaw ?? 0)
    return { kind: 'poly', points: outline.map(([x, z]) => [p.x + (x * c + z * n) * s, p.z + (z * c - x * n) * s] as const) }
  })
  return { colliders, ...landmark(object, kit, shared) }
}
