// How wide a mouth stands open while a recording plays: read once from the recording itself. Pure. README.md.
import { clamp01, ramp } from '../../game/motion-math.ts'

export const MOUTH = {
  /** pictures of the mouth in a second of a recording */
  rate: 60,
  /** loudness, as a share of the recording's loudest moment: shut below, wide open above */
  loud: [0.07, 0.95],
  /** hisses (s, ch, f) are spoken through the teeth: from so many crossings of zero a second on, and by so much less open */
  hiss: [5200, 9500],
  teeth: 0.65,
  /** s a jaw takes to open and to close */
  open: 0.025,
  close: 0.055,
  /** s in which the voice takes the mouth over from the face, and gives it back */
  take: 0.04,
  give: 0.12,
  /** the longest a mouth follows one recording (s): a dying cry's echo is not held */
  most: 2.4,
  /** with "Reduce motion" on */
  quiet: 0.45,
} as const

/** How wide each kind of recording opens it; the rest (a crowd's yell, blows, steps) is nobody's mouth. */
export function wide(key: string): number {
  if (key.startsWith('say-') || key === 'yes') return 0.8
  if (key === 'effort') return 0.6
  if (key === 'effort-big' || key === 'victory') return 0.95
  if (key === 'pain' || key === 'pain-crowd' || key === 'cry') return 1
  return 0
}

/** Speakers from this seed on are heard but stand nowhere: a siege's commander, the archers of a wall. */
export const NOBODY = 900_000

/** The mouth, 0 shut .. 1 as wide as it goes, `MOUTH.rate` times a second of the recording. */
export function mouthOf(sound: Float32Array, perSecond: number): Float32Array {
  const n = Math.max(1, Math.ceil((sound.length / perSecond) * MOUTH.rate))
  const loud = new Float32Array(n)
  const hiss = new Float32Array(n)
  let top = 0
  for (let k = 0; k < n; k++) {
    const from = Math.floor((k / MOUTH.rate) * perSecond)
    const to = Math.min(sound.length, Math.floor(((k + 1) / MOUTH.rate) * perSecond))
    let sum = 0
    let turns = 0
    for (let i = from; i < to; i++) {
      const v = sound[i]
      sum += v * v
      if (i > from && v < 0 !== sound[i - 1] < 0) turns++
    }
    const many = Math.max(1, to - from)
    loud[k] = Math.sqrt(sum / many)
    hiss[k] = (turns * perSecond) / many
    top = Math.max(top, loud[k])
  }
  if (top < 1e-4) return loud.fill(0)
  let at = 0
  for (let k = 0; k < n; k++) {
    const want = ramp(loud[k] / top, MOUTH.loud[0], MOUTH.loud[1]) * (1 - MOUTH.teeth * ramp(hiss[k], MOUTH.hiss[0], MOUTH.hiss[1]))
    at += (want - at) * (1 - Math.exp(-1 / MOUTH.rate / (want > at ? MOUTH.open : MOUTH.close)))
    loud[k] = at
  }
  return loud
}

/** Between two pictures of it, `t` seconds in; shut before and after. */
export function openAt(mouth: Float32Array, t: number): number {
  const x = t * MOUTH.rate
  const i = Math.floor(x)
  if (i < 0 || i >= mouth.length) return 0
  const a = mouth[i]
  return a + ((i + 1 < mouth.length ? mouth[i + 1] : 0) - a) * (x - i)
}

/** The share of the mouth that is the voice's, `t` seconds into one that lasts `long`. */
export function heldAt(t: number, long: number): number {
  return clamp01(t / MOUTH.take) * clamp01((long - t) / MOUTH.give)
}
