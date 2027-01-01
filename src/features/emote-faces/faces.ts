// What the face does in each emote, as keys on the emote's own clock (`hero-emotes/emotes.ts`). Pure, and no garbage.
import { mix, smooth } from '../../game/motion-math.ts'
import type { EmoteId } from '../hero-emotes/emotes.ts'
import { CHANNELS, type Channel, type Weights } from '../hero-facial-expressions/face-shape.ts'

/** [second, what the face shows there]. A channel that is left out is at rest. `yaw`, `pitch`: + to their left, + up. */
export type FaceKey = readonly [number, Partial<Weights>]

const EASE: Partial<Weights> = { lid: 0.1, knit: -0.22, inner: 0.06, smileL: 0.13, smileR: 0.13 }
const CLENCH: Partial<Weights> = { lid: 0.12, lower: 0.85, knit: 1, press: 0.9, jaw: 1, stretch: 0.3 }

export const FACES: Partial<Record<EmoteId, readonly FaceKey[]>> = {
  // the eyes go down before the back does, and come up again with a small smile
  bow: [
    [0, EASE],
    [0.4, { lid: 0.42, press: 0.25, pitch: -0.07 }],
    [0.9, { lid: 0.72, press: 0.25, pitch: -0.08 }],
    [1.65, { lid: 0.72, press: 0.2, pitch: -0.08 }],
    [2.15, { lid: 0.12, smileL: 0.4, smileR: 0.45, inner: 0.15 }],
    [2.9, { lid: 0.1, smileL: 0.5, smileR: 0.58, inner: 0.1, lower: 0.15 }],
  ],
  // set and level while fist meets palm, the lids with the nod, then warmth
  salute: [
    [0, EASE],
    [0.55, { lid: 0.06, knit: 0.42, press: 0.5, jaw: 0.5, lower: 0.2 }],
    [1.2, { lid: 0.5, knit: 0.2, press: 0.45, jaw: 0.3, pitch: -0.04 }],
    [1.6, { lid: 0.45, knit: 0.1, press: 0.3, pitch: -0.04 }],
    [2.05, { lid: 0.1, smileL: 0.5, smileR: 0.62, lower: 0.2 }],
    [2.9, { lid: 0.1, smileL: 0.55, smileR: 0.68, lower: 0.2 }],
  ],
  // clenched with each of the two squeezes, let go between them, and a grin about it afterwards
  flex: [
    [0, EASE],
    [0.45, { lid: 0.08, lower: 0.35, knit: 0.5, press: 0.5, jaw: 0.6 }],
    [0.85, CLENCH],
    [1.25, { lid: 0.08, lower: 0.3, knit: 0.15, smileL: 0.35, smileR: 0.55 }],
    [1.65, CLENCH],
    [2.05, CLENCH],
    [2.45, { lid: 0.12, lower: 0.45, knit: -0.2, smileL: 0.75, smileR: 1 }],
    [3.1, { lid: 0.12, lower: 0.4, knit: -0.2, smileL: 0.7, smileR: 0.95 }],
  ],
  // gathered at the hip, fierce as the fist goes up, the eyes after it
  kindle: [
    [0, EASE],
    [0.42, { lid: 0.2, lower: 0.5, knit: 0.75, press: 0.7, jaw: 0.8, yaw: -0.06, pitch: -0.05 }],
    [0.8, { lower: 0.6, knit: 1, press: 0.35, jaw: 1, stretch: 0.45, yaw: -0.1, pitch: 0.08 }],
    [1.3, { lower: 0.4, knit: 0.6, press: 0.4, jaw: 0.6, yaw: -0.08, pitch: 0.07 }],
    [1.85, { lid: 0.06, lower: 0.35, knit: 0.1, smileL: 0.3, smileR: 0.8 }],
    [2.7, { lid: 0.08, lower: 0.3, smileL: 0.3, smileR: 0.75 }],
  ],
  // at peace, the eyes going across with the hands
  'tidal-sweep': [
    [0, EASE],
    [0.65, { lid: 0.24, knit: -0.3, inner: 0.15, smileL: 0.2, smileR: 0.2, yaw: 0.15, pitch: -0.04 }],
    [1.65, { lid: 0.24, knit: -0.3, inner: 0.15, smileL: 0.3, smileR: 0.3, yaw: -0.15, pitch: -0.04 }],
    [2.45, { lid: 0.62, knit: -0.3, inner: 0.15, smileL: 0.42, smileR: 0.42, pitch: -0.05 }],
    [3.4, { lid: 0.12, knit: -0.22, inner: 0.08, smileL: 0.5, smileR: 0.5 }],
  ],
  // the jaw takes each meeting of the knuckles, and stays set
  bedrock: [
    [0, EASE],
    [0.45, { lid: 0.06, lower: 0.3, knit: 0.6, press: 0.4, jaw: 0.4 }],
    [0.72, CLENCH],
    [1.05, { lid: 0.06, lower: 0.35, knit: 0.6, press: 0.35, jaw: 0.5 }],
    [1.32, CLENCH],
    [2, { lid: 0.06, lower: 0.5, knit: 0.8, press: 0.7, jaw: 1 }],
    [2.9, { lid: 0.1, lower: 0.15, knit: 0.05, press: 0.25, smileL: 0.3, smileR: 0.4 }],
  ],
  // the eyes close as the face lifts into the wind, and open with a smile
  'open-sky': [
    [0, EASE],
    [0.5, { lid: 0.35, knit: -0.2, inner: 0.2, pitch: -0.03 }],
    [1.2, { lid: 1, knit: -0.35, inner: 0.4, smileL: 0.45, smileR: 0.45 }],
    [2.25, { lid: 1, knit: -0.35, inner: 0.45, smileL: 0.7, smileR: 0.7 }],
    [2.7, { lid: 0.1, knit: -0.3, inner: 0.25, smileL: 0.7, smileR: 0.72, lower: 0.2, pitch: 0.03 }],
    [3.4, { lid: 0.1, knit: -0.25, inner: 0.12, smileL: 0.6, smileR: 0.62, lower: 0.15 }],
  ],
}

