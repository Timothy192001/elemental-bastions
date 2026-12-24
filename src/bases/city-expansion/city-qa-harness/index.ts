// Visual and performance QA for the four faction cities. See README.md.
export { runCityQaChecks, type CityQaOptions } from './run.ts'
export { formatCityQaReport } from './report.ts'
export { createCityQaStage, type CityQaStageOptions } from './stage.ts'
export { factionKitSource, growingCitySource, type CityModule } from './sources.ts'
export { cityFingerprint } from './fingerprint.ts'
export {
  QA_BUDGETS, QA_FACTIONS, QA_LOOK, QA_RULES, QA_TIERS, QA_VIEWPORTS,
  type CityQaBudget, type CityQaLook, type CityQaProfile, type CityQaTier, type CityQaViewport,
} from './config.ts'
export type { PictureStats } from './pixels.ts'
export type {
  CityQaCell, CityQaCheck, CityQaCrossCheck, CityQaMount, CityQaReport, CityQaRequest, CityQaShot, CityQaSource, CityQaStage, CityQaVerdict, CityQaView, CityQaViewId,
} from './types.ts'
