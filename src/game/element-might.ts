// Element might (Tim 13 Dec: "make the power of the elements much stronger and take out the non element soldiers
// easier and make the endurance bar for the elements last longer too"), pure.
//
// Element hits (techniques, skill moves, bending shots, signature moves, Arts) thrown by the player's side hit
// harder, most of all on plain soldiers: the horde's swordsmen and archers, then line soldiers. Captains, heroes,
// rivals and warlords take only a little more, so duels stay a fight. Melee (punches, kicks, heavies) is unchanged.
// The player's Energy (the element bar) drains slower and refills faster.

export type MightTarget = 'captain' | 'heavy' | 'soldier' | 'horde'

export const MIGHT = {
  damage: {
    captain: 1.3, // captains, heroes, rivals, warlords
    heavy: 1.8, // vanguards, brutes
    soldier: 2.4, // line soldiers
    horde: 3, // the horde's swordsmen and archers (no element at all): most element moves drop them in one
  } as Record<MightTarget, number>,
  energy: {
    cost: 0.6, // every move and the flamethrower's drain costs this share
    regen: 1.5, // refills this much faster
  },
}

/** What kind of target a fighter's balance kind (game.ts balanceKind) is for element might. */
export function mightTarget(kind: string): MightTarget {
  if (kind === 'soldier') return 'soldier'
  if (kind === 'vanguard' || kind === 'brute') return 'heavy'
  return 'captain'
}

/** The damage multiplier for an element hit; only the player's side is mightier. */
export function mightK(alliedToPlayer: boolean, target: MightTarget): number {
  return alliedToPlayer ? MIGHT.damage[target] : 1
}

/** An element move's Energy cost for the player. */
export function mightCost(cost: number): number {
  return cost * MIGHT.energy.cost
}
