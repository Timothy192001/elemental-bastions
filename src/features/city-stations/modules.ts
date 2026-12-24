// Where the stations' code comes from: each merged module by its own index, fetched the first time it is needed.
export const MODULES = {
  market: () => import('../../bases/city-expansion/marketplace-shop/index.ts'),
  bounties: () => import('../../bases/city-expansion/daily-bounties-quests/index.ts'),
  drills: () => import('../../bases/city-expansion/training-drills/index.ts'),
  wardrobe: () => import('../../bases/city-expansion/hero-outfit-wardrobe/index.ts'),
  warRoom: () => import('../../bases/city-expansion/war-room/index.ts'),
  planning: () => import('../../bases/city-expansion/attack-siege-planning/index.ts'),
  campaign: () => import('../../bases/city-expansion/single-player-campaign/index.ts'),
  bases: () => import('../../bases/city-expansion/base-save-slots/index.ts'),
  settings: () => import('../../bases/city-expansion/graphics-settings-menu/index.ts'),
  tour: () => import('../../bases/city-expansion/tutorial-onboarding-tour/index.ts'),
  studio: () => import('./studio.ts'),
}
export type Modules = typeof MODULES
