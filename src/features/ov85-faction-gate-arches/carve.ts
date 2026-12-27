// The sculptor's work: one gate of a faction with its two landmarks as a single geometry. The arch is built of cut blocks
// round a keystone; what crowns it, and the sculpture on the landmarks, is each faction's own. Runs in node.
//
// A corner carries its colour, and in the fourth byte what it is made of: 0 stone, half enamel, 1 bronze (stone.ts).
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { GateLook } from '../sculpted-faction-gates/looks.ts'
import { Sculptor, type Slot, type V2, type V3 } from '../sculpted-faction-gates/sculpt.ts'
import { circle, roundel } from '../sculpted-faction-gates/signs.ts'
import { GATE, LANDMARK, LOOKS, type Look } from './plan.ts'

const { half: HALF, pier: PIER, spring: SPRING, frieze: FRIEZE, cornice: CORNICE, deep: DEEP, under: UNDER } = GATE
/** Bronze is the bench's `metal`; its `glow` slot is our enamel. */
const FINISH: Readonly<Partial<Record<Slot, number>>> = { stone: 0, glow: 128, metal: 255 }
/** the chamfer that catches the sun along a block's edge, and the joint between two (m) */
const EDGE = 0.07
const JOINT = 0.05

type Bench = { s: Sculptor; look: Look; faction: FactionId; tone: (hex: number, by?: number) => number }

/** A stroke along a smooth line, `wide[i]` to either side: the outline of a horn, a wave, a feather. */
export function stroke(line: readonly V2[], wide: readonly number[], steps: number): V2[] {
  const curve = new THREE.SplineCurve(line.map(([x, y]) => new THREE.Vector2(x, y)))
  const left: V2[] = []
  const right: V2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const p = curve.getPoint(t)
    const d = curve.getTangent(t)
    const f = t * (wide.length - 1)
    const k = Math.min(wide.length - 2, Math.floor(f))
    const w = wide[k] + (wide[k + 1] - wide[k]) * (f - k)
    left.push([p.x - d.y * w, p.y + d.x * w])
    if (w > 0.02) right.push([p.x + d.y * w, p.y - d.x * w])
  }
  return right.concat(left.reverse())
}

const mirrored = (pts: readonly V2[]): V2[] => pts.map(([x, y]): V2 => [-x, y]).reverse()

const lozenge = (x: number, y: number, w: number, h: number): V2[] => [[x, y - h], [x + w, y], [x, y + h], [x - w, y]]

/** The bench's roundel asks for a War Gate's look; it reads the two metals only. */
const cast = (look: Look, face: number): GateLook => ({ bronze: look.bright, iron: face }) as GateLook

// ---- the arch --------------------------------------------------------------------------------------------------------

function piers({ s, look, tone }: Bench): void {
  const mid = (HALF + PIER) / 2
  const wide = PIER - HALF
  for (const side of [-1, 1]) {
    const x = side * mid
    s.box('stone', wide + 0.5, UNDER + 0.5, DEEP + 0.45, [x, (0.5 - UNDER) / 2, DEEP / 2 + 0.1], tone(look.stone), undefined, EDGE)
    s.box('stone', wide + 0.24, 0.36, DEEP + 0.22, [x, 0.68, DEEP / 2 + 0.05], tone(look.dressed), undefined, EDGE)
    // four courses, every other one standing a little proud
    const rows = 4
    const high = (SPRING - 0.32 - 0.86) / rows
    s.box('stone', wide - 0.16, SPRING - 0.9, DEEP - 0.16, [x, 0.86 + (SPRING - 0.9) / 2, DEEP / 2], look.joint)
    for (let i = 0; i < rows; i++) {
      const out = i % 2 ? 0 : 0.08
      s.box('stone', wide + out, high - JOINT, DEEP + out, [x, 0.86 + (i + 0.5) * high, DEEP / 2 + out / 2], tone(i % 2 ? look.stone : look.dressed), undefined, EDGE)
    }
    // the bronze strap round it and the stone the arch springs from
    s.box('metal', wide + 0.2, 0.16, DEEP + 0.2, [x, SPRING - 0.36, DEEP / 2 + 0.05], look.bronze, undefined, 0.03)
    s.box('stone', wide + 0.34, 0.27, DEEP + 0.3, [x, SPRING - 0.135, DEEP / 2 + 0.07], tone(look.dressed), undefined, EDGE)
    // an enamelled tablet in a bronze frame on its face
    s.box('metal', 0.72, 1.5, 0.12, [x, 2.25, DEEP + 0.1], look.bronze, undefined, 0.03)
    s.box('glow', 0.5, 1.28, 0.1, [x, 2.25, DEEP + 0.15], look.inlay)
    s.slab('metal', lozenge(x, 2.25, 0.17, 0.48), DEEP + 0.16, DEEP + 0.26, look.bright, 0.03)
  }
}

