// All of a city's landmarks at once: one kit, one clock, one `dispose`.
import * as THREE from 'three'
import { starterBaseLayout, type BaseLayout } from '../../layout/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { PolyCollider } from '../../walker/collide.ts'
import { createFactionBanner } from './banners.ts'
import { createPlazaCenterpiece } from './centerpiece.ts'
import { Kit, type Landmark } from './kit.ts'
import { basePlacements, type LandmarkPlacements } from './placements.ts'
import { createGuardianStatue } from './statues.ts'
import { resolveTheme, type Theme, type ThemeConfig } from './theme.ts'

export interface CityLandmarksOptions {
  /** The base to dress; left out, the starter base of the theme's faction and seed. */
  layout?: BaseLayout
  /** Places of your own: whatever is given here takes the place of what the layout would have. */
  placements?: Partial<LandmarkPlacements>
}

export interface CityLandmarks extends Landmark {
  readonly theme: Theme
  readonly placements: LandmarkPlacements
  /** What a walker cannot walk through; adds to the base's own (`BaseCollider`). */
  readonly colliders: readonly PolyCollider[]
  /** How hard the wind blows: 0 still, 1 the usual, up to 2 a storm. */
  setWind(strength: number): void
  /** Draw calls (without shadows) and triangles with everything in view. */
  readonly cost: { calls: number; triangles: number }
}

export function createCityLandmarksSystem(input: FactionId | ThemeConfig, options: CityLandmarksOptions = {}): CityLandmarks {
  const theme = resolveTheme(input)
  const kit = new Kit(theme)
  const placements: LandmarkPlacements = { ...basePlacements(options.layout ?? starterBaseLayout(theme.faction, theme.seed)), ...options.placements }
  const made: (Landmark & { colliders: readonly PolyCollider[] })[] = []
  if (placements.centerpiece) made.push(createPlazaCenterpiece(kit, { placement: placements.centerpiece }))
  if (placements.guardians.length) made.push(createGuardianStatue(kit, { placements: placements.guardians }))
  if (placements.war.length) made.push(createFactionBanner(kit, { kind: 'war', placements: placements.war }))
  if (placements.pennants.length) made.push(createFactionBanner(kit, { kind: 'pennant', placements: placements.pennants }))
  // Strands of one length are one mesh.
  const strands = new Map<string, LandmarkPlacements['buntings'][number][]>()
  for (const s of placements.buntings) {
    const key = `${s.span.toFixed(2)}/${s.height}/${s.posts}`
    strands.set(key, [...(strands.get(key) ?? []), s])
  }
  for (const [first, ...rest] of strands.values()) {
    made.push(createFactionBanner(kit, { kind: 'bunting', placements: [first, ...rest], span: first.span, height: first.height, posts: first.posts }))
  }

  const object = new THREE.Group()
  object.name = `eb-landmarks-${theme.faction}`
  const cost = { calls: 0, triangles: 0 }
  for (const m of made) {
    object.add(m.object)
    m.object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const g = o.geometry as THREE.BufferGeometry
      const n = o instanceof THREE.InstancedMesh ? o.count : g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1
      cost.calls++
      cost.triangles += ((g.index ? g.index.count : g.attributes.position.count) / 3) * n
    })
  }
  return {
    theme, placements, object, cost,
    colliders: made.flatMap((m) => m.colliders),
    setWind(strength) {
      kit.uniforms.uWind.value = Number.isFinite(strength) ? Math.min(2, Math.max(0, strength)) : 1
    },
    update(dt) {
      kit.update(dt)
      for (const m of made) m.update(dt)
    },
    dispose() {
      for (const m of made) m.dispose()
      object.removeFromParent()
      kit.dispose()
    },
  }
}
