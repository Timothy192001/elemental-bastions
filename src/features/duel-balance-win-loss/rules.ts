// What a duel's score is made of, pure (no page, no Three): the tally of the rounds as the game's hook `duelInfo` tells of
// them, how a foe stands to the next blow, and the words of the card at the end.
import { toFaction, FACTION_NAMES } from '../../bases/core/index.ts'
import { parseFoe } from '../../game/duel.ts'
import type { ElementId } from '../../game/elements.ts'

export interface Fighter { id: number; x: number; z: number; hp: number; alive: boolean }
/** `duelInfo()` */
export interface DuelNow {
  active: boolean
  phase?: 'intro' | 'fight' | 'outro' | 'done'
  round?: number
  wins?: readonly [number, number] | readonly number[]
  status?: 'play' | 'won' | 'lost'
  standoff?: boolean
  player?: Fighter
  foe?: Fighter & { maxHp: number }
}

export type RoundEnd = 'won' | 'lost' | 'draw'

export const TALLY = {
  /** health lost at once from which it was a blow, and not a burn's tick */
  blow: 2,
}

export interface Tally {
  /** the player's fighter: each match makes a new one */
  match: number
  rounds: RoundEnd[]
  dealt: number
  taken: number
  landed: number
  struck: number
  /** the hardest blow landed */
  best: number
}

export const newTally = (match = -1): Tally => ({ match, rounds: [], dealt: 0, taken: 0, landed: 0, struck: 0, best: 0 })

/** Follows one match after the other. */
export class Scorer {
  tally = newTally()
  private round = 0
  private phase = ''
  private readonly wins: [number, number] = [0, 0]
  private readonly hp: [number, number] = [0, 0]

  /** Each frame. True when a new match has begun. */
  step(d: DuelNow): boolean {
    const { player: me, foe } = d
    if (!d.active || !me || !foe) return false
    const fresh = me.id !== this.tally.match
    if (fresh) {
      this.tally = newTally(me.id)
      this.round = 0
      this.phase = ''
      this.wins[0] = this.wins[1] = 0
    }
    const t = this.tally
    const mine = Math.max(0, me.hp)
    const theirs = Math.max(0, foe.hp)
    // (the blow that ends a round is seen when the round is over already)
    if (d.round === this.round && this.phase === 'fight') {
      const took = this.hp[0] - mine
      const gave = this.hp[1] - theirs
      if (took > 0) t.taken += took
      if (gave > 0) t.dealt += gave
      if (took >= TALLY.blow) t.struck++
      if (gave >= TALLY.blow) t.landed++
      t.best = Math.max(t.best, gave)
    }
    // (by the game's own score, so that a round no frame was drawn in counts too; a draw may leave the score as it was)
    const won = d.wins?.[0] ?? 0
    const lost = d.wins?.[1] ?? 0
    const up = won - this.wins[0]
    const down = lost - this.wins[1]
    if (up > 0 || down > 0 || (this.phase === 'fight' && d.phase !== 'fight')) t.rounds.push(up > down ? 'won' : down > up ? 'lost' : 'draw')
    // (written over, not made anew: this runs every frame)
    this.hp[0] = mine
    this.hp[1] = theirs
    this.round = d.round ?? 0
    this.phase = d.phase ?? ''
    this.wins[0] = won
    this.wins[1] = lost
    return fresh
  }
}

/** Has the match been decided, by its rounds, and is the end screen up? Practice, team fights and a match left never are. */
export function verdict(phase: string, d: DuelNow): 'win' | 'loss' | null {
  if (phase !== 'ended' || !d.active) return null
  return d.status === 'won' ? 'win' : d.status === 'lost' ? 'loss' : null
}

// ---- the foe's opening ------------------------------------------------------

export const OPENING = {
  /** a hold on the foe of at least this (s) is long enough to use */
  least: 0.35,
}

/** The time in which a staggered foe cannot answer: how much of it is left, 0..1. */
export class Opening {
  left = 0
  private whole = 0

  /** `stun`: seconds the foe is still held. */
  step(stun: number, fighting: boolean): number {
    if (!fighting || stun <= 0) this.whole = 0
    // (held again, or longer, before it was over: the window is a new one)
    else if (stun > this.whole * this.left + 0.05) this.whole = stun >= OPENING.least ? stun : 0
    this.left = this.whole > 0 ? Math.min(1, stun / this.whole) : 0
    return this.left
  }
}

// ---- the card's words -------------------------------------------------------

export interface Setup { mode?: string; duel?: { foe?: string; dojo?: string | null } }

export interface Verdict {
  title: string
  line: string
  /** one thing to try, after a loss */
  tip: string
}

const NUMBER = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven']
const say = (n: number): string => NUMBER[n] ?? String(n)

/** What the loser might do about it: whatever stood out most in the numbers. */
export function tipFor(t: Tally): string {
  if (t.struck > t.landed * 1.5) return 'Most of the blows were theirs. Hold Block as they step in, then answer.'
  if (t.dealt >= t.taken * 0.85) return 'That was close. Strike while the bar over them says OPEN.'
  return 'Their blows cost more than yours. Dodge the slow ones and strike while they recover.'
}

export function wordsFor(result: 'win' | 'loss', me: ElementId, foe: string | undefined, t: Tally): Verdict {
  const f = parseFoe(foe, me === 'fire' ? 'water' : 'fire')
  const who = `the ${FACTION_NAMES[toFaction(f.el)]} ${f.rival ? 'rival' : 'fighter'}`
  const won = t.rounds.filter((r) => r === 'won').length
  const lost = t.rounds.filter((r) => r === 'lost').length
  const score = won + lost ? `, rounds ${say(won)} to ${say(lost)}` : ''
  return result === 'win'
    ? { title: 'Victory', line: `You beat ${who}${score}.`, tip: '' }
    : { title: 'Defeat', line: `You lost to ${who}${score}.`, tip: tipFor(t) }
}
