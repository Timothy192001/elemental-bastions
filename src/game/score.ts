// The music score (MASTER_PLAN 4.5). Pure: the mood of the match and, for each step of the beat, which
// instrument plays which note. music.ts turns these events into sound.
//
// Direction: a small traditional Japanese ensemble in the "in" scale on D (D Eb G A C): a low drone, koto
// (plucked zither), shakuhachi (bamboo flute), shime-daiko (small high drum) and taiko (big drums).
// Calm while exploring; drums and flute build in fights; the match state colours it.

// 'storm' (9.7): the Harmony Storm is up near you: the whole ensemble, the four-note storm chord, a koto tremolo.
// Fortress Siege (10.12): 'march' while the war band advances through the outer lines (taiko and shime on a
// steady beat, at one tempo whatever the fight), 'walls' at the curtain wall and in the bailey (the whole
// ensemble, the heavy drums), and the existing 'final' at the keep.
export type MatchMood = 'even' | 'winning' | 'losing' | 'final' | 'storm' | 'march' | 'walls'
export type Instrument = 'drone' | 'koto' | 'flute' | 'taiko' | 'shime'

export interface Mood {
  tension: number // 0 exploring .. 1 full battle
  state: MatchMood
}

export interface NoteEvent {
  inst: Instrument
  hz: number
  steps: number // length in steps
  vel: number // 0..1
}

// D in-sen: D Eb G A C over three octaves (Hz).
export const SCALE = [73.42, 77.78, 98.0, 110.0, 130.81, 146.83, 155.56, 196.0, 220.0, 261.63, 293.66, 311.13, 392.0, 440.0, 523.25, 587.33, 622.25, 783.99]
export const D2 = 0
export const D3 = 5
export const D4 = 10

export const SCORE = {
  stepsPerBar: 16,
  barsPerPhrase: 8,
  // Seconds per step (a 16th note) exploring and in full battle; fire plays a little faster, earth slower.
  stepCalm: 0.21,
  stepBattle: 0.15,
  elementTempo: { fire: 0.92, air: 0.96, water: 1.04, earth: 1.08 } as Record<string, number>,
  // How fast the music follows the fight: rising quickly, settling slowly (per second).
  rise: 1.6,
  fall: 0.25,
  // Tension from fighting near you: this many foes within `near` metres is full battle.
  near: 18,
  fullFoes: 4,
}

// Layer loudness for a mood (0..1). Exploring: drone and sparse koto, a distant flute now and then.
// Fighting: taiko and shime come in, the flute plays its phrases. Losing is darker, winning brighter,
// the final core brings everything in.
export function layers(m: Mood): Record<Instrument, number> {
  const t = clamp01(m.tension)
  const final = m.state === 'final' ? 1 : 0
  const losing = m.state === 'losing' ? 1 : 0
  if (m.state === 'storm') return { drone: 1, koto: 0.85, flute: 1, taiko: 1, shime: 1 }
  if (m.state === 'walls') return { drone: 1, koto: 0.6, flute: 0.95, taiko: 1, shime: 1 }
  if (m.state === 'march') return { drone: 0.7, koto: 0.6 - 0.15 * t, flute: clamp01(0.3 + 0.5 * t), taiko: 0.75 + 0.25 * t, shime: 0.7 + 0.3 * t }
  return {
    drone: 0.8 + 0.2 * losing,
    koto: 0.75 - 0.25 * t,
    flute: clamp01(0.3 + 0.6 * t + 0.2 * final),
    taiko: clamp01(smooth((t - 0.2) / 0.6) + 0.35 * final),
    shime: clamp01(smooth((t - 0.45) / 0.45) + 0.2 * final),
  }
}

export function stepSeconds(m: Mood, element: string): number {
  if (m.state === 'storm') return SCORE.stepBattle * STORM_MUSIC.tempo * (SCORE.elementTempo[element] ?? 1)
  if (m.state === 'march') return MARCH.step * (SCORE.elementTempo[element] ?? 1)
  if (m.state === 'walls') return SCORE.stepBattle * (SCORE.elementTempo[element] ?? 1)
  const t = clamp01(m.tension + (m.state === 'final' ? 0.25 : 0))
  return (SCORE.stepCalm + (SCORE.stepBattle - SCORE.stepCalm) * t) * (SCORE.elementTempo[element] ?? 1)
}

