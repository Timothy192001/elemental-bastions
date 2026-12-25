// A slim wrap round each wrist, in the hero's faction: it closes the bare gap between bracer and hand. Measured on the body
// that wears it (gear-shape.ts, as the character designer's armour is), one mesh and one material for both wrists.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { ARM, GearMesh, Hull, armAt, mix, roundArm, smooth, type Look, type P3 } from '../../game/gear-shape.ts'

export interface WrapLook {
  /** turns of cloth, how far each leans (m), and its two colours */
  turns: number
  lean: number
  cloth: readonly [number, number]
  /** the cord over them: its colour, how thick (m), and how many times it swings along the arm on its way round */
  cord: number
  thick: number
  swings: number
  /** the bead on the back of the wrist: colour, breadth and height (m) */
  bead: number
  size: readonly [number, number]
}

export const WRAPS: Readonly<Record<FactionId, WrapLook>> = {
  // charred cloth, a scarlet cord that licks up and down, a brass stud
  flame: { turns: 3, lean: 0.002, cloth: [0x3a2422, 0x4a2a24], cord: 0xb5301c, thick: 0.0019, swings: 7, bead: 0xc8963c, size: [0.0062, 0.0042] },
  // sea-blue cloth, a pale cord in slow waves, a pearl
  tide: { turns: 3, lean: 0.001, cloth: [0x27496e, 0x34608a], cord: 0xb4c8d4, thick: 0.0016, swings: 4, bead: 0xc6d0d4, size: [0.0052, 0.0052] },
  // coarse hemp, two thick turns of rope, a flat river stone
  stone: { turns: 2, lean: 0, cloth: [0x4a3d2a, 0x554732], cord: 0x8f7444, thick: 0.0028, swings: 0, bead: 0x77766f, size: [0.0092, 0.0036] },
  // light linen crossed over itself, a saffron thread
  gale: { turns: 4, lean: 0.005, cloth: [0xcfc3a6, 0xbfb08d], cord: 0xd9772a, thick: 0.0014, swings: 2, bead: 0xd9a04a, size: [0.0046, 0.0036] },
}

/** Where they lie: out along the arm (m from the middle of the body); the wrist joint is at 0.706. */
export const SPAN = { from: 0.68, to: 0.713 } as const
/** No wrist is thicker than this (m): what reaches further is the ball of the thumb, or an armour's own cuff. */
const WIDEST = 0.05
const LIFT = 0.0036

/** A point of the body: [place, its material, its bones and their shares]. */
export interface SkinPoint {
  p: P3
  material: string
  bones: [string, number][]
}

/** A hand's own leather is this thin about the wrist (m); a bracer, of the same leather, is thicker and ends at `BRACER`. */
const THIN = 0.035
const BRACER = 0.712

/**
 * What the wrap goes round: the wrist and the linen or leather on the hand, but neither bracer nor sleeve (it is tucked into
 * those). Told by material and measure: an outfit that leaves a piece off (`leaveOff`) has lost the names of its parts.
 */
export function wristPoints(skin: readonly SkinPoint[]): SkinPoint[] {
  return skin.filter((s) => {
    const [x] = s.p
    const r = roundArm(s.p)[2]
    if (!(s.material === 'skin' || s.material === 'wrap' || (s.material === 'leather' && (x > BRACER || r < THIN)))) return false
    return x > SPAN.from - 0.03 && x < SPAN.to + 0.02 && r < WIDEST && s.bones.reduce((n, [b, w]) => n + (/^thumb/.test(b) ? w : 0), 0) < 0.5
  })
}

/** Both wrists as one shape, bound to `bones` (the skeleton's names in order); null where there is no wrist to be found. */
export function wrapGeometry(points: readonly SkinPoint[], bones: readonly string[], faction: FactionId): THREE.BufferGeometry | null {
  if (points.length < 12) return null
  const look = WRAPS[faction]
  const wrist = new Hull(points.map((s) => ({ ...s, part: s.material })), roundArm, SPAN.from - 0.02, SPAN.to + 0.01, 0.006, 32, 1)
  const g = new GearMesh()
  const cols = 24
  const cloth = (i: number): Look => ({ kind: 'cloth', color: look.cloth[i % 2] })
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const hang = (p: P3): Record<string, number> => {
      const h = smooth(0.692, 0.728, Math.abs(p[0]))
      return { [`lowerarm${L}`]: 1 - h, [`hand${L}`]: h }
    }
    const out = (p: P3): P3 => [0, p[1] - ARM.y, p[2] - ARM.z]
    const at = (x: number, a: number, lift: number): P3 => armAt(s, x, a, wrist.r(x, a) + lift)
    const width = (SPAN.to - SPAN.from) / look.turns
    for (let i = 0; i < look.turns; i++) {
      const x = SPAN.from + i * width
      const lean = (i % 2 ? -1 : 1) * look.lean
      const row = (dx: number, lift: number): P3[] => Array.from({ length: cols }, (_, c) => {
        const a = (c / cols) * 360
        return at(x + dx + lean * Math.cos((a * Math.PI) / 180), a, lift)
      })
      // (each turn laps over the last: tucked in at one edge, a soft lip at the other)
      g.plate([row(0, 0.002), row(width * 0.2, LIFT * 0.85), row(width * 0.75, LIFT * 1.1), row(width * 1.12 + look.lean * 2, LIFT * 0.6)], cloth(i), hang, out, {
        loop: true, thick: 0.0016, back: false, shade: (r, c) => [0.55, 0.96, 1.04, 0.86][r] * (0.95 + 0.05 * Math.sin(c * 2.6 + i * 1.9)),
      })
    }
    const mid = mix(SPAN.from, SPAN.to, 0.56)
    const cord = (x: number, swing: number, phase: number): void => {
      const n = look.swings ? look.swings * 8 : cols
      g.tube(Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 360
        return at(x + swing * Math.sin((a * Math.PI) / 180 * look.swings + phase), a, LIFT * 1.1 + look.thick * 0.5 + 0.0008)
      }), look.swings ? look.thick : (i) => look.thick * (0.9 + 0.14 * (i % 2)), { kind: 'cloth', color: look.cord }, hang, { loop: true, sides: 5 })
    }
    if (look.swings) cord(mid, 0.0055, 0)
    else for (const d of [-0.004, 0.0035]) cord(mid + d, 0, 0)
    if (look.swings === 2) cord(mid, 0.0055, Math.PI)
    const bead = at(mid, 0, LIFT + look.thick)
    g.dome(bead, out(bead), look.size[0], look.size[1], { kind: 'metal', color: look.bead }, hang, 10)
  }
  const made = g.build(bones, [])
  // (cord, cloth and bead share their points: one list of triangles, one draw call)
  const geo = made.cloth!
  geo.setIndex([...g.idx.cloth, ...g.idx.metal])
  return geo
}

/** Is there armour on these wrists already? `skins`: what was put on the body besides its own clothes. */
export function covered(skins: readonly THREE.BufferGeometry[]): boolean {
  for (const g of skins) {
    const pos = g.getAttribute('position')
    const n = g.index ? g.index.count : pos.count
    for (let k = 0; k < n; k++) {
      const i = g.index ? g.index.getX(k) : k
      const x = Math.abs(pos.getX(i))
      if (x > SPAN.from && x < SPAN.to && Math.hypot(pos.getY(i) - ARM.y, pos.getZ(i) - ARM.z) < 0.09) return true
    }
  }
  return false
}
