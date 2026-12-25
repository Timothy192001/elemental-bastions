// Stage 3 in the game: the base siege. game.ts imports from here and nothing else of this folder; node (the tests, the
// simulations) takes match.ts and simulate.ts, which need no Three.
export { Stage3, gateStance, madeUp, siegeOf, type EndPage, type Stage3Hero, type Stage3Host, type Stage3Start } from './stage3.ts'
export { siegeMap } from './ground.ts'
export { FOLLOWER_KEYS, joinSieges, type Followers, type Muster } from './followers.ts'
export type { SiegeMatch } from './match.ts'
export type { Figure } from './types.ts'