function ring({ s, look, tone }: Bench): void {
  const count = s.lite ? 9 : 11
  const at = (r: number, a: number): V2 => [Math.cos(a) * r, SPRING + Math.sin(a) * r]
  // what the joints open on
  const back: V2[] = []
  for (let i = 0; i <= 14; i++) back.push(at(HALF + 0.06, (i / 14) * Math.PI))
  for (let i = 14; i >= 0; i--) back.push(at(PIER - 0.05, (i / 14) * Math.PI))
  s.slab('stone', back.reverse(), 0.06, DEEP - 0.12, look.joint, 0)
  for (let i = 0; i < count; i++) {
    const key = i === (count - 1) / 2
    const gap = JOINT / 2 / HALF
    const a0 = (i / count) * Math.PI + gap
    const a1 = ((i + 1) / count) * Math.PI - gap
    const am = (a0 + a1) / 2
    const [inner, outer] = key ? [HALF - 0.22, PIER + 0.12] : [HALF, PIER]
    const block: V2[] = [at(inner, a0), at(outer, a0), at(outer * 1.004, am), at(outer, a1), at(inner, a1), at(inner * 0.996, am)]
    s.slab('stone', block, 0, DEEP + (key ? 0.34 : i % 2 ? 0 : 0.07), tone(key || i % 2 === 0 ? look.dressed : look.stone), EDGE)
  }
  // a bronze moulding along the arch's outer edge
  const rim: V3[] = []
  for (let i = 0; i <= 16; i++) {
    const [x, y] = at(PIER - 0.02, (i / 16) * Math.PI)
    rim.push([x, y, DEEP + 0.03])
  }
  s.tube('metal', rim, 0.09, look.bronze, 26, 5)
}

/** The wall over the arch up to its frieze, the frieze and the cornice. */
function head({ s, look, tone }: Bench): void {
  for (const side of [-1, 1]) {
    const corner: V2[] = [[PIER + 0.1, SPRING + 0.1], [PIER + 0.1, FRIEZE]]
    for (let i = 7; i >= 0; i--) {
      const a = (i / 7) * (Math.PI / 2)
      corner.push([Math.cos(a) * PIER, SPRING + 0.1 + Math.sin(a) * (PIER - 0.1)])
    }
    corner.reverse()
    s.slab('stone', side > 0 ? corner : mirrored(corner), 0.04, DEEP - 0.16, tone(look.stone), 0.03)
    s.turned('metal', [[0.34, 0], [0.34, 0.08], [0.2, 0.12], [0.14, 0.24], [0, 0.28]], look.bright, [side * (PIER - 0.48), FRIEZE - 0.5, DEEP - 0.16], 10, [Math.PI / 2, 0, 0])
  }
  s.box('stone', PIER * 2 + 0.3, 0.46, DEEP + 0.02, [0, FRIEZE + 0.23, DEEP / 2], tone(look.dressed), undefined, EDGE)
  // the frieze: bronze blocks on the enamel
  s.box('glow', PIER * 2 + 0.06, 0.24, 0.06, [0, FRIEZE + 0.23, DEEP + 0.02], look.inlay)
  const teeth = s.lite ? 9 : 13
  for (let i = 0; i < teeth; i++) s.box('metal', 0.2, 0.28, 0.12, [((i + 0.5) / teeth - 0.5) * PIER * 2, FRIEZE + 0.23, DEEP + 0.06], look.bronze, undefined, 0.025)
  s.box('stone', PIER * 2 + 0.75, 0.2, DEEP + 0.42, [0, FRIEZE + 0.56, DEEP / 2 + 0.06], tone(look.stone), undefined, 0.05)
  s.box('stone', PIER * 2 + 1.1, 0.24, DEEP + 0.72, [0, CORNICE - 0.12, DEEP / 2 + 0.1], tone(look.dressed), undefined, EDGE)
}

