// Stand-ins until src/bases/core is merged; see README.md for the swap.

export type FactionId = 'stone' | 'gale' | 'tide' | 'flame'

export type StatId = 'power' | 'defense' | 'agility' | 'health' | 'recovery' | 'endurance'

/** One faction's bars, each 0-100. */
export type StatBlock = Readonly<Record<StatId, number>>
