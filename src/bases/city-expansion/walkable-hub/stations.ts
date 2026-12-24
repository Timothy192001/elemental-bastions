// The places of a home city a player walks up to, and what each one offers (pure data: no DOM, no three.js).

export type StationId = 'war-gate' | 'blacksmith' | 'marketplace' | 'training' | 'war-room' | 'arena' | 'ramparts'

export const STATION_IDS: readonly StationId[] = ['war-gate', 'blacksmith', 'marketplace', 'training', 'war-room', 'arena', 'ramparts']

/** One button of a station's panel. The host is told `(station, action.id)`. */
export interface StationAction {
  id: string
  label: string
  detail: string
}

export interface StationInfo {
  id: StationId
  /** The title of the panel and the prompt. */
  name: string
  /** What the board on the signpost says (it has to be read from across a plaza). */
  board: string
  /** The verb on the prompt: `[E] Enter the forge`. */
  verb: string
  about: string
  actions: readonly StationAction[]
}

export const STATIONS: Readonly<Record<StationId, StationInfo>> = {
  'war-gate': {
    id: 'war-gate',
    name: 'Front War Gate',
    board: 'War Gate',
    verb: 'Command the gate',
    about: 'Beyond this door is the war. March out, or hold the walls.',
    actions: [
      { id: 'attack', label: 'Attack enemy base', detail: 'March your army on a rival city' },
      { id: 'defend', label: 'Defend city', detail: 'Hold your walls against a siege' },
    ],
  },
  blacksmith: {
    id: 'blacksmith',
    name: 'Blacksmith Forge',
    board: 'Blacksmith',
    verb: 'Enter the forge',
    about: 'Hot steel and steady hands.',
    actions: [
      { id: 'weapons', label: 'Weapons', detail: 'Forge and choose what you carry' },
      { id: 'armor', label: 'Armor', detail: 'Plates, bracers and robes' },
      { id: 'upgrades', label: 'Upgrades', detail: 'Raise the tier of what you own' },
    ],
  },
  marketplace: {
    id: 'marketplace',
    name: 'Marketplace Stalls',
    board: 'Market',
    verb: 'Browse the stalls',
    about: 'Everything the city trades, for city gold.',
    actions: [
      { id: 'gear', label: 'Gear', detail: 'Ready-made pieces for your hero' },
      { id: 'supplies', label: 'Supplies', detail: 'Stores for the next campaign' },
      { id: 'cosmetics', label: 'Cosmetics', detail: 'Cloth, dyes and trims' },
    ],
  },
  training: {
    id: 'training',
    name: 'Soldier Training Yard',
    board: 'Training Yard',
    verb: 'Train',
    about: 'Drill until the body knows it.',
    actions: [
      { id: 'sparring', label: 'Sparring', detail: 'Face a partner, nothing at stake' },
      { id: 'combos', label: 'Combos', detail: 'Chains of strikes and their finishers' },
      { id: 'flips', label: 'Karate-master flips', detail: 'Boost, turn over, land on your feet' },
      { id: 'skill-points', label: 'Skill points', detail: 'Spend what you have earned' },
    ],
  },
  'war-room': {
    id: 'war-room',
    name: 'Citadel War Room',
    board: 'War Room',
    verb: 'Take the war table',
    about: 'Your banner, your army, your city on one table.',
    actions: [
      { id: 'army', label: 'Inspect army', detail: 'Squads, losses and reinforcements' },
      { id: 'layout', label: 'Base layout builder', detail: 'Move walls, towers and buildings' },
      { id: 'strategy', label: 'Strategy', detail: 'Plan the attack and the defense' },
    ],
  },
  arena: {
    id: 'arena',
    name: 'Arena Archway',
    board: 'Arena',
    verb: 'Enter the arena',
    about: 'Through this arch only skill counts.',
    actions: [
      { id: '1v1', label: '1v1 Duel', detail: 'You against one rival' },
      { id: '2v2', label: '2v2 Pairs', detail: 'Two a side' },
      { id: '3v3', label: '3v3 Teams', detail: 'Three a side' },
    ],
  },
  // no panel: the stairs are walked, and the prompt walks them for you
  ramparts: {
    id: 'ramparts',
    name: 'Rampart Stairs',
    board: 'Ramparts',
    verb: 'Walk up to the walls',
    about: 'The view from the walls.',
    actions: [],
  },
}