/** The faction's sign over the keystone, in a stone that carries it. */
function sign({ s, look, faction, tone }: Bench, y: number, r: number): void {
  s.slab('stone', circle(r + 0.26, s.lite ? 14 : 24, 0, y), 0.2, DEEP - 0.1, tone(look.dressed), EDGE)
  s.at([0, y, DEEP - 0.12], () => {
    roundel(s, faction, cast(look, look.bronze), r, 0.34)
  })
}

// ---- the crests ------------------------------------------------------------------------------------------------------

const MID = DEEP / 2

const CRESTS: Readonly<Record<FactionId, (b: Bench) => void>> = {
  // a stepped mountain of blocks under a bronze point
  stone(b) {
    const { s, look, tone } = b
    const steps: readonly V3[] = [[5.7, 0.95, 1.5], [4.4, 1.0, 1.32], [3.1, 1.05, 1.14], [1.9, 1.05, 0.96]]
    let y = CORNICE
    steps.forEach(([w, h, d], row) => {
      const n = 4 - row
      for (let i = 0; i < n; i++) s.box('stone', w / n - JOINT, h - 0.04, d, [((i + 0.5) / n - 0.5) * w, y + h / 2, MID], tone((i + row) % 2 ? look.stone : look.dressed), undefined, EDGE)
      s.box('stone', w - 0.12, h, d - 0.14, [0, y + h / 2, MID], look.joint)
      if (row < 3) for (const side of [-1, 1]) s.box('metal', 0.42, 0.42, 0.42, [side * (w / 2 - 0.32), y + h + 0.2, MID], look.bronze, [0, 0, 0], 0.08)
      y += h
    })
    s.box('metal', 1.5, 0.22, 1.1, [0, y + 0.1, MID], look.bronze, undefined, 0.05)
    s.add('metal', new THREE.ConeGeometry(0.86, 1.3, 4, 1).rotateY(Math.PI / 4), look.bright, [0, y + 0.85, MID])
    sign(b, CORNICE + 1.35, 1.12)
  },
  // two waves that rise from the corners and break towards each other over a shell
  tide(b) {
    const { s, look, tone } = b
    const ribs = s.lite ? 7 : 9
    for (let i = 0; i < ribs; i++) {
      const a = ((i + 0.5) / ribs - 0.5) * 2.5
      const long = 3.3 - Math.abs(a) * 0.55
      const tip = (k: number, r: number): V2 => [Math.sin(a + k) * r, CORNICE - 0.1 + Math.cos(a + k) * r]
      s.slab('stone', [tip(0, 0.3), tip(0.13, long * 0.86), tip(0.07, long), tip(-0.07, long), tip(-0.13, long * 0.86)], 0.32, DEEP - (i % 2 ? 0.4 : 0.3), tone(i % 2 ? look.stone : look.dressed), 0.06)
    }
    const wave = stroke([[3.35, CORNICE - 0.05], [3.75, CORNICE + 1.7], [3.05, CORNICE + 3.6], [1.75, CORNICE + 4.5], [0.72, CORNICE + 4.0], [0.85, CORNICE + 3.25], [1.35, CORNICE + 3.3]], [0.72, 0.66, 0.56, 0.42, 0.3, 0.17, 0.03], s.lite ? 16 : 30)
    const foam = stroke([[2.75, CORNICE], [2.95, CORNICE + 1.5], [2.35, CORNICE + 2.75], [1.6, CORNICE + 3.2]], [0.3, 0.26, 0.2, 0.03], s.lite ? 8 : 14)
    for (const side of [1, -1]) {
      const way = (p: readonly V2[]): readonly V2[] => (side > 0 ? p : mirrored(p))
      s.slab('metal', way(wave), 0.25, DEEP - 0.12, look.bronze, 0.09)
      s.slab('metal', way(foam), 0.4, DEEP + 0.06, look.bright, 0.05)
    }
    sign(b, CORNICE + 1.3, 1.1)
  },
  // swept horns round a standing flame
  flame(b) {
    const { s, look, tone } = b
    s.slab('stone', [[-2.5, CORNICE - 0.05], [2.5, CORNICE - 0.05], [1.95, CORNICE + 1.2], [1.2, CORNICE + 2.5], [-1.2, CORNICE + 2.5], [-1.95, CORNICE + 1.2]], 0.22, DEEP - 0.2, tone(look.stone), EDGE)
    const horn = stroke([[1.9, CORNICE - 0.05], [3.15, CORNICE + 0.75], [4.05, CORNICE + 2.1], [4.0, CORNICE + 3.6], [3.3, CORNICE + 4.9]], [0.72, 0.62, 0.48, 0.29, 0.02], s.lite ? 12 : 22)
    const spur = stroke([[1.6, CORNICE + 0.9], [2.45, CORNICE + 1.9], [2.5, CORNICE + 3.0], [2.05, CORNICE + 3.95]], [0.4, 0.34, 0.2, 0.02], s.lite ? 9 : 16)
    const lick = stroke([[0.75, CORNICE + 2.0], [1.25, CORNICE + 3.0], [0.85, CORNICE + 3.9], [1.15, CORNICE + 4.7]], [0.36, 0.34, 0.2, 0.02], s.lite ? 9 : 16)
    for (const side of [1, -1]) {
      const way = (p: readonly V2[]): readonly V2[] => (side > 0 ? p : mirrored(p))
      s.slab('metal', way(horn), 0.28, DEEP - 0.1, look.bronze, 0.1)
      s.slab('stone', way(spur), 0.42, DEEP - 0.3, tone(look.dressed), 0.07)
      s.slab('metal', way(lick), 0.45, DEEP - 0.36, look.bronze, 0.07)
    }
    s.slab('metal', stroke([[0, CORNICE + 2.0], [-0.3, CORNICE + 3.3], [0.22, CORNICE + 4.4], [0, CORNICE + 5.55]], [0.62, 0.58, 0.32, 0.02], s.lite ? 12 : 20), 0.38, DEEP - 0.24, look.bright, 0.09)
    sign(b, CORNICE + 1.25, 1.1)
  },
  // spread wings under turning rings
  gale(b) {
    const { s, look, tone } = b
    s.slab('stone', [[-2.1, CORNICE - 0.05], [2.1, CORNICE - 0.05], [1.5, CORNICE + 1.5], [0.8, CORNICE + 2.7], [-0.8, CORNICE + 2.7], [-1.5, CORNICE + 1.5]], 0.25, DEEP - 0.3, tone(look.stone), EDGE)
    const feathers = 5
    for (let i = 0; i < feathers; i++) {
      const k = i / (feathers - 1)
      const a = 0.16 + k * 1.02
      const long = 4.35 - k * 0.95
      const [c, d] = [Math.cos(a), Math.sin(a)]
      const root: V2 = [0.75 + 0.2 * (1 - k), CORNICE + 0.35 + k * 1.15]
      const along = (r: number, lift: number): V2 => [root[0] + c * r - d * lift, root[1] + d * r + c * lift]
      const feather = stroke([along(0, 0), along(long * 0.45, 0.06), along(long * 0.8, 0.22), along(long, 0.62)], [0.2, 0.33, 0.27, 0.02], s.lite ? 8 : 14)
      for (const side of [1, -1]) {
        const way = (p: readonly V2[]): readonly V2[] => (side > 0 ? p : mirrored(p))
        // (each lies a little before the one over it)
        s.slab(i % 2 ? 'metal' : 'stone', way(feather), 0.42 + (1 - k) * 0.12, DEEP - 0.42 + (1 - k) * 0.24, i % 2 ? look.bronze : tone(look.dressed), 0.06)
      }
    }
    armillary(b, [0, CORNICE + 4.05, MID], 1.18)
    s.turned('metal', [[0.34, 0], [0.2, 0.2], [0.13, 0.5]], look.bronze, [0, CORNICE + 2.6, MID], 8)
    sign(b, CORNICE + 1.3, 1.1)
  },
}

