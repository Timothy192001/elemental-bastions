// War comes to the city: the faction's horn, then drums that come in under it and grow with the fight. Everything is
// written here: four short horn calls and one drum part that gains hands, notes and pace as the tension rises.

import type { FactionId } from '../../core/index.ts'
import type { Shot, Synth } from './synth.ts'
import { unit } from './types.ts'

export const WAR = {
  /** s the horn has to itself before the drums come in; s for them to come in, and to die away */
  lead: 1.3,
  rise: 4,
  fall: 6,
  /** share of the city's ambience left at full war */
  bed: 0.45,
  /** beats a minute in the first skirmish and in the last assault */
  bpm: [78, 126] as const,
  /** tension of the first wave, and what each further one adds; s to go from calm to frenzy */
  wave: { first: 0.2, more: 0.14 },
  tighten: 9,
  /** s ahead that drums are written, so a slow frame does not break the beat */
  ahead: 0.22,
  loud: { drums: 0.42, horn: 0.25 },
  /** s: a horn is not blown again sooner */
  hornGap: 5,
} as const

export type Drum = 'great' | 'tom' | 'rim' | 'element'

/** Steps of a bar (sixteenths): 0-9, how hard; '.' rests. Each drum plays the last line its tension has reached. */
export const DRUM_PART: Readonly<Record<Drum, readonly { from: number; bar: string }[]>> = {
  great: [
    { from: 0, bar: '9.....4.7.......' },
    { from: 0.35, bar: '9..5..4.8..5.4..' },
    { from: 0.7, bar: '9.55.6..9.55.676' },
  ],
  tom: [
    { from: 0.25, bar: '....6.......6.3.' },
    { from: 0.6, bar: '..4.7.4...4.7.46' },
  ],
  rim: [
    { from: 0.45, bar: '4...3...4...3.3.' },
    { from: 0.8, bar: '4.334.334.334.43' },
  ],
  element: [{ from: 0.5, bar: '............7...' }],
}
/** The end of every fourth bar once the fight is on. */
const FILL = '............6789'

export interface DrumHit {
  drum: Drum
  /** 0..1 */
  hard: number
}

/** What is struck on a step (counted from the siege's start) at a tension. Pure. */
export function drumHits(step: number, tension: number): DrumHit[] {
  const i = step % 16
  const bar = Math.floor(step / 16)
  const hits: DrumHit[] = []
  for (const drum of ['great', 'tom', 'rim', 'element'] as const) {
    if (drum === 'element' && bar % 2 === 0) continue
    let line = ''
    for (const p of DRUM_PART[drum]) if (tension >= p.from) line = p.bar
    if (drum === 'tom' && tension >= 0.4 && bar % 4 === 3 && i >= 12) line = FILL
    const hard = Number(line[i])
    if (hard > 0) hits.push({ drum, hard: hard / 9 })
  }
  return hits
}

/** s from one step to the next. */
export const drumStep = (tension: number): number => 15 / (WAR.bpm[0] + (WAR.bpm[1] - WAR.bpm[0]) * unit(tension))

/** The tension a wave brings (1 = the first). */
export const waveTension = (wave: number): number => unit(WAR.wave.first + WAR.wave.more * (Math.max(1, wave) - 1))

/** The crossfade: how loud the drums and the city's own ambience are when war has come `k` (0..1) of the way. */
export function crossfade(k: number): { drums: number; bed: number } {
  const a = unit(k) * (Math.PI / 2)
  return { drums: Math.sin(a), bed: WAR.bed + (1 - WAR.bed) * Math.cos(a) }
}

export interface HornCall {
  /** Hz of its lowest note */
  root: number
  /** semitones over the root, and s */
  notes: readonly (readonly [number, number])[]
  /** Hz its brightness opens to: a ram's horn is dull, a pipe of brass is not */
  open: number
  breath: number
  /** pitch of this faction's drums against the others' */
  skin: number
}

export const HORNS: Readonly<Record<FactionId, HornCall>> = {
  // two on the ground, then up a fifth: a gate being shut
  stone: { root: 87.3, notes: [[0, 1.2], [0, 0.4], [7, 2.1]], open: 950, breath: 0.1, skin: 0.86 },
  // a conch, up and half back like a wave
  tide: { root: 116.5, notes: [[0, 0.9], [5, 0.9], [3, 2]], open: 1250, breath: 0.22, skin: 1 },
  // short, short, and a cry from just below
  flame: { root: 98, notes: [[0, 0.32], [0, 0.32], [6, 0.45], [7, 1.9]], open: 1900, breath: 0.12, skin: 0.95 },
  // from peak to peak
  gale: { root: 146.8, notes: [[7, 0.8], [0, 0.6], [10, 1.9]], open: 1600, breath: 0.34, skin: 1.14 },
}

