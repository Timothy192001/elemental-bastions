// The four elemental turrets. Each is a fixed foot, a head that turns about its own upright, and a core that moves in
// it. The head looks along +z; everything is in metres at tier 4 and a third larger at tier 5.
import type { FactionId } from '../../core/index.ts'
import type { Make } from './masonry.ts'
import { Shape } from './shape.ts'

/** Height of the pivot over the floor, high enough to shoot over the merlons. */
export const TURRET_PIVOT = 2.35
/** Where the core sits in the head, and how it turns: about its own axis, in radians a second. */
export const TURRET_CORE: Readonly<Record<FactionId, Readonly<{ y: number; z: number; spin: number; axis: 'y' | 'z'; bob: number }>>> = {
  stone: { y: 1.5, z: -1.3, spin: 0.25, axis: 'y', bob: 0.07 },
  flame: { y: 1.62, z: -0.75, spin: 0.35, axis: 'y', bob: 0 },
  gale: { y: 0.6, z: 0.5, spin: 3.4, axis: 'z', bob: 0 },
  tide: { y: 0.75, z: 0.5, spin: 0.7, axis: 'z', bob: 0.05 },
}
/** The point shots leave from, in the head. */
export const TURRET_MUZZLE: Readonly<Record<FactionId, Readonly<{ y: number; z: number }>>> = {
  stone: { y: 2.6, z: 0.6 }, flame: { y: 1.05, z: 2.6 }, gale: { y: 1, z: 2.3 }, tide: { y: 1.2, z: 3 },
}

const BRASS = [2.3, 1.75, 0.95] as const

export function turretFoot(m: Make): Shape {
  const s = new Shape()
  s.footShade = false
  s.use('ashlar')
  s.turned([[1.5, 0], [1.5, 0.34], [1.36, 0.42]], 8, 0, 0, { capTop: true })
  s.use('masonry')
  s.turned([[1.18, 0.4], [1.02, TURRET_PIVOT - 0.5]], 8)
  s.use('ashlar')
  s.turned([[1.02, TURRET_PIVOT - 0.5], [1.26, TURRET_PIVOT - 0.36], [1.26, TURRET_PIVOT - 0.16]], 8, 0, 0, { capTop: true })
  s.use('iron')
  s.turned([[1.08, TURRET_PIVOT - 0.17], [1.08, TURRET_PIVOT - 0.02]], 16, 0, 0, { capTop: true })
  if (m.fine) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    s.box(Math.sin(a) * 1.17, TURRET_PIVOT - 0.17, Math.cos(a) * 1.17, 0.12, 0.1, 0.12)
  }
  return s
}

