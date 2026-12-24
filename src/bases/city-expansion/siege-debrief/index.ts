// The debrief after a base siege: what the player did, what it paid, and one tap onward. Import from here.
// Wiring: README.md.
export { SiegeStatsTracker, type OrderScore, type SiegeSeen, type SiegeStats } from './siegeStatsTracker.ts'
export {
  DEBRIEF_ACTIONS, buildDebrief, siegeRewards,
  type Debrief, type DebriefAction, type DebriefRow, type Gain, type ProfileSeen, type SiegeRewards,
} from './debrief.ts'
export { createSiegeDebrief, type OpenSiegeDebrief, type SiegeDebrief, type SiegeDebriefProps } from './siegeDebriefModal.ts'
