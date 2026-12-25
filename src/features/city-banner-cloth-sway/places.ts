// Where the cloth hangs (pure), in the two views of the walkable city. The yard side of the walls has its cloth already
// (`walls-gates-towers`, `city-wildlife-banners`), so this dresses what is bare: the walls' outer face, the War Gate's
// piers and towers, and the houses. Measured on the meshes themselves; the test holds every piece clear of stone, windows
// and arrow loops.
import { gatePlan } from '../../bases/city-details/walls-gates-towers/gate.ts'
import { perimeterFromLayout, planPerimeter } from '../../bases/city-details/walls-gates-towers/index.ts'
import type { DistrictLot, PrefabId } from '../../bases/city-details/modular-buildings/index.ts'
import type { BaseLayout } from '../../bases/layout/index.ts'
import type { ClothKind } from './looks.ts'

export interface Hang {
  id: string
  kind: ClothKind
  /** on a wall: the bar's middle. On a staff: the staff's foot, in the wall */
  x: number
  y: number
  z: number
  /** the way the cloth faces, or the staff points; 0 is +z */
  yaw: number
  /** times the picture's own size, and how many middles long */
  scale: number
  middles: number
  /** on a wall: metres from the bar back to the stone */
  back?: number
  /** on a staff: how steeply it rises, metres up for each metre out */
  rake?: number
}

export type ViewId = 'outpost' | 'city'
/** The two views' walls, as `CityWorld.makeDistrict` builds them. */
export const WALLS: Readonly<Record<ViewId, { height: number; watchtowers: number; damageTier: 'intact' | 'fortified' }>> = {
  outpost: { height: 5, watchtowers: 1, damageTier: 'intact' },
  city: { height: 9, watchtowers: 3, damageTier: 'fortified' },
}

/** Metres from the staff's foot to the cloth. */
export const STAFF_BARE = 0.38

type Local = Omit<Hang, 'id'>

const { PI } = Math
const both = (make: (side: 1 | -1) => Local): Local[] => [make(-1), make(1)]

/** A building's cloth in its own frame: front to +z, metres at scale 1. */
function onBuilding({ prefab, floors = 0, variant }: DistrictLot): Local[] {
  const none = (): Local[] => []
  const by: Readonly<Record<PrefabId, () => Local[]>> = {
    // on both gable ends, beside the window
    'barracks-lodge': () => [-2.4, 2.4].flatMap((z) => both((s) => ({ kind: 'banner', x: s * 8.17, y: 6.1, z, yaw: (s * PI) / 2, scale: 0.95, middles: 2, back: 0.27 }))),
    // on the end away from the workshop wing, a storey more where there is one
    'craftsman-guildhall': () => [-3.2, 3.2].map((z): Local => {
      const s = variant === 1 ? -1 : 1
      return { kind: 'banner', x: s * 6.8, y: floors > 2 ? 9.95 : 6.6, z, yaw: (s * PI) / 2, scale: 1, middles: floors > 2 ? 4 : 2, back: 0.42 }
    }),
    'tavern-hall': () => [-3.3, 3.3].flatMap((z) => both((s) => ({ kind: 'banner', x: s * 5.92, y: 3.85, z, yaw: (s * PI) / 2, scale: 0.86, middles: 0, back: 0.3 }))),
    // off the front corners, under the eaves
    'merchant-house': () => both((s) => ({ kind: 'pennant', x: s * 4.3, y: 8.2, z: 4.8, yaw: s * 0.8, scale: 0.8, middles: 1, rake: 0.2 })),
    // high on the Citadel's tower
    'watch-gate-annex': () => both((s) => ({ kind: 'pennant', x: -1.2 + s * 2.5, y: 10.2, z: 2.75, yaw: s * 0.8, scale: 1.3, middles: 1, rake: 0.3 })),
    'courtyard-shrine': none,
  }
  return by[prefab]()
}

/** A lot's cloth where it stands in the city. */
export function houseCloth(lot: DistrictLot, id: string): Hang[] {
  const { x, z, yaw = 0, scale: k = 1 } = lot
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  return onBuilding(lot).map((h, i): Hang => ({
    ...h, id: `${id}-${i + 1}`, x: x + (h.x * c + h.z * s) * k, y: h.y * k, z: z + (h.z * c - h.x * s) * k, yaw: h.yaw + yaw,
    scale: h.scale * k, ...(h.back ? { back: h.back * k } : {}),
  }))
}

