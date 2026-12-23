// When the stances are struck, read off the match's own clocks: nothing has to tell this, it looks. Pure.
import { STANCE } from './machine.ts'

export interface FightClock {
  /** seconds of the count before the match that are left (0: none runs) */
  count: number
  /** a fight in rounds, or null */
  duel: { phase: 'intro' | 'fight' | 'outro' | 'done'; phaseT: number; intro: number; winner: 'player' | 'foe' | 'draw' | null } | null
  /** how the match ended, or null while it goes on */
  over: 'win' | 'lose' | null
}

export type StanceCue =
  | { kind: 'intro' }
  | { kind: 'victory'; who: 'player' | 'foe'; seconds: number; delay: number }
  | { kind: 'clear' }

/** Seconds until the word to begin (0: it has been said). */
export function untilFight(c: FightClock): number {
  return Math.max(0, c.count) + (c.duel?.phase === 'intro' ? Math.max(0, c.duel.intro - c.duel.phaseT) : 0)
}

/** a round's winner takes this long to come out of the last blow (s) */
const AFTER_BLOW = 0.55

export class StanceDirector {
  private armed = false
  private outro = false
  private over = false

  /** Once a frame. */
  look(c: FightClock): StanceCue | null {
    const left = untilFight(c)
    const outro = c.duel?.phase === 'outro'
    const ended = c.over !== null
    const was = { outro: this.outro, over: this.over }
    this.outro = outro
    this.over = ended
    if (ended && !was.over) {
      const who = c.over === 'win' ? 'player' : c.duel ? 'foe' : null
      return who && { kind: 'victory', who, seconds: Infinity, delay: was.outro ? 0 : AFTER_BLOW }
    }
    if (outro && !was.outro) {
      const w = c.duel!.winner
      return w === 'player' || w === 'foe' ? { kind: 'victory', who: w, seconds: STANCE.victory, delay: AFTER_BLOW } : null
    }
    if (left > STANCE.intro) this.armed = true
    else if (this.armed) {
      this.armed = false
      if (left > STANCE.intro - 0.25) return { kind: 'intro' }
    }
    return was.over && !ended ? { kind: 'clear' } : null
  }
}