export const hornSeconds = (f: FactionId): number => HORNS[f].notes.reduce((t, n) => t + n[1], 0)

function blow(s: Shot, h: HornCall, dull: number): void {
  let at = 0
  let before = h.root * 0.94
  for (const [semi, long] of h.notes) {
    const hz = h.root * Math.pow(2, semi / 12)
    const attack = Math.min(0.14, long * 0.3)
    const fall = Math.min(0.9, long * 0.45)
    const hold = long - attack - fall
    const bite = { open: h.open * dull, shut: Math.min(h.open * dull, hz * 1.6), q: 1.1 }
    // each note is slurred up from the one before; three pipes that are never quite in tune
    for (const [cents, gain] of [[-7, 0.42], [6, 0.42]]) {
      s.tone({ wave: 'sawtooth', from: before, to: hz, glide: 0.11, detune: cents, at, attack, hold, fall, gain, bite, vibrato: { hz: 5.1, cents: 11 } })
    }
    s.tone({ wave: 'triangle', from: before, to: hz, glide: 0.11, at, attack, hold, fall, gain: 0.5 })
    s.burst({ filter: 'bandpass', from: hz * 5, q: 1.4, at, attack: attack * 0.6, hold: hold * 0.5, fall, gain: h.breath })
    at += long
    before = hz
  }
}

/** What each element adds to a horn's last note and to the drums. */
const ELEMENT: Readonly<Record<FactionId, (s: Shot, at: number, long: number) => void>> = {
  // rock grinding
  stone: (s, at, long) => {
    s.burst({ filter: 'lowpass', from: 260, to: 90, at, attack: long * 0.2, fall: long * 0.8, gain: 1 })
    s.tone({ from: 62, to: 38, at, attack: 0.01, fall: long * 0.7, gain: 0.6 })
  },
  // a wave going over
  tide: (s, at, long) => void s.burst({ filter: 'bandpass', from: 500, to: 2600, q: 0.6, at, attack: long * 0.45, fall: long * 0.55, gain: 0.5 }),
  // a gout of flame
  flame: (s, at, long) => {
    s.burst({ filter: 'bandpass', from: 1300, to: 260, q: 0.6, at, attack: long * 0.12, fall: long * 0.88, gain: 0.7 })
    s.burst({ filter: 'lowpass', from: 160, at, attack: 0.03, fall: long * 0.6, gain: 0.8 })
  },
  // a gust that sings
  gale: (s, at, long) => {
    s.burst({ filter: 'bandpass', from: 700, to: 1700, q: 7, at, attack: long * 0.4, fall: long * 0.6, gain: 0.9 })
    s.burst({ filter: 'highpass', from: 2600, at, attack: long * 0.3, fall: long * 0.6, gain: 0.08 })
  },
}

function beat(s: Shot, drum: Drum, hard: number, faction: FactionId, rnd: () => number): void {
  const k = HORNS[faction].skin * (0.985 + rnd() * 0.03)
  if (drum === 'great') {
    // the skin's low note, the overtones a phone can play, and the stick
    s.tone({ from: 128 * k, to: 54 * k, glide: 0.075, fall: 0.62, gain: hard })
    s.tone({ wave: 'triangle', from: 235 * k, to: 122 * k, glide: 0.05, fall: 0.22, gain: hard * 0.42 })
    s.burst({ filter: 'lowpass', from: 1500, to: 300, attack: 0.001, fall: 0.07, gain: hard * hard * 0.6 })
  } else if (drum === 'tom') {
    s.tone({ from: 232 * k, to: 128 * k, glide: 0.06, fall: 0.3, gain: hard * 0.62 })
    s.burst({ filter: 'bandpass', from: 900, q: 0.8, attack: 0.001, fall: 0.05, gain: hard * 0.4 })
  } else if (drum === 'rim') {
    s.strike([[830, 0.06, 0.7], [1970, 0.035, 0.5]], hard * 0.42, 0, k)
    s.burst({ filter: 'bandpass', from: 2700, q: 1.2, attack: 0.001, fall: 0.02, gain: hard * 0.4 })
  } else ELEMENT[faction](s, 0, 1.1)
}