// The Harmony Storm's music (9.7): a little faster than full battle; the storm chord is the "in" scale's
// D, G, A, C (one note for each element's colour) over the low D, struck every bar; the koto runs up and
// down the chord on every step; the drums drive.
export const STORM_MUSIC = {
  tempo: 0.9,
  chord: [D2, 7, 8, 9, 10] as readonly number[],
  /** The koto tremolo's run over the chord, an octave up (scale indexes). */
  run: [10, 12, 13, 14, 15, 14, 13, 12] as readonly number[],
}

/** The march (10.12): one steady tempo between calm and battle, the drums on every beat. */
export const MARCH = { step: 0.18 }

export interface MoodInputs {
  foesNear: number // living foes within SCORE.near of the player
  threat: boolean // own core under attack recently, or the player close to death
  ownCore: number // own core hp share 0..1 (0 = broken)
  rivalCoresLeft: number // rival cores still standing
  rivalCores: number // rival cores at the start
}

// The fight level the music aims for, and the match state.
export function moodTarget(i: MoodInputs): Mood {
  const fight = Math.min(1, i.foesNear / SCORE.fullFoes)
  const tension = Math.max(fight, i.threat ? 1 : 0)
  let state: MatchMood = 'even'
  if (i.ownCore > 0 && i.rivalCoresLeft === 1 && i.rivalCores > 1) state = 'final'
  else if (i.ownCore < 0.4) state = 'losing'
  else if (i.rivalCoresLeft < i.rivalCores && i.ownCore > 0.6) state = 'winning'
  return { tension, state }
}

// Eases the current tension toward the target: fights pull the music up fast, calm lets it settle slowly.
export function easeTension(current: number, target: number, dt: number): number {
  const rate = target > current ? SCORE.rise : SCORE.fall
  return current + (target - current) * Math.min(1, dt * rate)
}

// A small fixed random stream from the step number, so the same step always plays the same way.
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

// Koto figures (scale degrees above D3) per phrase bar; winning lifts them, losing drops them.
const KOTO_FIGURES = [
  [0, 2, 3, 4, 3, 2],
  [0, 1, 3, 2, 0, -1],
  [2, 3, 5, 4, 3, 2],
  [0, 2, 1, 0, -2, -1],
]
// Flute phrases: [step in the bar, scale degree above D4, length in steps].
const FLUTE_PHRASES: [number, number, number][][] = [
  [[0, 0, 6], [6, 1, 2], [8, 3, 8]],
  [[0, 3, 4], [4, 2, 4], [8, 1, 3], [11, 0, 5]],
  [[2, -1, 4], [6, 0, 10]],
  [[0, 3, 3], [3, 4, 3], [6, 5, 6], [12, 3, 4]],
]
// Taiko patterns over a bar (1 = hit, 2 = accent); shime fills the off-beats.
const TAIKO = [2, 0, 0, 0, 1, 0, 0, 1, 2, 0, 1, 0, 1, 0, 0, 0]
const TAIKO_FINAL = [2, 0, 1, 0, 2, 0, 1, 1, 2, 0, 1, 0, 2, 1, 1, 1]
const SHIME = [0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1]
// The march: the big drum on each beat (accents on 1 and 3), the shime on every off-beat
const TAIKO_MARCH = [2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 1, 0]
const SHIME_MARCH = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1]

function deg(base: number, d: number): number {
  return SCALE[Math.max(0, Math.min(SCALE.length - 1, base + d))]
}

