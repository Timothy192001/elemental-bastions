// The shop's one door to the match: game.ts calls these four and nothing else of it.

import type { Captain } from '../game/captain.ts'
import type { ElementId } from '../game/elements.ts'
import type { FxBus } from '../game/fx.ts'
import type { RoleId } from '../game/motion-roles.ts'
import { itemOf, type Slot } from './catalog.ts'
import type { MatchEnd } from './economy.ts'
import { Trail, dyeBody, type TrailAt } from './looks.ts'
import { getShop, matchOver } from './store.ts'

const trail = new Trail()
const worn = (el: ElementId, slot: Slot) => itemOf(getShop().worn[el][slot])

export const shopInGame = {
  /** The player's fighter was dressed: its dyes. (The Harmonist keeps the black: `plain`.) */
  dress(cap: Captain, el: ElementId, plain: boolean): void {
    dyeBody(cap, plain ? [] : [worn(el, 'outfit')?.dye, worn(el, 'armor')?.dye])
  },

  /** Every frame while the player's fighter is up and about. */
  trail(dt: number, el: ElementId, glow: FxBus, solid: FxBus, at: TrailAt): void {
    const kind = worn(el, 'trail')?.trail
    const speed = Math.hypot(at.vx, at.vz)
    if (kind && speed > 1.5) trail.step(dt, kind, speed / 6, glow, solid, at)
  },

  /** What the player's fighter does after a win, or null. */
  stance: (el: ElementId): RoleId | null => worn(el, 'stance')?.stance ?? null,

  /** The end screen is up: pay the match, and say so under its numbers. */
  finish(end: HTMLElement, m: MatchEnd): void {
    const { coins, shards, firstWin } = matchOver(m)
    let line = end.querySelector<HTMLElement>('#ebshop-end')
    if (!line) {
      line = document.createElement('p')
      line.id = 'ebshop-end'
      line.style.cssText = 'margin:6px 0 10px;color:#f3e6c8;font-weight:600;font-size:13px'
      end.querySelector('#endstats')?.after(line)
    }
    line.hidden = !coins
    line.textContent = `Shop: +${coins} Coins${shards ? `, +${shards} Shard${shards > 1 ? 's' : ''}` : ''}${firstWin ? ' (first win today)' : ''}`
  },
}
