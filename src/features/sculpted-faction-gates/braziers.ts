// The twin brazier lanterns before the gate: a stone foot, an iron stem, a basket of coals under the faction's cap.
import type { FactionId } from '../../bases/core/index.ts'
import { BRAZIER, GATE_LOOKS } from './looks.ts'
import * as THREE from 'three'
import type { Sculptor, V3 } from './sculpt.ts'

/** Its foot at the origin. The flame itself is the city's own signal fire, smaller (`flameSheets`). */
export function drawBrazier(s: Sculptor, faction: FactionId): void {
  const look = GATE_LOOKS[faction]
  const { iron, bronze, stone } = look
  const { half, bowl, top } = BRAZIER
  s.turned('stone', [[half * 1.06, 0], [half * 1.06, 0.16], [half * 0.82, 0.24], [half * 0.62, 0.7], [half * 0.78, 0.78], [half * 0.78, 0.9], [0, 0.9]], stone, [0, 0, 0], faction === 'stone' ? 4 : 8)
  s.turned('metal', [[0.17, 0.9], [0.1, 1.0], [0.07, 1.2], [0.07, bowl - 0.42], [0.13, bowl - 0.3], [0.07, bowl - 0.2]], iron, [0, 0, 0], 8)
  s.turned('metal', [[0.11, 1.36], [0.13, 1.42], [0.11, 1.48]], bronze, [0, 0, 0], 8)
  // the basket, and the coals in it
  s.turned('metal', [[0.05, bowl - 0.24], [0.26, bowl - 0.14], [0.39, bowl + 0.06], [0.43, bowl + 0.16], [0.38, bowl + 0.17], [0.3, bowl + 0.04]], iron, [0, 0, 0], 12)
  s.turned('metal', [[0.42, bowl + 0.1], [0.46, bowl + 0.14], [0.42, bowl + 0.19]], bronze, [0, 0, 0], 12)
  s.turned('glow', [[0.33, bowl + 0.08], [0.2, bowl + 0.17], [0, bowl + 0.2]], 0xffffff, [0, 0, 0], 9)
  // the cage that makes a lantern of it
  const n = faction === 'stone' ? 4 : 6
  const cap = top - 0.42
  const ribs = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * Math.PI * 2)
  const swell = faction === 'tide' ? 0.52 : faction === 'flame' ? 0.4 : 0.44
  for (const a of ribs) {
    const at = (r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r]
    s.tube('metal', [at(0.42, bowl + 0.12), at(swell, (bowl + cap) / 2), at(0.36, cap + 0.03)], 0.024, iron, 6, 5)
    if (faction === 'flame') s.beam('metal', 0.05, 0.035, at(0.4, bowl + 0.14), at(0.6, bowl + 0.44), bronze)
    if (faction === 'gale') s.beam('metal', 0.05, 0.03, at(0.4, cap + 0.05), at(0.62, cap + 0.17), bronze)
  }
  const caps: Record<FactionId, readonly (readonly [number, number])[]> = {
    flame: [[0.46, 0], [0.48, 0.05], [0.24, 0.16], [0.12, 0.3], [0, 0.62]],
    tide: [[0.44, 0], [0.46, 0.06], [0.38, 0.2], [0.2, 0.32], [0.05, 0.36], [0.07, 0.42], [0, 0.5]],
    stone: [[0.5, 0], [0.5, 0.1], [0.34, 0.1], [0.34, 0.22], [0.18, 0.22], [0.18, 0.36], [0, 0.36]],
    gale: [[0.54, 0.06], [0.3, 0.1], [0.2, 0.24], [0.09, 0.3], [0.05, 0.46], [0, 0.5]],
  }
  s.turned('metal', caps[faction].map(([r, y]) => [r, cap + y] as const), iron, [0, 0, 0], faction === 'stone' ? 4 : 12)
  // (seen from below it is closed)
  s.turned('metal', [[0, cap], [caps[faction][0][0], cap + caps[faction][0][1]]], iron, [0, 0, 0], faction === 'stone' ? 4 : 12)
}

/** Three crossed sheets for the city's painted flame, one metre high or so at their foot. */
export function flameSheets(): THREE.BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const nor: number[] = []
  const col: number[] = []
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3
    const [c, s, w, h] = [Math.cos(a), Math.sin(a), 0.92 - i * 0.1, 1.95 - i * 0.22]
    const [l, r] = i % 2 ? [1, 0] : [0, 1]
    for (const [x, y, u, v] of [[-w, -0.05, l, 0], [w, -0.05, r, 0], [w, h, r, 1], [-w, -0.05, l, 0], [w, h, r, 1], [-w, h, l, 1]]) {
      pos.push(x * c, y, x * s)
      nor.push(-s, 0, c)
      uv.push(u, v)
      col.push(255, 255, 255, 255)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col), 4, true))
  return g
}

/** The flame leaps and leans; written into `out`, allocating nothing. */
export function flameMatrix(out: THREE.Matrix4, time: number, i: number, at: V3, size: number, calm: boolean): THREE.Matrix4 {
  const t = time + i * 7.31
  const k = calm ? 0.15 : 1
  const up = 1 + k * (0.13 * Math.sin(t * 9.1) + 0.09 * Math.sin(t * 15.7 + 1))
  const wide = (1 - (up - 1) * 0.5) * size
  const turn = Math.sin(t * 1.7) * 0.5 * k
  const [s, c] = [Math.sin(turn) * wide, Math.cos(turn) * wide]
  return out.set(c, 0.09 * k * size * Math.sin(t * 4.3), s, at[0], 0, up * size, 0, at[1], -s, 0.07 * k * size * Math.cos(t * 3.7), c, at[2], 0, 0, 0, 1)
}