/** Three bronze rings about a bright ball. */
function armillary({ s, look }: Bench, at: V3, r: number): void {
  const round = s.lite ? 16 : 28
  const tubes = s.lite ? 4 : 6
  s.add('metal', new THREE.TorusGeometry(r, r * 0.075, tubes, round), look.bright, at)
  s.add('metal', new THREE.TorusGeometry(r * 0.86, r * 0.06, tubes, round), look.bronze, at, [1.15, 0.5, 0])
  s.add('metal', new THREE.TorusGeometry(r * 0.74, r * 0.055, tubes, round), look.bronze, at, [-0.95, 0.75, 0])
  s.add('metal', new THREE.IcosahedronGeometry(r * 0.32, s.lite ? 0 : 1), look.bright, at)
}

// ---- the landmarks ---------------------------------------------------------------------------------------------------

/** The top of the pedestal. */
const FOOT = 1.95

function pedestal({ s, look, tone }: Bench): void {
  const w = LANDMARK.half * 2
  s.box('stone', w, UNDER + 0.4, w, [0, (0.4 - UNDER) / 2, 0], tone(look.stone), undefined, EDGE)
  s.box('stone', w * 0.76, 1.1, w * 0.76, [0, 0.95, 0], tone(look.dressed), undefined, EDGE)
  s.box('metal', w * 0.8, 0.12, w * 0.8, [0, 0.47, 0], look.bronze, undefined, 0.03)
  s.box('stone', w * 0.94, 0.26, w * 0.94, [0, FOOT - 0.32, 0], tone(look.stone), undefined, 0.06)
  s.box('stone', w * 0.7, 0.2, w * 0.7, [0, FOOT - 0.1, 0], tone(look.dressed), undefined, 0.05)
  for (const turn of [0, Math.PI / 2, -Math.PI / 2]) s.at([0, 0, 0], () => {
    s.box('glow', w * 0.46, 0.6, 0.06, [0, 0.98, w * 0.38 + 0.01], look.inlay)
    s.slab('metal', lozenge(0, 0.98, 0.26, 0.21), w * 0.38 + 0.02, w * 0.38 + 0.1, look.bright, 0.03)
  }, [0, turn, 0])
}

