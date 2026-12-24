// The catalogue: every kind of prop, how big it stands, how many looks it has, and `buildPropGeometry`.
import type * as THREE from 'three'
import { PropMesh } from './mesh-kit.ts'
import type { ThemeConfig } from './theme.ts'
import { anvil, armorRack, coalHearth, quenchTrough, weaponRack } from './forge.ts'
import { barrel, crateStack, marketStall, potteryGroup, produce } from './market.ts'
import { bench, signpost, streetLantern, well } from './street.ts'

export const PROP_KINDS = [
  'market-stall', 'barrel', 'crates', 'pottery', 'produce', 'well', 'bench', 'signpost', 'street-lantern',
  'weapon-rack', 'armor-rack', 'anvil', 'quench-trough', 'coal-hearth',
] as const
export type PropKind = (typeof PROP_KINDS)[number]
export type PropDetail = 'near' | 'far'

export interface PropInfo {
  name: string
  /** what it covers on the ground, half sizes in x and z round (cx, cz), before turning (m) */
  hx: number
  hz: number
  cx?: number
  cz?: number
  /** how tall what blocks a walker is (m) */
  height: number
  /** different looks of the same kind */
  variants: number
  /** most triangles each form may have (props.test holds them to it) */
  budget: { near: number; far: number }
}

export const PROPS: Readonly<Record<PropKind, Readonly<PropInfo>>> = {
  'market-stall': { name: 'Market stall', hx: 1.33, hz: 0.98, height: 2.2, variants: 3, budget: { near: 16500, far: 2200 } },
  barrel: { name: 'Barrel', hx: 0.37, hz: 0.37, height: 0.95, variants: 3, budget: { near: 1800, far: 450 } },
  crates: { name: 'Crate stack', hx: 0.69, hz: 0.4, cx: 0.33, height: 1, variants: 2, budget: { near: 4000, far: 200 } },
  pottery: { name: 'Pottery', hx: 0.62, hz: 0.46, height: 0.85, variants: 2, budget: { near: 2800, far: 750 } },
  produce: { name: 'Spice and produce', hx: 0.66, hz: 0.5, height: 0.6, variants: 2, budget: { near: 3800, far: 450 } },
  well: { name: 'Well', hx: 1.22, hz: 1.05, height: 2.6, variants: 1, budget: { near: 8500, far: 700 } },
  bench: { name: 'Bench', hx: 0.86, hz: 0.36, height: 0.5, variants: 2, budget: { near: 800, far: 260 } },
  signpost: { name: 'Signpost', hx: 0.27, hz: 0.27, height: 2.7, variants: 2, budget: { near: 1300, far: 380 } },
  'street-lantern': { name: 'Street lantern', hx: 0.29, hz: 0.29, height: 3.1, variants: 2, budget: { near: 2700, far: 500 } },
  'weapon-rack': { name: 'Weapon rack', hx: 0.95, hz: 0.5, cz: 0.08, height: 1.6, variants: 2, budget: { near: 3000, far: 650 } },
  'armor-rack': { name: 'Armour stand', hx: 0.4, hz: 0.26, height: 1.8, variants: 1, budget: { near: 4000, far: 520 } },
  anvil: { name: 'Anvil', hx: 0.5, hz: 0.36, height: 0.85, variants: 1, budget: { near: 1100, far: 360 } },
  'quench-trough': { name: 'Quenching trough', hx: 0.68, hz: 0.36, height: 0.66, variants: 1, budget: { near: 1000, far: 260 } },
  'coal-hearth': { name: 'Coal hearth', hx: 1.1, hz: 0.62, cx: -0.31, height: 2.4, variants: 1, budget: { near: 8000, far: 620 } },
}

const BUILD: Readonly<Record<PropKind, (g: PropMesh, t: ThemeConfig, variant: number) => void>> = {
  'market-stall': marketStall,
  barrel,
  crates: crateStack,
  pottery: potteryGroup,
  produce,
  well,
  bench,
  signpost,
  'street-lantern': streetLantern,
  'weapon-rack': weaponRack,
  'armor-rack': armorRack,
  anvil,
  'quench-trough': quenchTrough,
  'coal-hearth': coalHearth,
}

/** One merged mesh, standing on y = 0 and facing +z. The same theme, kind and variant always give the same mesh. */
export function buildPropGeometry(kind: PropKind, theme: ThemeConfig, variant = 0, detail: PropDetail = 'near'): THREE.BufferGeometry {
  const info = PROPS[kind]
  if (!info) throw new Error(`unknown prop: ${String(kind)}`)
  const v = ((variant % info.variants) + info.variants) % info.variants
  const g = new PropMesh(theme.seed * 1009 + PROP_KINDS.indexOf(kind) * 101 + v * 13 + 5, detail === 'far')
  BUILD[kind](g, theme, v)
  return g.geometry()
}
