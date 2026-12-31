// Where the files of the field trade blows, read from siege-bf-crowd-soldiers' own plan so the dust lies over them. It is
// asked for by path: if that folder is gone or no longer has `companies`, the dust lies on the roads' fronts instead.
import type { SiegeField } from '../../bases/siege/field/index.ts'
import type { Spot } from './rules.ts'

type Companies = (field: SiegeField, surface: (x: number, z: number) => number) => readonly { x: number; z: number; fight?: boolean }[]

const found: Readonly<Record<string, () => Promise<unknown>>> = import.meta.env ? import.meta.glob(['../siege-bf-crowd-soldiers/field.ts']) : {}
const PATH = '../siege-bf-crowd-soldiers/field.ts'

let companies: Companies | null = null
let asked: Promise<void> | null = null

/** Fetches the sibling once (at mount, long before a siege); `modules` for a test. */
export function askSiblings(modules = found): Promise<void> {
  asked ??= (async () => {
    try {
      const m = (await modules[PATH]?.()) as { companies?: unknown } | undefined
      if (typeof m?.companies === 'function') companies = m.companies as Companies
    } catch {
      // (offline, or the folder is gone: the roads' fronts stand in)
    }
  })()
  return asked
}

/** For a test: forget what was found. */
export function forgetSiblings(): void {
  companies = null
  asked = null
}

/** The fronts by the roads, as the ranks are laid out (in front of the wall by 78, 48 and 23 m), both wings. */
export function roadFronts(field: SiegeField): Spot[] {
  const out: Spot[] = []
  const face = field.wall.faceZ
  for (const back of [78, 48, 23]) for (const side of [-1, 1]) for (let x = 8; x < 60; x += 4.5) out.push({ x: side * x, z: face - back + Math.sin(x * 0.8) * 0.6 })
  return out
}

/** Where the dust of the fighting files lies: the sibling's fight posts if it is there, else the roads' fronts. */
export function fightFronts(field: SiegeField, surface: (x: number, z: number) => number): { spots: Spot[]; from: 'ranks' | 'roads' } {
  if (companies) {
    try {
      const spots = companies(field, surface).filter((p) => p.fight).map((p) => ({ x: p.x, z: p.z }))
      if (spots.length) return { spots, from: 'ranks' }
    } catch (e) {
      console.warn('siege-bf-atmosphere: the ranks\' plan could not be read; the roads stand in.', e)
    }
  }
  return { spots: roadFronts(field), from: 'roads' }
}