const SCULPTURES: Readonly<Record<FactionId, (b: Bench) => void>> = {
  // a tapering needle of four stones, bound and tipped with bronze
  stone({ s, look, tone }) {
    const needle = (y0: number, y1: number, r0: number, r1: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, y1 - y0, 4, 1).rotateY(Math.PI / 4).translate(0, (y0 + y1) / 2, 0)
    const wide = (y: number): number => 0.68 - ((y - FOOT) / 5) * 0.27
    for (let i = 0; i < 4; i++) {
      const [y0, y1] = [FOOT + i * 1.25, FOOT + (i + 1) * 1.25]
      s.add('stone', needle(y0, y1 - JOINT, wide(y0), wide(y1)), tone(i % 2 ? look.stone : look.dressed))
      s.add('metal', needle(y1 - 0.13, y1 + 0.05, wide(y1) + 0.07, wide(y1) + 0.06), look.bronze)
    }
    s.add('metal', new THREE.ConeGeometry(0.52, 1.05, 4, 1).rotateY(Math.PI / 4), look.bright, [0, FOOT + 5.55, 0])
  },
  // a spring of three breaking waves
  tide({ s, look, tone }) {
    s.turned('stone', [[0.62, 0], [0.42, 0.3], [0.36, 0.9], [0.6, 1.15], [0.1, 1.2]], tone(look.dressed), [0, FOOT, 0], 14)
    const wave = stroke([[0.02, 1.0], [0.1, 2.5], [0.55, 3.9], [1.35, 4.35], [1.85, 3.8], [1.6, 3.35], [1.3, 3.6]], [0.3, 0.32, 0.3, 0.24, 0.17, 0.1, 0.02], s.lite ? 14 : 24)
    for (let i = 0; i < 3; i++) s.at([0, FOOT, 0], () => s.slab('metal', wave, -0.17, 0.17, i ? look.bronze : look.bright, 0.06), [0, (i * Math.PI * 2) / 3 + Math.PI / 6, 0])
    s.add('metal', new THREE.IcosahedronGeometry(0.36, s.lite ? 0 : 1), look.bright, [0, FOOT + 4.75, 0])
    s.turned('metal', [[0.3, 0], [0.12, 1.4], [0.09, 1.9]], look.bronze, [0, FOOT + 2.8, 0], 8)
  },
  // a bowl with a bronze flame standing in it
  flame({ s, look, tone }) {
    s.turned('stone', [[0.55, 0], [0.34, 0.35], [0.3, 1.0], [0.46, 1.3]], tone(look.stone), [0, FOOT, 0], 10)
    s.turned('metal', [[0.3, 1.2], [0.95, 1.55], [1.15, 2.05], [1.05, 2.1], [0.2, 1.85]], look.bronze, [0, FOOT, 0], 16)
    const tongue = stroke([[0.32, 1.7], [0.85, 2.7], [0.42, 3.7], [0.72, 4.7]], [0.3, 0.36, 0.2, 0.02], s.lite ? 9 : 16)
    const heart = stroke([[0, 1.7], [-0.25, 3.1], [0.2, 4.4], [0, 5.7]], [0.36, 0.44, 0.24, 0.02], s.lite ? 10 : 18)
    for (let i = 0; i < 5; i++) s.at([0, FOOT, 0], () => s.slab('metal', tongue, -0.12, 0.12, i % 2 ? look.bronze : look.bright, 0.05), [0, (i * Math.PI * 2) / 5, 0])
    for (const turn of [0, Math.PI / 2]) s.at([0, FOOT, 0], () => s.slab('metal', heart, -0.11, 0.11, look.bright, 0.05), [0, turn, 0])
  },
  // rings on a slender fluted shaft, and a vane over them
  gale(b) {
    const { s, look, tone } = b
    s.turned('stone', [[0.5, 0], [0.34, 0.25], [0.25, 0.6], [0.2, 2.5], [0.36, 2.75], [0.1, 2.85]], tone(look.dressed), [0, FOOT, 0], 8)
    armillary(b, [0, FOOT + 4.0, 0], 1.12)
    s.turned('metal', [[0.16, 0], [0.07, 0.9], [0, 1.1]], look.bronze, [0, FOOT + 5.1, 0], 8)
  },
}

