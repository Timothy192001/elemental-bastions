// Sees fights being won. It only looks, through the game's hooks and the end screen; each counts once. Practice, a match
// that is left and one the computer plays against itself give nothing.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { parseFoe } from '../../game/duel.ts'
import { ORDER } from '../../game/elements.ts'
import type { FeatureContext } from '../types.ts'
import type { Win } from './rules.ts'

interface Snapshot { setup: { duel?: { foe: string; dojo?: unknown } } }
interface Siege { o: { player: 'attacker' | 'defender' | null; attacker: FactionId; defender: FactionId }; result: { winner: string } | null }
interface Raid { raid: { over: boolean; phase: string } }

/** The menu's own sieges: Bastion Siege and Fortress Siege are attacks, Last Stand is a defense. */
const SIEGES: Readonly<Record<string, Win['kind']>> = { siege: 'attack', assault: 'attack', stand: 'defend' }

/** Whom a duel was against, found as the game finds it: nobody duels their own element. */
function duelFoe(foe: string | undefined, own: FeatureContext['element']): FactionId {
  const other = ORDER.find((e) => e !== own)!
  const { el } = parseFoe(foe ?? '', other)
  return toFaction(el === own ? other : el)
}

/** The match whose end screen is up, if the player has won it and it counts. */
export function matchWin(ctx: Pick<FeatureContext, 'hook' | 'mode' | 'element'>, won: boolean): Win | null {
  if (!won) return null
  const siege = ctx.hook<Siege | null>('siegeMatch')
  if (siege) {
    const { player, attacker, defender } = siege.o
    if (!player || siege.result?.winner !== player) return null
    return player === 'attacker' ? { kind: 'attack', over: defender } : { kind: 'defend', over: attacker }
  }
  if (ctx.mode === 'duel') {
    const { duel } = ctx.hook<Snapshot>('snapshot').setup
    return duel?.dojo ? null : { kind: 'duel', over: duelFoe(duel?.foe, ctx.element) }
  }
  return ctx.mode in SIEGES ? { kind: SIEGES[ctx.mode], over: null } : null
}

export class WinWatch {
  private readonly won: (w: Win) => void
  /** this fight's end has been seen */
  private done = false
  private raid: Raid | null = null

  constructor(won: (w: Win) => void) {
    this.won = won
  }

  /** Is a raid on the walkable city going on? */
  get raiding(): boolean {
    return !!this.raid && !this.raid.raid.over
  }

  /** Every frame. */
  update(ctx: FeatureContext): void {
    if (ctx.mode === 'city') {
      const raid = ctx.hook<Raid | null>('cityRaid')
      if (raid !== this.raid) {
        this.raid = raid
        this.done = false
      }
      if (!raid || this.done || !raid.raid.over) return
      this.done = true
      if (raid.raid.phase === 'held') this.won({ kind: 'defend', over: null })
      return
    }
    this.raid = null
    if (ctx.phase !== 'ended') {
      this.done = false
      return
    }
    if (this.done) return
    // ("Restart" in the pause menu says 'ended' too, while the match loads anew: the end screen is off the page then, and
    // still holds the result of the fight before)
    const end = document.getElementById('end')
    if (!end || end.hidden) return
    this.done = true
    const w = matchWin(ctx, end.dataset.result === 'win')
    if (w) this.won(w)
  }
}
