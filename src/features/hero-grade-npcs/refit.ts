// The hero's body laid onto the townsfolk's skeleton (pure). The fighter's file stands with the arms straight out; a citizen
// rests with them hanging, palms to the thighs. Every vertex is carried over once, with the bones it follows from then on.
import { JOINT, type BoneName } from '../../bases/city-details/living-citizens/rig.ts'
import { smooth } from '../../bases/city-details/living-citizens/mesher.ts'

export type P3 = readonly [number, number, number]
/** Three rows of four. */
export type Affine = Float64Array

/** The hero is a hand taller than a citizen; everything across a limb shrinks by the same share. */
export const SCALE = 1.545 / 1.6
/** How far a closed fist sits outside the hand's bone, so that what is held runs through the middle of the fist. */
const FIST_OUT = 0.02

/** How cloth hangs that no leg wears. */
export type Drape = 'none' | 'skirt' | 'cloak'
/** Two bones and the share of the second. */
export type Follow = [BoneName, BoneName, number]

const make = (m: readonly number[], from: P3, to: P3): Affine => {
  const a = new Float64Array(12)
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) a[r * 4 + c] = m[r * 3 + c]
    a[r * 4 + 3] = to[r] - (m[r * 3] * from[0] + m[r * 3 + 1] * from[1] + m[r * 3 + 2] * from[2])
  }
  return a
}
const mulM = (a: readonly number[], b: readonly number[]): number[] => {
  const o = new Array<number>(9)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
  return o
}
export const place = (a: Affine, p: P3): [number, number, number] => [
  a[0] * p[0] + a[1] * p[1] + a[2] * p[2] + a[3], a[4] * p[0] + a[5] * p[1] + a[6] * p[2] + a[7], a[8] * p[0] + a[9] * p[1] + a[10] * p[2] + a[11],
]
const aim = (a: Affine, p: P3): [number, number, number] => [a[0] * p[0] + a[1] * p[1] + a[2] * p[2], a[4] * p[0] + a[5] * p[1] + a[6] * p[2], a[8] * p[0] + a[9] * p[1] + a[10] * p[2]]
const len = (v: P3): number => Math.hypot(v[0], v[1], v[2])
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
/** Turn by `angle` about a unit axis. */
const spin = ([x, y, z]: P3, angle: number): number[] => {
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]
}

/** One limb bone: turned the shortest way from the hero's direction to the citizen's, stretched to its length, `k` across. */
function limb(h0: P3, h1: P3, c0: P3, c1: P3, k: number): Affine {
  const a = sub(h1, h0), b = sub(c1, c0), la = len(a), lb = len(b)
  const u: P3 = [a[0] / la, a[1] / la, a[2] / la], v: P3 = [b[0] / lb, b[1] / lb, b[2] / lb]
  const x: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = len(x)
  const turn = s < 1e-6 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : spin([x[0] / s, x[1] / s, x[2] / s], Math.atan2(s, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))
  const g = lb / la - k
  const stretch = [k + g * u[0] * u[0], g * u[0] * u[1], g * u[0] * u[2], g * u[1] * u[0], k + g * u[1] * u[1], g * u[1] * u[2], g * u[2] * u[0], g * u[2] * u[1], k + g * u[2] * u[2]]
  return make(mulM(turn, stretch), h0, c0)
}

type Zone = 'trunk' | 'armL' | 'armR' | 'legL' | 'legR'
interface Carry { map: Affine; bone: BoneName; zone: Zone }

const TRUNK: Readonly<Record<string, BoneName>> = {
  root: 'pelvis', pelvis: 'pelvis', spine_01: 'spine', spine_02: 'chest', spine_03: 'chest', clavicle_l: 'chest', clavicle_r: 'chest', neck_01: 'neck', Head: 'head',
}
/** How far each finger joint closes in a fist, and at rest (radians, knuckle first). */
const FIST = [1.3, 1.55, 0.95] as const, EASY = [0.2, 0.32, 0.22] as const

export interface Refit {
  /** the hero's bones by name */
  carries: ReadonlyMap<string, Carry>
  shoulder: Readonly<Record<'armL' | 'armR', { from: P3; trunk: P3; to: P3; along: number }>>
}

export interface Grips { left: number; right: number }

/**
 * `joints`: where the hero's bones sit in the file's own pose; `parents`: each bone's parent, so that a cloth bone nobody
 * lists moves as what it hangs from does. `grips` 0 an open hand .. 1 a fist.
 */