export class SiegeWarDrums {
  private readonly synth: Synth
  private readonly dest: AudioNode
  private readonly drums: GainNode
  private faction: FactionId
  private step = 0
  private nextAt = 0
  private hornAt = -Infinity
  private asked: { by: FactionId; force: boolean } | null = null
  private startAt = -Infinity
  private on = false
  /** 0..1: how far war has come over the city, and how fierce it is */
  k = 0
  tension = 0
  private want = 0
  /** drum strokes and horns sounded (for checks) */
  strokes = 0
  horns = 0

  constructor(synth: Synth, dest: AudioNode, faction: FactionId) {
    this.synth = synth
    this.dest = dest
    this.faction = faction
    this.drums = synth.ctx.createGain()
    this.drums.gain.value = 0
    this.drums.connect(dest)
  }

  /** The horn on the next tick, whoever's it is. */
  horn(by: FactionId, force = false): void {
    this.asked = { by, force }
  }

  /** What the city is going through now; told every tick. `faction`: whose drums they are. */
  set(on: boolean, tension: number, faction: FactionId): void {
    this.on = on
    this.want = unit(tension)
    this.faction = faction
  }

  advance(now: number, dt: number, silent: boolean): void {
    if (this.asked) {
      const { by, force } = this.asked
      this.asked = null
      if (force || now - this.hornAt >= WAR.hornGap) this.sound(by, now, silent)
    }
    if (this.on && this.k === 0) {
      // a new siege: from the top, under the horn
      if (this.startAt === -Infinity) {
        this.startAt = this.nextAt = now + WAR.lead
        this.step = 0
        this.tension = Math.min(this.want, WAR.wave.first)
      }
    } else if (!this.on && this.k === 0) this.startAt = -Infinity
    const going = this.on && now >= this.startAt
    this.k = unit(this.k + (going ? dt / WAR.rise : this.on ? 0 : -dt / WAR.fall))
    const d = this.want - this.tension
    this.tension += Math.sign(d) * Math.min(Math.abs(d), dt / WAR.tighten)
    this.drums.gain.setTargetAtTime(crossfade(this.k).drums * WAR.loud.drums, now, 0.05)
    if (this.startAt === -Infinity) return
    // after a pause (a page asleep) the beat goes on from where it would be, without the strokes in between
    while (this.nextAt < now - 0.03) this.tick()
    while (this.nextAt < now + WAR.ahead) {
      if (!silent) {
        for (const h of drumHits(this.step, this.tension)) {
          const pan = h.drum === 'great' ? 0 : h.drum === 'tom' ? -0.35 : h.drum === 'rim' ? 0.4 : 0
          const { rnd } = this.synth
          const at = this.nextAt + (h.drum === 'great' ? 0 : rnd() * 0.008) // several hands, not a machine
          const s = this.synth.shot(this.drums, { at, pan, echo: h.drum === 'rim' ? 0.12 : 0.22, sure: true, gain: h.drum === 'element' ? 0.4 : 1 }, (shot) => beat(shot, h.drum, h.hard, this.faction, rnd))
          if (s) this.strokes++
        }
      }
      this.tick()
    }
  }

  private tick(): void {
    this.nextAt += drumStep(this.tension)
    this.step++
  }

  private sound(by: FactionId, now: number, silent: boolean): void {
    this.hornAt = now
    if (silent) return
    const h = HORNS[by]
    const all = hornSeconds(by)
    const last = h.notes[h.notes.length - 1][1]
    this.synth.shot(this.dest, { at: now + 0.02, gain: WAR.loud.horn, echo: 0.4, sure: true }, (s) => blow(s, h, 1))
    this.synth.shot(this.dest, { at: now + 0.02, gain: WAR.loud.horn * 0.5, echo: 0.3, sure: true }, (s) => ELEMENT[by](s, all - last, last))
    // another tower takes it up, far off and duller
    this.synth.shot(this.dest, { at: now + all * 0.8, gain: WAR.loud.horn * 0.22, pan: 0.6, echo: 0.9, sure: true }, (s) => blow(s, h, 0.55))
    this.horns++
  }

  dispose(): void {
    this.drums.disconnect()
  }
}