// Everything that starts on step `n` (counted from the start of the music).
export function stepEvents(n: number, m: Mood): NoteEvent[] {
  const L = layers(m)
  const out: NoteEvent[] = []
  const S = SCORE.stepsPerBar
  const s = n % S
  const bar = Math.floor(n / S)
  const pbar = bar % SCORE.barsPerPhrase
  const lift = m.state === 'winning' || m.state === 'final' || m.state === 'walls' ? 2 : m.state === 'losing' ? -1 : 0
  const r = hash(n)

  if (m.state === 'storm') return stormEvents(s, bar, L, r)

  // drone: a held D (with the fifth above when winning), every two bars
  if (s === 0 && bar % 2 === 0) {
    out.push({ inst: 'drone', hz: SCALE[D2], steps: S * 2, vel: L.drone })
    out.push({ inst: 'drone', hz: m.state === 'losing' ? SCALE[D2 + 1] * 2 : SCALE[D2 + 3], steps: S * 2, vel: L.drone * 0.6 })
  }

  // koto: a figure on the beats, sparser while calm (some steps rest), denser in battle
  const fig = KOTO_FIGURES[pbar % KOTO_FIGURES.length]
  const every = m.tension > 0.5 ? 2 : 4
  if (s % every === 0 && L.koto > 0.05) {
    const i = (s / every + bar) % fig.length
    const rest = m.tension < 0.3 && r < 0.3
    if (!rest) out.push({ inst: 'koto', hz: deg(D3 + lift, fig[i]), steps: 6, vel: L.koto * (s % 8 === 0 ? 1 : 0.75) })
    // a high grace note now and then
    if (s === 12 && r > 0.6) out.push({ inst: 'koto', hz: deg(D4 + lift, fig[(i + 2) % fig.length]), steps: 4, vel: L.koto * 0.5 })
  }

  // flute: a phrase every other bar while calm (if the dice allow), every bar in battle
  const fluteBar = m.tension > 0.45 || m.state === 'walls' ? true : bar % 2 === 1 && hash(bar * 7 + 3) < 0.4 + L.flute * 0.6
  if (fluteBar && L.flute > 0.05) {
    const phrase = FLUTE_PHRASES[(bar + (m.state === 'losing' ? 2 : 0)) % FLUTE_PHRASES.length]
    for (const [at, d, len] of phrase) {
      if (at === s) out.push({ inst: 'flute', hz: deg(D4 + Math.min(lift, 1), d), steps: len, vel: L.flute })
    }
  }

  // drums
  const pat = m.state === 'final' ? TAIKO_FINAL : m.state === 'walls' ? TAIKO_STORM : m.state === 'march' ? TAIKO_MARCH : TAIKO
  if (pat[s] > 0 && L.taiko > 0.03) out.push({ inst: 'taiko', hz: pat[s] === 2 ? 52 : 68, steps: 4, vel: L.taiko * (pat[s] === 2 ? 1 : 0.65) })
  const shime = m.state === 'march' ? SHIME_MARCH : SHIME
  if (shime[s] > 0 && L.shime > 0.03) out.push({ inst: 'shime', hz: 330, steps: 1, vel: L.shime * (0.6 + 0.4 * r) })

  return out
}

const TAIKO_STORM = [2, 0, 1, 1, 2, 0, 1, 0, 2, 1, 1, 0, 2, 1, 2, 1]

// One step of the Harmony Storm's music.
function stormEvents(s: number, bar: number, L: Record<Instrument, number>, r: number): NoteEvent[] {
  const out: NoteEvent[] = []
  const S = SCORE.stepsPerBar
  if (s === 0) for (const i of STORM_MUSIC.chord) out.push({ inst: 'drone', hz: SCALE[i], steps: S, vel: L.drone * (i === D2 ? 1 : 0.55) })
  const run = STORM_MUSIC.run
  out.push({ inst: 'koto', hz: SCALE[run[(s + bar * 3) % run.length]], steps: 2, vel: L.koto * (s % 4 === 0 ? 0.9 : 0.55) })
  // the flute holds a high call over two bars
  if (s === 0 && bar % 2 === 0) out.push({ inst: 'flute', hz: SCALE[15], steps: 12, vel: L.flute })
  if (s === 12 && bar % 2 === 0) out.push({ inst: 'flute', hz: SCALE[17], steps: 4, vel: L.flute * 0.9 })
  if (s === 0 && bar % 2 === 1) out.push({ inst: 'flute', hz: SCALE[16], steps: 16, vel: L.flute * 0.85 })
  const t = TAIKO_STORM[s]
  if (t > 0) out.push({ inst: 'taiko', hz: t === 2 ? 50 : 66, steps: 4, vel: L.taiko * (t === 2 ? 1 : 0.7) })
  if (s % 2 === 1) out.push({ inst: 'shime', hz: 330, steps: 1, vel: L.shime * (0.6 + 0.4 * r) })
  return out
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
}

function smooth(v: number): number {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}