export function refit(joints: ReadonlyMap<string, P3>, parents: ReadonlyMap<string, string>, grips: Grips): Refit {
  const j = (n: string): P3 => {
    const p = joints.get(n)
    if (!p) throw new Error(`The hero has no ${n}`)
    return p
  }
  const carries = new Map<string, Carry>()
  const head = j('Head')
  const trunk = make([SCALE, 0, 0, 0, SCALE, 0, 0, 0, SCALE], head, [0, JOINT.head[1], JOINT.head[2]])
  for (const [n, bone] of Object.entries(TRUNK)) carries.set(n, { map: trunk, bone, zone: 'trunk' })
  const shoulder = {} as Record<'armL' | 'armR', { from: P3; trunk: P3; to: P3; along: number }>
  for (const [side, S, s] of [['l', 'L', 1], ['r', 'R', -1]] as const) {
    const zone = `arm${S}` as const, grip = s === 1 ? grips.left : grips.right
    const up = j(`upperarm_${side}`), low = j(`lowerarm_${side}`), hand = j(`hand_${side}`)
    const cu = JOINT[`arm${S}`], cl = JOINT[`fore${S}`], ch = JOINT[`hand${S}`]
    const upper = limb(up, low, cu, cl, SCALE)
    carries.set(`upperarm_${side}`, { map: upper, bone: `arm${S}`, zone })
    carries.set(`lowerarm_${side}`, { map: limb(low, hand, cl, ch, SCALE), bone: `fore${S}`, zone })
    shoulder[zone] = { from: up, trunk: place(trunk, up), to: cu, along: len(sub(cl, cu)) / len(sub(low, up)) }
    // (an arm straight out to the side, turned down: its palm comes to face the thigh)
    const down = mulM(spin([0, 0, 1], -s * Math.PI / 2), [SCALE, 0, 0, 0, SCALE, 0, 0, 0, SCALE])
    const palm = make(down, hand, [ch[0] + s * FIST_OUT * grip, ch[1], ch[2]])
    const bone: BoneName = `hand${S}`
    carries.set(`hand_${side}`, { map: palm, bone, zone })
    const chain = (names: readonly string[], axis: P3, angles: readonly number[]): void => {
      let turned = [1, 0, 0, 0, 1, 0, 0, 0, 1], at: P3 = [0, 0, 0], was: P3 | null = null
      names.forEach((n, i) => {
        const p = joints.get(n)
        if (!p) return
        // (each joint is carried by the ones before it)
        at = was ? [at[0] + turned[0] * (p[0] - was[0]) + turned[1] * (p[1] - was[1]) + turned[2] * (p[2] - was[2]), at[1] + turned[3] * (p[0] - was[0]) + turned[4] * (p[1] - was[1]) + turned[5] * (p[2] - was[2]), at[2] + turned[6] * (p[0] - was[0]) + turned[7] * (p[1] - was[1]) + turned[8] * (p[2] - was[2])] : p
        was = p
        turned = mulM(turned, spin(axis, angles[i] ?? 0))
        carries.set(n, { map: make(mulM(down, turned), p, place(palm, at)), bone, zone })
      })
    }
    const curl = (i: number, more: number): number => (EASY[i] + (FIST[i] - EASY[i]) * grip) * more
    ;['index', 'middle', 'ring', 'pinky'].forEach((f, n) => chain([1, 2, 3].map((i) => `${f}_0${i}_${side}`).concat(`${f}_04_leaf_${side}`), [0, 0, -s], [0, 1, 2].map((i) => curl(i, 0.94 + n * 0.04))))
    // The thumb folds over the fingers.
    chain([1, 2, 3].map((i) => `thumb_0${i}_${side}`).concat(`thumb_04_leaf_${side}`), unit([0.95, -s * 0.25, s * 0.15]), [0.1 + 0.5 * grip, 0.1 + 0.5 * grip, 0.08 + 0.5 * grip])

    const leg = `leg${S}` as const, th = j(`thigh_${side}`), ca = j(`calf_${side}`), fo = j(`foot_${side}`)
    const ankle: P3 = [JOINT[`foot${S}`][0], fo[1] * SCALE + 0.008, fo[2] * SCALE + 0.05]
    const hip: P3 = [JOINT[`thigh${S}`][0] + s * 0.008, JOINT[`thigh${S}`][1], th[2] * SCALE + 0.03], knee: P3 = [hip[0], JOINT[`shin${S}`][1] + 0.012, hip[2]]
    carries.set(`thigh_${side}`, { map: limb(th, ca, hip, knee, SCALE), bone: `thigh${S}`, zone: leg })
    carries.set(`calf_${side}`, { map: limb(ca, fo, knee, ankle, SCALE), bone: `shin${S}`, zone: leg })
    // The sole stays flat on the ground.
    const flat = make([SCALE, 0, 0, 0, SCALE, 0, 0, 0, SCALE], fo, ankle)
    for (const n of [`foot_${side}`, `ball_${side}`]) carries.set(n, { map: flat, bone: `foot${S}`, zone: leg })
  }
  for (const n of joints.keys()) {
    if (carries.has(n)) continue
    let up = parents.get(n)
    while (up && !carries.has(up)) up = parents.get(up)
    carries.set(n, carries.get(up ?? 'pelvis')!)
  }
  return { carries, shoulder }
}

