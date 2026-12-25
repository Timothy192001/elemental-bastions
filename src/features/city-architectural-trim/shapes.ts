// The pieces themselves, a few dozen to a few hundred triangles each, drawn with the houses' own kit. A piece looks along
// +Z with +X along the wall or eave; its origin is the point the survey gives (looks.ts says which).
import type * as THREE from 'three'
import { MeshKit, type Slot, type V2, type V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import type { PieceLook } from './looks.ts'

type Draw = (k: MeshKit) => void

const WHITE = 0xffffff
const SOOT = 0x4a423f
/** The ground a relief is cut down to, and what stands furthest out of it. */
const DEEP = 0x8a7d73
const HALF = 0xc9bcae
const sides = [-1, 1] as const

/** A board lying in the plane across the wall: `outline` in z (out) and y, `thick` along x, its middle on `x`. */
function fin(k: MeshKit, slot: Slot, x: number, outline: readonly V2[], thick: number, tint = WHITE): void {
  k.at(x, 0, 0, -Math.PI / 2, () => k.plate(slot, outline, 0, thick, tint))
}

/** A rounded mark on a wall's face. */
function boss(k: MeshKit, slot: Slot, x: number, y: number, z: number, r: number, thick: number, tint = WHITE, n = 8): void {
  k.at(x, y, z, 0, () => k.plate(slot, Array.from({ length: n }, (_, i): V2 => [Math.sin((i / n) * Math.PI * 2) * r, Math.cos((i / n) * Math.PI * 2) * r]), 0, thick, tint))
}

const DRAW: Readonly<Record<PieceLook['shape'], Draw>> = {
  // A riveted strap under the roof's edge, a curled tongue of iron on it and a drop below.
  'iron-eave': (k) => {
    k.box('metal', 0, -0.25, 0.045, 0.92, 0.13, 0.05, WHITE, { under: true })
    k.box('metal', 0, -0.135, 0.05, 0.92, 0.03, 0.075, WHITE, { under: true })
    for (const x of [-0.34, -0.17, 0.17, 0.34]) k.box('metal', x, -0.21, 0.075, 0.045, 0.045, 0.03, WHITE, { under: true, flat: true })
    k.bar('metal', [[0, -0.2, 0.06], [0, -0.24, 0.17], [0, -0.17, 0.28], [0, -0.03, 0.31], [0, 0.07, 0.25], [0, 0.07, 0.17]], 0.05, 0.035, WHITE, { ends: true })
    k.lathe('metal', 0, -0.44, 0.06, [[0, 0], [0.035, 0.09], [0.02, 0.15], [0.04, 0.2]], 5, WHITE)
  },
  // Spearheads like tongues of flame along the ridge.
  'iron-cresting': (k) => {
    k.box('metal', 0, -0.02, 0, 0.56, 0.05, 0.09, WHITE)
    k.plate('metal', [[-0.05, 0.02], [0.05, 0.02], [0.1, 0.12], [0.05, 0.22], [0.02, 0.36], [-0.04, 0.24], [-0.09, 0.13]], 0, 0.03, WHITE)
    for (const e of sides) k.plate('metal', [[e * 0.26, 0.02], [e * 0.2, 0.02], [e * 0.17, 0.1], [e * 0.21, 0.2], [e * 0.25, 0.11]], 0, 0.03, WHITE)
  },
  // A shod roof corner: a collar and a blade that curls up from it.
  'iron-horn': (k) => {
    k.bar('metal', [[0, -0.14, -0.3], [0, -0.03, -0.12], [0, 0.03, 0.02]], 0.3, 0.26, WHITE, { ends: true, bevel: 0.05 })
    fin(k, 'metal', 0, [[0, -0.06], [0.16, 0], [0.27, 0.13], [0.3, 0.3], [0.24, 0.5], [0.2, 0.32], [0.12, 0.17], [0, 0.1]], 0.05)
    for (const e of sides) fin(k, 'metal', e * 0.1, [[-0.1, 0.06], [0.04, 0.04], [0.09, 0.14], [0.05, 0.26], [0, 0.15]], 0.035)
  },
  // Five wedge stones, black where the heat came out under them.
  'scorched-lintel': (k) => {
    k.shade = (y) => 0.4 + 0.6 * Math.min(1, Math.max(0, (y - 0.02) / 0.2))
    const w = 1.5 / 5
    for (let i = -2; i <= 2; i++) {
      const key = i === 0
      k.box('stone', i * w, key ? -0.03 : 0.015, 0.1, w - 0.012, key ? 0.36 : 0.265, key ? 0.25 : 0.2, i % 2 ? 0xd9d2cd : WHITE, { bevel: 0.03, under: true, flat: true })
    }
    k.shade = null
    k.at(0, 0.15, 0.226, 0, () => k.plate('stone', [[-0.05, -0.1], [0.05, -0.1], [0.075, -0.01], [0.02, 0.13], [-0.03, 0.04], [-0.07, 0.01]], 0, 0.05, SOOT))
  },
  // A lip of frozen snow over the edge, and what has run down from it.
  icicles: (k) => {
    k.bar('stone', [[-0.4, 0.02, 0.03], [-0.2, 0.045, 0.045], [0, 0.015, 0.03], [0.2, 0.05, 0.05], [0.4, 0.02, 0.03]], 0.15, 0.11, WHITE)
    for (const [x, long, r] of [[-0.34, 0.2, 0.03], [-0.24, 0.44, 0.044], [-0.11, 0.15, 0.026], [0.01, 0.3, 0.036], [0.13, 0.55, 0.05], [0.24, 0.24, 0.032], [0.35, 0.36, 0.038]]) {
      k.lathe('stone', x, 0.01 - long, 0.05, [[0, 0], [r * 0.45, long * 0.35], [r * 0.85, long * 0.8], [r * 1.35, long]], 5, WHITE)
    }
  },
  // Rime along the ridge: a low bank with blades of ice standing out of it.
  'frost-crest': (k) => {
    k.bar('stone', [[-0.36, 0, 0], [-0.1, 0.035, 0.01], [0.14, 0.01, -0.01], [0.36, 0, 0]], 0.36, 0.09, WHITE)
    for (const [x, high, lean, r] of [[-0.27, 0.2, -0.05, 0.05], [-0.13, 0.36, 0.03, 0.065], [0.02, 0.24, -0.02, 0.055], [0.15, 0.31, 0.06, 0.06], [0.29, 0.17, 0.03, 0.05]]) {
      k.plate('stone', [[x - r, 0], [x + r, 0], [x + r * 0.7 + lean * 0.6, high * 0.62], [x + lean, high], [x - r * 0.7 + lean * 0.5, high * 0.5]], lean, 0.06, WHITE)
    }
  },
  // A frozen carved board over the barge board: scalloped foot, a wave cut on its face, rime on its top.
  'ice-timber': (k) => {
    const foot = Array.from({ length: 9 }, (_, i): V2 => [0.42 - (i / 8) * 0.84, -0.17 - 0.11 * Math.abs(Math.sin((i / 8) * Math.PI * 2))])
    k.plate('wood', [[-0.42, 0.15], [0.42, 0.15], ...foot], 0.035, 0.07, WHITE)
    const wave: V3[] = [[-0.36, -0.07, 0.08], [-0.2, -0.05, 0.08], [-0.05, 0.05, 0.08], [0.1, 0.09, 0.08], [0.21, 0.04, 0.08], [0.2, -0.05, 0.08], [0.11, -0.05, 0.08]]
    k.bar('wood', wave, 0.045, 0.035, 0xd8ecf6, { ends: true })
    k.bar('wood', [[-0.42, 0.13, 0.08], [0.42, 0.13, 0.08]], 0.05, 0.04, 0xd8ecf6)
    for (const x of [-0.21, 0.21]) k.lathe('wood', x, -0.4, 0.035, [[0, 0], [0.035, 0.05], [0.03, 0.09], [0.015, 0.14]], 5, 0xd8ecf6)
  },
  // Three steps out from the wall's head, on a row of dentils.
  'stepped-cornice': (k) => {
    k.shade = (y) => 0.66 + 0.34 * Math.min(1, Math.max(0, (y + 0.14) / 0.3))
    k.box('stone', 0, -0.12, 0.04, 1.2, 0.12, 0.08, DEEP, { under: true, flat: true })
    for (let i = 0; i < 5; i++) k.box('stone', (i - 2) * 0.24, -0.1, 0.12, 0.12, 0.1, 0.09, WHITE, { under: true, flat: true })
    k.box('stone', 0, 0, 0.085, 1.2, 0.1, 0.17, 0xf0e4d4, { under: true, flat: true })
    k.box('stone', 0, 0.1, 0.12, 1.2, 0.13, 0.24, WHITE, { under: true, flat: true, bevel: 0.03 })
  },
  // The sun over a stepped peak, between two bosses.
  'relief-lintel': (k) => {
    // a frame round a sunk field
    k.box('stone', 0, 0.015, 0.06, 1.5, 0.27, 0.12, DEEP, { under: true, flat: true })
    k.box('stone', 0, 0.005, 0.09, 1.5, 0.045, 0.18, WHITE, { under: true, flat: true })
    k.box('stone', 0, 0.255, 0.12, 1.56, 0.06, 0.24, WHITE, { under: true, flat: true })
    for (const e of sides) k.box('stone', e * 0.725, 0.015, 0.09, 0.05, 0.26, 0.18, WHITE, { under: true, flat: true })
    k.at(0, 0.05, 0.145, 0, () => {
      k.plate('stone', [[-0.36, 0], [0.36, 0], [0.36, 0.045], [0.25, 0.045], [0.25, 0.085], [0.14, 0.085], [0.14, 0.125], [-0.14, 0.125], [-0.14, 0.085], [-0.25, 0.085], [-0.25, 0.045], [-0.36, 0.045]], 0, 0.07, WHITE)
      boss(k, 'stone', 0, 0.125, -0.01, 0.06, 0.05, WHITE)
      for (const e of sides) for (const a of [0.5, 1.05]) k.bar('stone', [[e * Math.sin(a) * 0.09, 0.125 + Math.cos(a) * 0.06, -0.01], [e * Math.sin(a) * 0.3, 0.125 + Math.cos(a) * 0.09, -0.01]], 0.025, 0.05, HALF, { ends: true })
    })
    for (const e of sides) {
      boss(k, 'stone', e * 0.54, 0.15, 0.135, 0.095, 0.05, HALF)
      boss(k, 'stone', e * 0.54, 0.15, 0.16, 0.05, 0.06)
    }
  },
  // A framed panel under the sill: hills in three depths, a sun between them.
  'relief-panel': (k) => {
    k.box('stone', 0, -0.5, 0.045, 0.96, 0.46, 0.09, DEEP, { under: true, flat: true })
    for (const y of [-0.52, -0.08]) k.box('stone', 0, y, 0.08, 0.96, 0.06, 0.16, WHITE, { under: true, flat: true })
    for (const e of sides) k.box('stone', e * 0.45, -0.46, 0.08, 0.06, 0.38, 0.16, WHITE, { under: true, flat: true })
    k.plate('stone', [[-0.42, -0.46], [0.42, -0.46], [0.42, -0.3], [0.26, -0.2], [0.12, -0.31], [-0.1, -0.19], [-0.24, -0.29], [-0.42, -0.24]], 0.1, 0.03, HALF)
    k.plate('stone', [[-0.42, -0.46], [0.42, -0.46], [0.42, -0.37], [0.2, -0.33], [0.02, -0.26], [-0.16, -0.37], [-0.3, -0.33], [-0.42, -0.38]], 0.125, 0.035, WHITE)
    boss(k, 'stone', 0.14, -0.2, 0.1, 0.075, 0.05)
  },
  // A cedar rafter tail that sweeps out from under the roof and turns up, on a rolled moulding.
  'cedar-eave': (k) => {
    k.bar('wood', [[-0.4, -0.12, 0.035], [0.4, -0.12, 0.035]], 0.07, 0.1, WHITE)
    k.bar('wood', [[-0.4, -0.2, 0.02], [0.4, -0.2, 0.02]], 0.05, 0.05, 0xd8c0a8)
    fin(k, 'wood', 0, [
      [-0.4, -0.28], [-0.2, -0.32], [0, -0.31], [0.12, -0.25], [0.21, -0.14], [0.27, 0.01], [0.28, 0.1],
      [0.23, 0.05], [0.17, -0.04], [0.09, -0.11], [0, -0.15], [-0.2, -0.17], [-0.4, -0.14],
    ], 0.085)
    for (const e of sides) boss(k, 'wood', e * 0.2, -0.12, 0.08, 0.04, 0.03, 0xe8d0b4, 6)
  },
  // Turned limestone: foot, bowl, ball and a slender point.
  'limestone-finial': (k) => {
    k.at(0, -0.06, -0.12, 0, () => {
      k.box('stone', 0, -0.08, 0, 0.26, 0.16, 0.26, WHITE, { bevel: 0.03 })
      k.lathe('stone', 0, 0.07, 0, [[0.1, 0], [0.07, 0.05], [0.13, 0.15], [0.14, 0.19], [0.05, 0.24], [0.09, 0.31], [0.09, 0.37], [0.03, 0.43], [0.02, 0.58], [0, 0.68]], 8, WHITE)
    })
  },
  'limestone-ridge': (k) => {
    k.box('stone', 0, -0.06, 0, 0.3, 0.12, 0.4, WHITE, { bevel: 0.03 })
    k.lathe('stone', 0, 0.05, 0, [[0.11, 0], [0.08, 0.05], [0.12, 0.12], [0.12, 0.19], [0.04, 0.26], [0.025, 0.4], [0, 0.48]], 8, WHITE)
    for (const e of sides) k.plate('stone', [[e * 0.13, 0], [e * 0.4, 0], [e * 0.36, 0.07], [e * 0.25, 0.07], [e * 0.2, 0.15], [e * 0.13, 0.17]], 0, 0.1, WHITE)
  },
  // A moulded label over the opening, dropped at its ends, with a leaf on the keystone.
  'limestone-lintel': (k) => {
    k.box('stone', 0, 0.02, 0.07, 1.5, 0.2, 0.14, WHITE, { bevel: 0.03, under: true, flat: true })
    k.box('stone', 0, 0.215, 0.1, 1.5, 0.06, 0.2, 0xf4eee2, { under: true, flat: true })
    for (const e of sides) k.box('stone', e * 0.68, -0.08, 0.085, 0.13, 0.32, 0.17, 0xf4eee2, { bevel: 0.025, under: true, flat: true })
    k.box('stone', 0, -0.02, 0.1, 0.24, 0.31, 0.2, WHITE, { bevel: 0.035, under: true, flat: true })
    k.at(0, 0.13, 0.2, 0, () => k.plate('stone', [[0, -0.1], [0.07, -0.02], [0.03, 0.1], [0, 0.06], [-0.03, 0.1], [-0.07, -0.02]], 0, 0.05, WHITE))
  },
}

/** One piece's geometry: all of it on one surface, so one draw call for every copy. The caller frees it. */
export function drawPiece(shape: PieceLook['shape']): THREE.BufferGeometry {
  const k = new MeshKit(0)
  DRAW[shape](k)
  const sheets = [...k.geometries().values()]
  if (sheets.length !== 1) throw new Error(`city trim: ${shape} is drawn on ${sheets.length} surfaces`)
  return sheets[0]
}
