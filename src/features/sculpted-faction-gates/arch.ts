// The inner order of the arch, set into the opening under the carved crown: cut stones with the faction's sign on
// bronze bosses, stepped corbels, and the fixed iron that fills the arch's head over the portcullis.
import type { FactionId, Rng } from '../../bases/core/index.ts'
import { GATE_LOOKS, GRATE } from './looks.ts'
import { raisedTo } from './grate.ts'
import type { Sculptor, V2 } from './sculpt.ts'
import { roundel, stud } from './signs.ts'

export interface Opening { half: number; spring: number; crown: number; deck: number }

/** How far into the opening the stones reach, and where they begin inside the crown's own moulding. */
const RING = { inner: -0.48, outer: -0.07 } as const

/** A point `g` metres outside the arch's edge; t from 0 on the right over the top to pi. */
const onArch = (o: Opening, t: number, g: number): V2 => [Math.cos(t) * (o.half + g), o.spring + Math.sin(t) * (o.crown - o.spring + g)]

/** z = 0 on the wall's outer face. */
export function drawArch(s: Sculptor, faction: FactionId, o: Opening, rnd: Rng): void {
  const look = GATE_LOOKS[faction]
  const grey = (k: number): number => { const v = Math.round(255 * k); return (v << 16) | (v << 8) | v }
  const n = 15
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [(Math.PI * (i + 0.02)) / n, (Math.PI * (i + 0.98)) / n]
    const tm = (t0 + t1) / 2
    const odd = i % 2 === 1
    const face = 0.05 + (odd ? 0.07 : 0)
    const at = (t: number, g: number): V2 => onArch(o, t, g)
    s.slab('stone', [at(t0, RING.outer), at(tm, RING.outer), at(t1, RING.outer), at(t1, RING.inner), at(tm, RING.inner - look.tooth), at(t0, RING.inner)], -0.45, face, odd ? grey(0.88 + rnd() * 0.12) : grey(0.66 + rnd() * 0.12), 0.035)
    // the bosses: four, on the haunches, where the crown over them leaves room
    if (i === 1 || i === 3 || i === n - 4 || i === n - 2) {
      const [x, y] = at(tm, (RING.inner + RING.outer) / 2)
      s.at([x, y, face - 0.01], () => roundel(s, faction, look, 0.27, 0.12))
    }
  }
  // corbels that carry it, stepped out of the jambs over people's heads
  for (const k of [-1, 1]) for (let i = 0; i < 3; i++) {
    const out = 0.5 - i * 0.13
    s.box('stone', out + 0.1, 0.17, 0.56, [k * (o.half + 0.05 - out / 2), o.spring - 0.09 - i * 0.175, -0.2 + (2 - i) * 0.02], look.stone, [0, 0, 0], 0.025)
  }

  // the head of the arch: a sill of iron, bars up to the stones, the sign in their middle
  const y0 = raisedTo(o.crown, o.deck)
  const z = -GRATE.behind + 0.2
  const top = (x: number): number => o.spring + (o.crown - o.spring - 0.3) * Math.sqrt(Math.max(0, 1 - (x / (o.half - 0.3)) ** 2))
  const across = o.half * Math.sqrt(Math.max(0, 1 - Math.max(0, (y0 - o.spring) / (o.crown - o.spring)) ** 2))
  s.box('metal', across * 2, 0.2, 0.12, [0, y0 + 0.1, z], look.iron, [0, 0, 0], 0.02)
  const bars = Math.round(across / 0.36)
  for (let i = -bars; i <= bars; i++) {
    const x = (i / bars) * across
    const h = top(x) - y0
    stud(s, look, 0.045, [x * 0.985, y0 + 0.1, z + 0.06], look.bronze)
    if (h > 0.25) s.box('metal', 0.07, h, 0.06, [x, y0 + h / 2, z], look.iron)
  }
  // (it hangs on the sill: over that the stones would hide it)
  const r = 0.46
  const y1 = y0 + 0.12
  s.at([0, y1, z + 0.05], () => roundel(s, faction, look, r, 0.16))
  for (const k of [-1, 1]) s.tube('metal', [[k * r * 0.95, y1 + 0.05, z + 0.08], [k * (r + 0.35), y1 + 0.3, z + 0.08], [k * (r + 1.1), y1 + 0.32, z + 0.08], [k * (r + 1.5), y1 + 0.02, z + 0.08]], 0.035, look.bronze, 14, 5)
}