/** The front wall's outer face, between its buttresses. */
function curtain(layout: BaseLayout, view: ViewId): Hang[] {
  const { height, watchtowers, damageTier } = WALLS[view]
  const { thickness } = layout.walls
  // (the upright face is set 0.3 back from the wall's foot; its mouldings stand out 0.15)
  const out = thickness / 2 - 0.3 + 0.24
  const spots: { x: number; joint: boolean }[] = []
  let z = 0
  for (const m of planPerimeter(perimeterFromLayout(layout, { height, watchtowers, damageTier }))) {
    if (m.kind !== 'wall' || m.side !== 'front') continue
    z = m.z
    const n = Math.max(1, Math.round(m.length / (damageTier === 'fortified' ? 4.55 : 6.5)))
    const bay = m.length / n
    for (let i = 1; i < n; i++) spots.push({ x: m.x - m.length / 2 + i * bay, joint: false })
    // where two runs meet there is half a bay on either side, and no arrow loop
    const end = m.x + m.length / 2
    if (Math.abs(end) > 14 && Math.abs(end) < layout.walls.inner.maxX - 6) spots.push({ x: end, joint: true })
  }
  return spots.map(({ x, joint }, i): Hang => ({
    id: `curtain-${i + 1}`, kind: 'tapestry', x, z: z + out, yaw: 0, back: 0.26,
    ...(view === 'outpost' ? { y: 4.2, scale: 0.89, middles: 0 } : joint ? { y: 7.3, scale: 1.12, middles: 4 } : { y: 4.95, scale: 1, middles: 1 }),
  }))
}

function gate(layout: BaseLayout, view: ViewId): Hang[] {
  const { height } = WALLS[view]
  const { gateOpening, inner, thickness } = layout.walls
  const opening = gateOpening.maxX - gateOpening.minX
  const plan = gatePlan({ opening, height, thickness })
  const mid = inner.maxZ + thickness / 2
  const out: Hang[] = []
  for (const s of [-1, 1] as const) {
    const side = s < 0 ? 'left' : 'right'
    // off the flanking towers' shoulders, along the wall: their fronts have a banner and an arrow loop
    const a = s * 0.9
    const r = plan.towerRadius - 0.4
    out.push({
      id: `tower-${side}`, kind: 'pennant', x: s * (opening / 2 + plan.towerRadius) + Math.sin(a) * r, y: view === 'city' ? 11.6 : 7.3, z: mid + plan.towerZ + Math.cos(a) * r,
      yaw: a, scale: view === 'city' ? 1.5 : 1.15, middles: 1, rake: 0.35,
    })
    const pier = layout.solids.find((o) => o.id === `gate-tower-${side}`)
    if (!pier) continue
    const xs = pier.area.map((p) => p.x)
    const zs = pier.area.map((p) => p.z)
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    // either side of the pier's fire, towards whoever comes down the avenue
    for (const e of [-1, 1]) {
      out.push({ id: `pier-${side}-${e < 0 ? 'a' : 'b'}`, kind: 'pennant', x: (x0 + x1) / 2 + e * 0.95, y: 5, z: z0 + 0.3, yaw: PI - e * 0.75, scale: 1, middles: 1, rake: 0.25 })
    }
    // and a great one on the side that looks into the yard
    out.push({ id: `pier-${side}`, kind: 'tapestry', x: s < 0 ? x0 - 0.02 : x1 + 0.02, y: 4.75, z: (z0 + z1) / 2, yaw: (s * PI) / 2, scale: 0.95, middles: 1, back: 0.3 })
  }
  return out
}

/** Metres that a tree's crown needs: no cloth hangs in its branches. */
const CROWN = 4.3

/** All the cloth of one view; `lots` are the buildings that stand in it, `trees` what grows there. */
export function planCloth(layout: BaseLayout, view: ViewId, lots: readonly DistrictLot[], trees: readonly { x: number; z: number }[] = []): Hang[] {
  return [...curtain(layout, view), ...gate(layout, view), ...lots.flatMap((l, i) => houseCloth(l, `${l.prefab}-${i + 1}`))]
    .filter((h) => trees.every((t) => Math.hypot(t.x - h.x, t.z - h.z) > CROWN))
}
