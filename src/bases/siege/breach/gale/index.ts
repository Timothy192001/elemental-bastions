export * from './gale-breach.ts'
export type { GaleAir, GaleBreachVisuals } from './gale-breach-visuals.ts'

/** The tornado's looks. Fetched on their own, so that rules and node tests can import this file without Three. */
export async function loadGaleBreachVisuals(): Promise<typeof import('./gale-breach-visuals.ts')> {
  return import('./gale-breach-visuals.ts')
}
