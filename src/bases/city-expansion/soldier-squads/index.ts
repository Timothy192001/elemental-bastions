// Soldier squads for a base's city: the hero's own fighter under arms, in the faction's colours, marching in step from the
// barracks to the walls and home again. One call makes it; put `group` in the scene and call `update` once a frame.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import type { BaseHeroOptions } from '../../hero/index.ts'
import { DRILL, SquadMarch, columnRoom, type MarchSoldier, type MarchingSquad } from './formationMarch.ts'
import { planMarchesGently, type March, type OpenGround, type Point } from './openGround.ts'
import { bakeSoldier, type SquadQuality } from './soldierBake.ts'
import { SquadUnitMesh, type SquadMeshInfo } from './squadUnitMesh.ts'

export * from './openGround.ts'
export * from './formationMarch.ts'
export { SQUAD_LOOKS, type SquadLook } from './gear.ts'
export { simplify, type Shape } from './simplify.ts'
export { BAKE, bakeSoldier, type BakedSoldier, type SquadQuality } from './soldierBake.ts'
export { DRAW, SquadUnitMesh, type SquadMeshInfo } from './squadUnitMesh.ts'

export interface SoldierSquadsOptions {
  faction: FactionId
  /** The city: where the barracks and the walls are. */
  layout: BaseLayout
  /** What else stands in the streets (`openGroundOf(layout, plan.taken)`); without it only the layout's own houses count. */
  open?: OpenGround
  /** Places nobody marches over: market stalls, a smith at work. */
  keepClear?: readonly (Point & { radius: number })[]
  /** Squads wanted, soldiers in each, how many abreast. A city with narrow lanes gets fewer squads, or fewer abreast. */
  squads?: number
  size?: number
  files?: number
  seed?: number
  quality?: SquadQuality
  /** Marches worked out before (`system.marches`; plain numbers that can be kept): no planning at all. */
  marches?: readonly March[]
  groundAt?: (x: number, z: number) => number
  /** The running game's stage, if there is one: the soldiers' body then shares its clips. */
  stage?: BaseHeroOptions['stage']
}

export interface SoldierSquadsInfo extends SquadMeshInfo {
  squads: number
  /** Everything is there: routes planned, soldiers made. */
  ready: boolean
  /** Bytes of textures one faction's soldiers take on the graphics card, however many there are. */
  textureBytes: number
}

export interface SoldierSquadsSystem {
  readonly group: THREE.Group
  /** Resolves when there is something to see; false if the soldiers' files could not be had. Never rejects. */
  readonly ready: Promise<boolean>
  readonly marches: readonly March[]
  readonly squads: readonly MarchingSquad[]
  readonly soldiers: readonly MarchSoldier[]
  /** Once a frame. Columns halt for the player and for `others`; `camera` picks who is drawn, and how finely. */
  update(dt: number, player?: Readonly<{ x: number; z: number }> | null, camera?: THREE.Camera | null, others?: readonly Point[]): void
  /** Sends the squads that are at the barracks out at once. */
  sound(): void
  /** Circles nobody walks through: the soldiers near a point. */
  colliders(near: Point, within?: number): { x: number; z: number; radius: number }[]
  info(): SoldierSquadsInfo
  dispose(): void
}

export const SQUADS = { count: 5, size: 12, files: 2 } as const

const rest = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

export function createSoldierSquads(o: SoldierSquadsOptions): SoldierSquadsSystem {
  const group = new THREE.Group()
  group.name = 'soldier-squads'
  const count = Math.max(0, Math.floor(o.squads ?? SQUADS.count)), size = Math.max(1, Math.floor(o.size ?? SQUADS.size))
  let files = Math.min(size, Math.max(1, Math.floor(o.files ?? SQUADS.files)))
  let march: SquadMarch | null = null, mesh: SquadUnitMesh | null = null, marches: readonly March[] = [], gone = false

  const plan = async (): Promise<readonly March[]> => {
    if (o.marches) return o.marches
    let best: readonly March[] = []
    // a lane too narrow for three abreast has room for two
    for (let f = files; f >= 1 && !gone; f--) {
      const found = await planMarchesGently(o.layout, { count, ...columnRoom(size, f), open: o.open, keepClear: o.keepClear }, rest)
      if (found.length > best.length) {
        best = found
        files = f
      }
      if (best.length >= Math.min(count, 2)) break
    }
    return best
  }
  const make = async (): Promise<boolean> => {
    const [soldier, ways] = await Promise.all([bakeSoldier(o.faction, o.quality ?? 'high', { stage: o.stage }), plan()])
    if (gone || !soldier) return false
    marches = ways
    march = new SquadMarch({ marches: ways, size, files, seed: o.seed ?? 1, strideLength: soldier.strideLength })
    mesh = new SquadUnitMesh(soldier, Math.max(1, march.soldiers.length))
    group.add(mesh.group)
    return true
  }
  const ready = make().catch((e) => {
    console.warn('soldier squads:', e)
    return false
  })
  const people: Point[] = []

  return {
    group, ready,
    get marches() { return marches },
    get squads() { return march?.squads ?? [] },
    get soldiers() { return march?.soldiers ?? [] },
    update(dt, player, camera, others) {
      if (!march || !mesh || gone) return
      people.length = 0
      if (player) people.push(player)
      if (others) people.push(...others)
      march.update(dt, people)
      mesh.draw(dt, march.soldiers, camera ?? null, o.groundAt)
    },
    sound: () => march?.sound(),
    colliders(near, within = 3) {
      const out: { x: number; z: number; radius: number }[] = []
      for (const s of march?.soldiers ?? []) if ((s.x - near.x) ** 2 + (s.z - near.z) ** 2 < within * within) out.push({ x: s.x, z: s.z, radius: DRILL.body })
      return out
    },
    info: () => ({ ...(mesh?.info() ?? { soldiers: 0, drawn: [], triangles: 0, calls: 0 }), squads: march?.squads.length ?? 0, ready: !!mesh, textureBytes: mesh?.soldier.bytes ?? 0 }),
    dispose() {
      // (the baked soldier is kept for the next city; `bakeSoldier(...)` then `dispose()` frees it)
      gone = true
      mesh?.dispose()
      mesh = march = null
      group.removeFromParent()
    },
  }
}