const N = CHANNELS.length
const LID = CHANNELS.indexOf('lid')
const LOWER = CHANNELS.indexOf('lower')
/** the same keys as plain rows of numbers */
const ROWS = new Map<string, { at: Float32Array; to: Float32Array }>()
for (const [id, keys] of Object.entries(FACES)) {
  const at = new Float32Array(keys.length)
  const to = new Float32Array(keys.length * N)
  for (let i = 0; i < keys.length; i++) {
    at[i] = keys[i][0]
    for (let c = 0; c < N; c++) to[i * N + c] = keys[i][1][CHANNELS[c]] ?? 0
  }
  ROWS.set(id, { at, to })
}

/** The face of `emote` at its second `t`, laid over `w` by `k` (0..1). `blink`: the clock's own blink goes on over it. */
export function layFace(w: Weights, emote: EmoteId, t: number, k: number, blink: number): void {
  const row = ROWS.get(emote)
  if (!row || !(k > 0)) return
  const { at, to } = row
  const last = at.length - 1
  let i = 0
  while (i < last - 1 && t >= at[i + 1]) i++
  const u = smooth((t - at[i]) / (at[i + 1] - at[i]))
  const a = i * N
  const shut = mix(to[a + LID], to[a + N + LID], u)
  const lid = shut + (1 - shut) * blink
  for (let c = 0; c < N; c++) {
    const name: Channel = CHANNELS[c]
    let v = c === LID ? lid : mix(to[a + c], to[a + N + c], u)
    // (a shut eye has its lower lid where the upper one meets it)
    if (c === LOWER) v *= 1 - lid
    w[name] = mix(w[name], v, k)
  }
}