export function turretHead(m: Make): Shape {
  const s = new Shape()
  s.footShade = false
  const n = m.fine ? 14 : 9
  s.use('iron')
  s.turned([[0.96, 0], [0.96, 0.12], [0.7, 0.2]], n, 0, 0, { capTop: true })
  if (m.faction === 'stone') {
    // A timber hurler: two trestles, a throwing arm drawn back, a caged counterweight before it.
    for (const x of [-0.72, 0.72]) {
      s.use('log', 0.95)
      s.pole([x, 0.1, -0.9], [x, 1.75, 0.15], 0.15, 0.13, 7)
      s.pole([x, 0.1, 0.95], [x, 1.75, 0.15], 0.15, 0.13, 7)
      s.use('plank')
      s.box(x, 0.1, 0, 0.3, 0.26, 2.5, 0.03)
      s.use('iron')
      s.box(x, 1.5, 0.15, 0.4, 0.42, 0.42, 0.05)
    }
    s.pole([-0.95, 1.7, 0.15], [0.95, 1.7, 0.15], 0.11, 0.11, 8)
    s.use('log')
    s.pole([0, 0.95, -1.35], [0, 2.15, 0.85], 0.15, 0.2, 7)
    s.use('masonry')
    s.box(0, 0.95, 0.95, 0.9, 1, 0.75, 0.08)
    s.use('iron')
    for (const y of [1.05, 1.7]) s.box(0, y, 0.95, 0.98, 0.12, 0.83, 0.02)
    s.turned([[0.12, 0.72], [0.42, 0.86], [0.56, 1.1], [0.5, 1.1], [0.36, 0.94]], 9, 0, -1.3)
  } else if (m.faction === 'flame') {
    s.use('iron', 0.9)
    for (const x of [-0.78, 0.78]) s.box(x, 0.1, 0, 0.2, 0.95, 1.1, 0.05)
    // The hopper its coals are fed from.
    s.turned([[0.3, 1.2], [0.36, 1.4], [0.52, 1.66], [0.58, 1.66], [0.5, 1.56]], 8, 0, -0.75)
    // A squat iron cannon, ringed, its breech a grated furnace.
    s.at(0, 0.8, 0, 0, () => {
      s.use('iron')
      s.turned([[0.2, -1.35], [0.6, -1.2], [0.68, -0.8], [0.62, -0.3], [0.5, 0.3], [0.42, 1.7], [0.44, 2.1], [0.58, 2.4], [0.58, 2.55], [0.38, 2.55], [0.3, 1.9]], n)
      s.use('iron', BRASS)
      for (const y of [-0.35, 0.5, 1.4, 2.1]) s.turned([[0.4, y], [0.66 - y * 0.06, y + 0.02], [0.66 - y * 0.06, y + 0.16], [0.4, y + 0.18]], n)
      s.use('core', 2.2)
      s.turned([[0.34, 1.98], [0, 2.02]], n)
      s.turned([[0.695, -0.72], [0.66, -0.42]], n)
    }, Math.PI / 2 - 0.16)
  } else if (m.faction === 'gale') {
    s.use('iron', BRASS)
    for (const x of [-0.95, 0.95]) {
      s.pole([x * 0.8, 0.1, 0], [x, 0.6, 0.4], 0.09, 0.08, 7)
      s.pole([x, 0.6, 0.4], [x * 0.75, 1.3, 0.5], 0.08, 0.06, 7)
    }
    // A long flared horn, open at both ends so the wind goes through it.
    s.at(0, 0.62, 0, 0, () => {
      s.use('iron', BRASS)
      s.turned([[0.62, -1.7], [0.36, -1.35], [0.28, -0.6], [0.34, 0.2], [0.5, 1.1], [0.84, 1.8], [1.18, 2.15], [1.14, 2.2], [0.78, 1.8], [0.44, 1.1], [0.28, 0.2], [0.24, -0.6], [0.32, -1.35], [0.56, -1.7]], n + 2)
      s.use('plank', 1.1)
      for (const y of [-0.9, 0.1]) s.turned([[0.3, y], [0.42, y + 0.05], [0.42, y + 0.2], [0.3, y + 0.25]], n)
    }, Math.PI / 2 - 0.1)
  } else {
    s.use('iron', [1.5, 1.75, 1.9])
    for (const x of [-1, 1]) {
      // Two sprung horns hold the lance.
      const bow = [[0.35, 0.1, -0.5], [0.95, 0.5, 0.1], [1.15, 0.9, 0.9], [0.8, 1.05, 1.7], [0.3, 1.0, 2.1]] as const
      for (let i = 0; i < bow.length - 1; i++) {
        const [a, b] = [bow[i], bow[i + 1]]
        s.pole([a[0] * x, a[1], a[2]], [b[0] * x, b[1], b[2]], 0.14 - i * 0.022, 0.12 - i * 0.022, 7)
      }
    }
    s.box(0, 0.15, -0.6, 0.6, 0.6, 0.9, 0.08)
    s.use('core', 0.7)
    for (const [x, h, z] of [[-0.35, 0.9, -0.9], [0.3, 1.2, -1], [0, 0.8, -1.2]] as const) s.at(x, 0.5, z, x, () => s.turned([[0.12, 0], [0.18, h * 0.6], [0, h]], 6), -0.5)
  }
  return s
}

export function turretCore(m: Make): Shape {
  const s = new Shape()
  s.footShade = false
  if (m.faction === 'stone') {
    s.use('core', 1.2)
    const r = 0.52
    s.turned([[0, -r], [r * 0.62, -r * 0.8], [r * 1.02, -r * 0.2], [r * 0.94, r * 0.4], [r * 0.5, r * 0.88], [0, r * 0.94]], 8, 0, 0, { round: false })
  } else if (m.faction === 'flame') {
    s.use('core', 2.2)
    s.turned([[0.5, -0.06], [0.4, 0.14], [0.18, 0.26], [0, 0.3]], 7, 0, 0, { round: false })
  } else if (m.faction === 'gale') {
    s.use('iron', BRASS)
    for (const k of [1, 1.32]) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      const b = ((i + 1) / 24) * Math.PI * 2
      const z = (k - 1) * 2.2
      s.pole([Math.sin(a) * k, Math.cos(a) * k, z], [Math.sin(b) * k, Math.cos(b) * k, z], 0.045, 0.045, 5, false)
    }
    // Vanes on the rings.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      s.use('core', 1.5)
      const p = (r: number, t: number, z: number): readonly [number, number, number] => [Math.sin(a + t) * r, Math.cos(a + t) * r, z]
      const vane = [p(1, 0, 0), p(1.32, 0.12, 0.7), p(1.32, 0.34, 0.7), p(1, 0.3, 0)]
      s.face(vane)
      s.face([...vane].reverse())
    }
  } else {
    s.at(0, 0, 0, 0, () => {
      s.use('core', 1.15)
      s.turned([[0, -1.3], [0.24, -0.8], [0.34, 0.1], [0.22, 1.5], [0, 3]], 6)
      for (let i = 0; i < 3; i++) s.at(0, -0.3, 0, (i * Math.PI * 2) / 3, () => s.turned([[0.05, 0], [0.13, 0.4], [0, 1.2]], 5, 0, 0.22), 0.3)
    }, Math.PI / 2 - 0.08)
  }
  return s
}