// ---- putting it together ---------------------------------------------------------------------------------------------

/** One mesh of all the bench's sheets, with the shade of the corners in the colours. */
function merge(sheets: ReadonlyMap<Slot, THREE.BufferGeometry>): THREE.BufferGeometry {
  let n = 0
  for (const g of sheets.values()) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Int8Array(n * 4)
  const col = new Uint8Array(n * 4)
  let at = 0
  for (const [slot, g] of sheets) {
    const finish = FINISH[slot]
    if (finish === undefined) throw new Error(`a gate has no ${slot}`)
    const [p, q, c] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color')]
    for (let i = 0; i < p.count; i++, at++) {
      const [x, y, nx, ny] = [p.getX(i), p.getY(i), q.getX(i), q.getY(i)]
      pos.set([x, y, p.getZ(i)], at * 3)
      nor.set([nx, ny, q.getZ(i)].map((v) => Math.round(v * 127)), at * 4)
      // darker at the foot, on what looks down, and inside the way through
      const inside = Math.abs(x) < HALF + 0.05 && y < SPRING + HALF && nx * x < 0 ? 0.72 : 1
      const shade = (0.7 + 0.3 * Math.min(1, Math.max(0, y / 1.4))) * (ny < -0.4 ? 0.62 : 1) * inside
      col.set([c.getX(i), c.getY(i), c.getZ(i)].map((v) => Math.round(v * 255 * shade)), at * 4)
      col[at * 4 + 3] = finish
    }
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true))
  out.setAttribute('color', new THREE.BufferAttribute(col, 4, true))
  out.computeBoundingSphere()
  return out
}

/** A faction's gate, its landmarks at (`x`, `z`) left and right of the way. `lite`: fewer sides and no chamfers. */
export function carveGate(faction: FactionId, x: number, z: number, lite: boolean): THREE.BufferGeometry {
  const rnd = makeRng(8500 + faction.charCodeAt(0))
  const c = new THREE.Color()
  const s = new Sculptor(lite)
  // no two blocks from the same bed: a little lighter or darker each
  const tone = (hex: number, by = 0.14): number => c.set(hex).multiplyScalar(1 - by / 2 + rnd() * by).getHex()
  const b: Bench = { s, look: LOOKS[faction], faction, tone }
  piers(b)
  ring(b)
  head(b)
  CRESTS[faction](b)
  for (const side of [-1, 1]) s.at([side * x, 0, z], () => {
    pedestal(b)
    SCULPTURES[faction](b)
  }, undefined, side < 0)
  return merge(s.done())
}
