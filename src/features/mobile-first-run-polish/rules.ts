// When the thumbs are shown and when they go, pure: no page, no game. Every number is in `HINT`.

/** The two places with a stick: the walkable base and the first match. */
export type Field = 'base' | 'fight'

export const HINT = {
  key: 'eb_first_run_v1',
  /** between two looks at the game while a hint is due (s) */
  look: 0.2,
  /** the field has to be clear this long before the thumbs come (s): not in the frame a curtain lifts */
  settle: 0.5,
  /** metres on foot, thumb down, that count as having moved */
  moved: { base: 1.5, fight: 1.2 } as Readonly<Record<Field, number>>,
  /** further between two looks than anybody runs: put there, not walked (m) */
  jump: 4,
  /** nobody moves: it goes by itself (s), and comes at the next visit, this many times in all */
  patience: 12,
  showings: 3,
  /** the fade (s); styles.ts has it too */
  fade: 0.45,
} as const

/** Which field a mode of the game is, if any. */
export function fieldOf(mode: string): Field | null {
  if (mode === 'city') return 'base'
  return mode === 'menu' || mode === 'base' || mode === 'visit' ? null : 'fight'
}

/** What is kept on the device: how often each hint has been up; `showings` when it was learned. */
export type Seen = Record<Field, number>

/** Anything unreadable is a player who has seen nothing. */
export function readSeen(text: string | null): Seen {
  let v: unknown = null
  try {
    v = JSON.parse(text ?? 'null')
  } catch {
    // damaged: from the beginning
  }
  const of = (f: Field): number => {
    const n = typeof v === 'object' && v ? (v as Record<string, unknown>)[f] : 0
    return typeof n === 'number' && n > 0 ? Math.min(HINT.showings, Math.floor(n)) : 0
  }
  return { base: of('base'), fight: of('fight') }
}

export const isDue = (seen: Seen, f: Field): boolean => seen[f] < HINT.showings

export type Phase = 'waiting' | 'up' | 'fading' | 'gone'

/** One hint on one field, from the clear field to its end. */
export class ThumbHint {
  phase: Phase = 'waiting'
  /** the player moved with their own thumb: it need never come again */
  learned = false
  private readonly field: Field
  private t = 0
  private walked = 0
  private x = NaN
  private z = NaN

  constructor(field: Field) {
    this.field = field
  }

  /**
   * One look, `dt` seconds after the last. `clear`: the player has the field to themselves, with nothing over it (else it
   * steps aside and its time stands still). `thumb`: a finger is on the stick's side. True when `phase` has changed.
   */
  step(dt: number, clear: boolean, thumb: boolean, x: number, z: number): boolean {
    const was = this.phase
    if (was === 'gone') return false
    if (was === 'fading') {
      if ((this.t += dt) >= HINT.fade) this.phase = 'gone'
      return this.phase !== was
    }
    if (!clear) {
      this.x = NaN
      if (was === 'waiting') this.t = 0
      return false
    }
    const far = Math.hypot(x - this.x, z - this.z)
    if (thumb && far < HINT.jump) this.walked += far
    this.x = x
    this.z = z
    this.t += dt
    if (this.walked >= HINT.moved[this.field]) {
      this.learned = true
      // (off before it was ever up: nothing to fade)
      this.go(was === 'up' ? 'fading' : 'gone')
    } else if (was === 'waiting' ? this.t >= HINT.settle : this.t >= HINT.patience) this.go(was === 'waiting' ? 'up' : 'fading')
    return this.phase !== was
  }

  private go(to: Phase): void {
    this.phase = to
    this.t = 0
  }
}
