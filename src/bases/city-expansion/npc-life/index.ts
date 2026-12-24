// The people of a city: Blacksmith, Drill Sergeant, Market Master, Wall Scout and citizens, what they say and the day's
// jobs they pay for. Everything else in this folder is its own business.
export { CityNpcLifeController, NPC_LIFE, claimBountyReward, getActiveBaseBounties, interactWithNpc } from './controller.ts'
export type { CityNpcLifeOptions, ClaimResult, NpcInfo, NpcLifeHost, NpcTalk } from './controller.ts'
export { BOUNTY, BOUNTY_TASKS, normalizeBounties } from './bounties.ts'
export type { BaseBounty, BaseEvent, BountyReward, BountyState, BountyTaskId, ClaimError } from './bounties.ts'
export { payBounty } from './purse.ts'
export { siteFromLayout } from './site.ts'
export { NPC_ROLES, ROLE_TITLES } from './types.ts'
export type { CityNews, CitySite, NpcRole, SiegeRecord, Station } from './types.ts'
