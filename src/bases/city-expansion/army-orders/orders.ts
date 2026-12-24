// The orders a garrison knows, and what its captain says to them (pure: words and small tables).
import { FACTION_NAMES, makeRng, type FactionId } from '../../core/index.ts'

export const ArmyOrderType = {
  RALLY_TO_HERO: 'RALLY_TO_HERO',
  PATROL_WALLS: 'PATROL_WALLS',
  HOLD_COURTYARD: 'HOLD_COURTYARD',
  DRILL_FORMATION: 'DRILL_FORMATION',
  GARRISON_TOWERS: 'GARRISON_TOWERS',
  MARCH_TO_WAR_GATE: 'MARCH_TO_WAR_GATE',
} as const
export type ArmyOrderType = (typeof ArmyOrderType)[keyof typeof ArmyOrderType]

/** In the order they stand on the wheel and on keys 1 to 6. */
export const ARMY_ORDERS: readonly ArmyOrderType[] = [
  'RALLY_TO_HERO', 'HOLD_COURTYARD', 'DRILL_FORMATION', 'MARCH_TO_WAR_GATE', 'GARRISON_TOWERS', 'PATROL_WALLS',
]

export interface ArmyOrderInfo {
  /** on the wheel */
  name: string
  /** what it does, for the captain's list */
  does: string
  /** who goes when no squad is named: the escort (the first squad), or everybody */
  who: 'escort' | 'army'
}

export const ARMY_ORDER_INFO: Readonly<Record<ArmyOrderType, Readonly<ArmyOrderInfo>>> = {
  RALLY_TO_HERO: { name: 'Rally to me', does: 'One squad walks the city with you', who: 'escort' },
  PATROL_WALLS: { name: 'Patrol walls', does: 'Squads march the ramparts', who: 'army' },
  HOLD_COURTYARD: { name: 'Hold courtyard', does: 'Parade ranks in the plaza', who: 'army' },
  DRILL_FORMATION: { name: 'Drill', does: 'Shield March, Wedge, Phalanx', who: 'army' },
  GARRISON_TOWERS: { name: 'Man towers', does: 'Lookouts up, guards at the doors', who: 'army' },
  MARCH_TO_WAR_GATE: { name: 'To the War Gate', does: 'Form up at the gate for battle', who: 'army' },
}

export function isArmyOrder(value: unknown): value is ArmyOrderType {
  return typeof value === 'string' && Object.hasOwn(ARMY_ORDER_INFO, value)
}

export type DrillPhase = 'march' | 'wedge' | 'phalanx'
export const DRILL_NAMES: Readonly<Record<DrillPhase, string>> = { march: 'Shield March', wedge: 'Wedge', phalanx: 'Phalanx' }

interface Voice {
  captains: readonly string[]
  squads: readonly string[]
  greet: readonly string[]
  /** said to any order, before its own words */
  yes: readonly string[]
  already: readonly string[]
  dismissed: string
}

const VOICE: Readonly<Record<FactionId, Voice>> = {
  stone: {
    captains: ['Orsa Venn', 'Hadric Moll', 'Teodra Quarn', 'Bram Oskell'],
    squads: ['Lintel', 'Keystone', 'Footing', 'Buttress', 'Corbel'],
    greet: ['The garrison stands, Commander. What do you need of it?', 'Nothing has moved us yet. Give me an order and something will.'],
    yes: ['Set in stone.', 'It will hold.', 'Heavy boots, moving.'],
    already: ['That is where they stand already, Commander.', 'Done, and dug in.'],
    dismissed: 'Shields down. Rest where you stand your watch.',
  },
  flame: {
    captains: ['Sera Cindrel', 'Joss Harrow', 'Ilka Brandt', 'Corvane Ashby'],
    squads: ['Tinder', 'Forge', 'Cinder', 'Beacon', 'Kiln'],
    greet: ['Good, you are here. They were getting restless.', 'The garrison is lit and ready, Commander. Point us somewhere.'],
    yes: ['At once!', 'You heard the Commander. Move!', 'About time.'],
    already: ['They are already at it, Commander.', 'Look again. It is done.'],
    dismissed: 'Bank the fires. Back to your posts.',
  },
  gale: {
    captains: ['Wren Halloway', 'Ansel Skerry', 'Mirel Tashe', 'Pim Corrow'],
    squads: ['Swift', 'Kite', 'Vane', 'Larkspur', 'Eddy'],
    greet: ['Fair wind, Commander. Where shall we be?', 'All light on their feet today. What is the word?'],
    yes: ['Gone before you blink.', 'Lightly now, and together.', 'On the wind.'],
    already: ['We are ahead of you, Commander. Already there.', 'Same wind, same heading. They are on it.'],
    dismissed: 'Easy, all. Drift back to your posts.',
  },
  tide: {
    captains: ['Neris Vael', 'Cato Marsh', 'Ondine Pell', 'Rusk Tarrow'],
    squads: ['Anchor', 'Current', 'Breaker', 'Harbor', 'Ebb'],
    greet: ['The garrison is calm and counted, Commander. Your orders?', 'Still water here. Shall we stir it?'],
    yes: ['As the current runs.', 'Steady, and all together.', 'Understood. Flowing out now.'],
    already: ['They hold that course already, Commander.', 'Already done. Smooth as glass.'],
    dismissed: 'Stand down. Settle back to your posts.',
  },
}

