// The single-player siege campaign: twelve missions over the four factions' lands. Import from here. Wiring: README.md.
export {
  CAMPAIGN, MISSIONS, MOST_STARS, REGIONS, STAR_IDS, TIERS, TIER_NAMES, campaignWon, missionBase, missionFacts, missionLock, missionOf,
  missionResult, nextMission, regionTaken, starCount, starText, starsHeld, starsOf,
  type CampaignMission, type MissionId, type MissionResult, type MissionTier, type SiegePreset, type StarId, type Stars,
} from './campaignMissions.ts'
export { BASE_LOOKS, SLOT_NAMES, baseLookOf, cityPalette, type BaseLook, type LookId, type LookSlot, type WornLooks } from './campaignLooks.ts'
export {
  CAMPAIGN_KEY, campaignPalette, collectOwed, finishMission, loadCampaign, normalizeCampaign, recordMission, saveCampaign, toggleLook,
  type CampaignSave, type CampaignVault, type Owed,
} from './campaignSave.ts'
export { createCampaignMap, type CampaignMap, type CampaignMapProps } from './campaignMapModal.ts'
