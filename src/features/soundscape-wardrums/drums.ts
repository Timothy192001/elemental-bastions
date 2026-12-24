// The war drums' rules (pure): how fierce a siege is, what is struck at that, and when. The game's own score has drums
// too; two bands that do not listen to each other are a mess, so these follow the beat of whatever music plays
// (`MusicBeat`) and keep their own time only where none does.
import type { MatchMood } from '../../game/score.ts'
import type { Drum } from './recipes.ts'

export const WAR = {
  /** a second: how fast the drums work themselves up, and calm down */
  rise: 0.3,
  fall: 0.14,
  /** under this they rest */
  rest: 0.03,
  /** s a stroke is planned ahead: more than a slow frame */
  ahead: 0.14,
  /** s between two hands on their own time: calm, and at the height of it */
  hand: [0.2, 0.12] as const,
  /** a beat slower than this has two hands to a step */
  split: 0.17,
} as const

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

// ---------------- how fierce ----------------

/** Modes with walls, gates or waves. A duel has no war drums. */
const SIEGES: ReadonlySet<string> = new Set(['siege', 'depth', 'stand', 'assault'])
export const isSiege = (mode: string): boolean => SIEGES.has(mode)

/** What the game's own music makes of the match (score.ts): the state sets the floor, the fighting does the rest. */
const FLOOR: Readonly<Record<MatchMood, number>> = { even: 0.1, winning: 0.15, march: 0.2, losing: 0.3, walls: 0.4, final: 0.5, storm: 0.6 }
export const matchIntensity = (mood: { state: MatchMood; tension: number }): number => {
  const floor = FLOOR[mood.state] ?? 0.1
  return floor + (1 - floor) * clamp01(mood.tension)
}

export interface RaidNow {
  phase: 'muster' | 'wave' | 'rest' | 'held' | 'lost'
  wave: number
  waves: number
  raiders: number
  /** 0..1 */
  gate: number
}

/** The raid on the walkable city: each wave is fiercer, a crowd more so, and a failing gate most of all. */
export function raidIntensity(r: RaidNow): number {
  if (r.phase === 'held' || r.phase === 'lost') return 0
  if (r.phase !== 'wave') return 0.12 // somebody keeps the beat until the next horn
  const wave = r.waves > 1 ? clamp01((r.wave - 1) / (r.waves - 1)) : 1
  return clamp01(0.3 + 0.35 * wave + 0.15 * clamp01(r.raiders / 12) + 0.3 * (1 - clamp01(r.gate)))
}

export const easeTo = (now: number, want: number, dt: number): number =>
  now < want ? Math.min(want, now + WAR.rise * dt) : Math.max(want, now - WAR.fall * dt)

// ---------------- what is struck ----------------

/** Two bars of eight hands each; 1-9 is how hard, '.' a rest. A drum plays the last line the siege has reached. */
export const PARTS: Readonly<Record<Drum, readonly { from: number; line: string }[]>> = {
  great: [
    { from: 0, line: '8.......5.......' },
    { from: 0.3, line: '8.....4.7...4...' },
    { from: 0.6, line: '9..5..6.8..5.6.4' },
  ],
  frame: [
    { from: 0.22, line: '....5.......5.4.' },
    { from: 0.55, line: '..4.6..4..5.6.46' },
  ],
  stick: [
    { from: 0.45, line: '..3...3...3...33' },
    { from: 0.8, line: '3.4.334.3.4.3434' },
  ],
}
/** Every fourth time round the frame drums run up to the next. */
const RUN = '........4.5.6789'
const HANDS = 16
const DRUM_IDS = Object.keys(PARTS) as Drum[]

/** Calls `strike` for each drum hit by hand `n` (counted from anywhere); `hard` 0..1. */
export function handAt(n: number, intensity: number, strike: (drum: Drum, hard: number) => void): void {
  const i = ((n % HANDS) + HANDS) % HANDS
  const round = Math.floor(n / HANDS)
  for (const drum of DRUM_IDS) {
    let line = ''
    for (const p of PARTS[drum]) if (intensity >= p.from) line = p.line
    if (drum === 'frame' && intensity >= 0.5 && (round & 3) === 3) line = RUN
    const hard = Number(line[i])
    if (hard > 0) strike(drum, hard / 9)
  }
}

/** Loudness of the whole band. */
export const bandGain = (intensity: number): number => (intensity < WAR.rest ? 0 : 0.35 + 0.65 * clamp01(intensity))

// ---------------- when ----------------

/** What the music hooks tell: `step` is the next step that has not been planned yet. */
export interface MusicNow {
  step: number
  /** s of one step, and s the music plans ahead */
  dur: number
  ahead: number
}

/** Finds the beat of music that can only be asked which step it plans next. It plans a step as soon as that lies less
 *  than `ahead` from now, so each time the count goes up, the next step's time is known to within one step; counting on
 *  from there and keeping within those bounds narrows it down to about a frame after a few bars. */
export class MusicBeat {
  /** when step `step` sounds (s on the clock `hear` is given) */
  at = 0
  step = -1
  dur = 0
  private asked = 0
  private moved = -Infinity
  private known = 0

  hear(now: number, m: MusicNow): void {
    const n = m.step - this.step
    const before = this.asked
    this.asked = now
    if (n === 0) return
    if (this.step < 0 || n < 0 || n > 16 || now - before > 0.5) {
      this.at = now + m.ahead + m.dur / 2
      this.known = 0
    } else {
      this.at += n * m.dur
      this.at = Math.min(now + m.ahead + m.dur, Math.max(before + m.ahead, this.at))
      this.known += n
    }
    this.step = m.step
    this.dur = m.dur
    this.moved = now
  }

  /** Known well enough to play to, and still going. */
  holds(now: number): boolean {
    return this.known >= 8 && now - this.moved < 1
  }

  forget(): void {
    this.step = -1
    this.known = 0
    this.moved = -Infinity
  }
}

/** Which hands fall when, on the music's beat or on their own. */
export class DrumClock {
  readonly beat = new MusicBeat()
  private own = { at: 0, hand: 0 }
  private led = false
  /** the next hand to strike */
  private hand = 0
  private going = false

  /** Calls `strike` with each hand due before `now + WAR.ahead` that has not been struck, and its time. */
  run(now: number, intensity: number, strike: (hand: number, at: number) => void): void {
    const { beat, own } = this
    const led = beat.holds(now)
    if (led) {
      const per = beat.dur > WAR.split ? 2 : 1
      const len = beat.dur / per
      const at = (h: number): number => beat.at + (h - beat.step * per) * len
      if (!this.going || !this.led || at(this.hand) < now - 0.05 || at(this.hand) > now + 1) this.hand = beat.step * per - Math.floor((beat.at - now) / len)
      for (; at(this.hand) < now + WAR.ahead; this.hand++) strike(this.hand, Math.max(now, at(this.hand)))
    } else {
      if (!this.going || this.led || own.at < now - 0.05) {
        // from the top the first time and after the music; after a stall simply on
        if (!this.going || this.led) own.hand = 0
        own.at = now + 0.03
      }
      for (; own.at < now + WAR.ahead; own.hand++) {
        strike(own.hand, own.at)
        own.at += WAR.hand[0] + (WAR.hand[1] - WAR.hand[0]) * clamp01(intensity)
      }
    }
    this.led = led
    this.going = true
  }

  get following(): boolean {
    return this.going && this.led
  }

  stop(): void {
    this.going = false
    this.beat.forget()
  }
}