const ACK: Readonly<Record<ArmyOrderType, readonly string[]>> = {
  RALLY_TO_HERO: ['{squad} squad, on the Commander! Two files, eyes out.', '{squad} squad walks with you.'],
  PATROL_WALLS: ['To the ramparts. Walk the beat, watch the road.', 'Up the stairs, by squads. Keep to the right.'],
  HOLD_COURTYARD: ['Parade ranks in the plaza! Dress the line!', 'Rank and file, facing the gate!'],
  DRILL_FORMATION: ['To the yard! March, Wedge, Phalanx, until it is clean.', 'Shields on arms. We drill all three.'],
  GARRISON_TOWERS: ['Lookouts up the towers! Two on every door.', 'Man the towers. Call out what you see.'],
  MARCH_TO_WAR_GATE: ['Form up at the War Gate! This one is not a drill.', 'All squads to the gate. Battle order.'],
}

const ARRIVED: Readonly<Record<ArmyOrderType, readonly string[]>> = {
  RALLY_TO_HERO: ['With you, Commander.', 'Escort in place. Lead on.'],
  PATROL_WALLS: ['Rampart is ours. Walking the beat.', 'On the wall. All clear so far.'],
  HOLD_COURTYARD: ['Ranks formed! Garrison ready for inspection!', 'Line dressed, Commander!'],
  DRILL_FORMATION: ['In place. Begin!', 'Yard is ours. On my count!'],
  GARRISON_TOWERS: ['Towers manned. We can see for miles.', 'Lookouts set, doors guarded.'],
  MARCH_TO_WAR_GATE: ['Army assembled at the gate. Say the word.', 'Ready at the gate, Commander!'],
}

export const DRILL_CALLS: Readonly<Record<DrillPhase, string>> = {
  march: 'Shield March! Shields up, in step!',
  wedge: 'Wedge! On the point, forward!',
  phalanx: 'Phalanx! Lock shields, spears level!',
}

/** The captain's and squads' names and lines: the same faction and seed give the same people. */
export class ArmyVoice {
  readonly faction: FactionId
  readonly captain: string
  readonly squads: readonly string[]
  private readonly rnd: () => number
  private readonly last = new Map<string, number>()

  constructor(faction: FactionId, seed: number, squads: number) {
    const v = VOICE[faction]
    this.faction = faction
    this.rnd = makeRng(Math.imul((seed | 0) + 7, 9176) + faction.length)
    this.captain = v.captains[Math.floor(this.rnd() * v.captains.length)]
    const from = Math.floor(this.rnd() * v.squads.length)
    this.squads = Array.from({ length: squads }, (_, i) => {
      const name = v.squads[(from + i) % v.squads.length]
      return i < v.squads.length ? name : `${name} ${Math.floor(i / v.squads.length) + 1}`
    })
  }

  greeting(): string {
    return this.pick('greet', VOICE[this.faction].greet)
  }

  acknowledge(order: ArmyOrderType, squads: readonly number[]): string {
    const v = VOICE[this.faction]
    return `${this.pick('yes', v.yes)} ${this.pick(`a${order}`, ACK[order])}`.replace('{squad}', this.squads[squads[0]] ?? 'First')
  }

  already(): string {
    return this.pick('already', VOICE[this.faction].already)
  }

  arrived(order: ArmyOrderType): string {
    return this.pick(`r${order}`, ARRIVED[order])
  }

  dismissed(): string {
    return VOICE[this.faction].dismissed
  }

  /** How things stand, squad by squad. */
  report(doing: readonly (ArmyOrderType | null)[], strength: number): string {
    const by = new Map<string, string[]>()
    doing.forEach((o, i) => {
      const words = o === null ? 'stands at its posts' : REPORT[o]
      by.set(words, [...(by.get(words) ?? []), this.squads[i]])
    })
    const parts = [...by].map(([words, names]) => (names.length === doing.length && names.length > 1 ? `every squad ${words}` : `${names.join(' and ')} ${names.length > 1 ? plural(words) : words}`))
    return `${strength} under arms for ${FACTION_NAMES[this.faction]}: ${parts.join('; ')}.`
  }

  /** One of a list, never the same twice running. */
  private pick(key: string, list: readonly string[]): string {
    let i = Math.floor(this.rnd() * list.length)
    if (list.length > 1 && i === this.last.get(key)) i = (i + 1) % list.length
    this.last.set(key, i)
    return list[i]
  }
}

const REPORT: Readonly<Record<ArmyOrderType, string>> = {
  RALLY_TO_HERO: 'walks with you', PATROL_WALLS: 'walks the walls', HOLD_COURTYARD: 'holds the courtyard',
  DRILL_FORMATION: 'drills in the yard', GARRISON_TOWERS: 'mans the towers', MARCH_TO_WAR_GATE: 'waits at the War Gate',
}
const plural = (words: string): string => words.replace(/^(\w+?)s\b/, '$1').replace('its posts', 'their posts')