function unit(v: P3): P3 {
  const l = len(v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

export interface Carried { p: [number, number, number]; n: [number, number, number]; follow: Follow }

/** One vertex of the hero, as the citizen wears it. */
export function carry(r: Refit, p: P3, n: P3, bones: readonly (readonly [string, number])[], drape: Drape): Carried {
  const at: [number, number, number] = [0, 0, 0], to: [number, number, number] = [0, 0, 0]
  let sum = 0, arm = 0, zone: 'armL' | 'armR' | null = null
  const share = new Map<BoneName, number>()
  const got: [Carry, number][] = []
  for (const [b, w] of bones) {
    const c = r.carries.get(b)
    if (!c || !(w > 0)) continue
    got.push([c, w])
    sum += w
    share.set(c.bone, (share.get(c.bone) ?? 0) + w)
    if (c.zone === 'armL' || c.zone === 'armR') {
      arm += w
      zone = c.zone
    }
  }
  if (!sum) {
    got.push([r.carries.get('spine_03')!, 1])
    sum = 1
    share.set('chest', 1)
  }
  arm /= sum
  if (zone && arm > 0 && arm < 0.999) {
    // Between trunk and arm the shoulder is turned as a joint turns, round its middle: averaged places would cave it in.
    const q = r.shoulder[zone], s = zone === 'armL' ? 1 : -1
    const d = sub(p, q.from), m = mulM(spin([0, 0, 1], (-s * arm * Math.PI) / 2), [SCALE + (q.along - SCALE) * arm, 0, 0, 0, SCALE, 0, 0, 0, SCALE])
    for (let i = 0; i < 3; i++) {
      at[i] = q.trunk[i] + (q.to[i] - q.trunk[i]) * arm + m[i * 3] * d[0] + m[i * 3 + 1] * d[1] + m[i * 3 + 2] * d[2]
      to[i] = m[i * 3] * n[0] + m[i * 3 + 1] * n[1] + m[i * 3 + 2] * n[2]
    }
  } else for (const [c, w] of got) {
    const a = place(c.map, p), b = aim(c.map, n)
    for (let i = 0; i < 3; i++) {
      at[i] += (a[i] * w) / sum
      to[i] += (b[i] * w) / sum
    }
  }
  const l = len(to) || 1
  const follow: Follow = drape !== 'none' && arm < 0.5 ? hang(drape, at) ?? two(share) : two(share)
  return { p: at, n: [to[0] / l, to[1] / l, to[2] / l], follow }
}

/** The two bones that matter most. */
function two(share: ReadonlyMap<BoneName, number>): Follow {
  let a: BoneName = 'pelvis', b: BoneName | null = null, wa = 0, wb = 0
  for (const [n, w] of share) {
    if (w > wa) {
      b = wa ? a : null
      wb = wa
      a = n
      wa = w
    } else if (w > wb) {
      b = n
      wb = w
    }
  }
  return b ? [a, b, wb / (wa + wb)] : [a, a, 0]
}

/** How far the cloth over a thigh goes with it: less, and a knee comes through. */
const THIGH = 0.97

/** Cloth below the belt lies on whichever thigh is under it and swings free between them; a cloak hangs from the shoulders.
 *  (The townsfolk's own skirts only swing: theirs stand far enough off the legs.) */
function hang(drape: Drape, [x, y, z]: P3): Follow | null {
  if (drape === 'cloak') return y > 1.32 ? ['chest', 'cloakUp', smooth(1.42, 1.32, y)] : ['cloakUp', 'cloakLow', smooth(1.2, 0.8, y)]
  if (y > 0.985) return null
  return [z >= 0 ? 'skirtF' : 'skirtB', x >= 0 ? 'thighL' : 'thighR', THIGH * smooth(0.985, 0.86, y) * smooth(0, 0.1, Math.abs(x))]
}

