// Graphics, sound and controls settings for the walkable base and the pause menu. See README.md.
import { createSettingsDrawer } from './settingsDrawerUi.ts'
import { createSettingsStore } from './settingsStore.ts'

export * from './controlsGuide.ts'
export * from './settingsDrawerUi.ts'
export * from './settingsStore.ts'

/** The one store and the one drawer of the page: the base and the pause menu share them. */
export const baseSettings = createSettingsStore()
export const settingsDrawer = createSettingsDrawer(baseSettings)
