// A city's trees, planters, ivy, rocks and loose leaves: everything an InstancedMesh, about fifteen draw calls in all.
import * as THREE from 'three'
import { clamp, makeRng } from '../../core/index.ts'
import { floraMaterials } from './materials.ts'
import { floraSeed, PLANT, planFlora, siteFor, type FloraPlan, type FloraSite, type Plant } from './placement.ts'
import { accentModel, ivyModel, looseLeafModel, planterModel, rockModel, shrubModel, SOIL, treeModel, tuftModel, type PlantModel } from './shapes.ts'
import { FLORA_DETAIL, themeOf, type FloraDetail, type ThemeConfig } from './theme.ts'

export interface CityFloraOptions extends ThemeConfig {
  /** The place to fill; without one, the faction's starter base for this seed. */
  site?: FloraSite
  detail?: FloraDetail
  /** The ground's height at a point of the site (its own coordinates). */
  groundAt?: (x: number, z: number) => number
  /** Way the wind blows toward; without one, the game's own. */
  wind?: { x: number; z: number }
  shadows?: boolean
}

/** What stands in somebody's way, in the site's own coordinates. */
export interface FloraCollider { x: number; z: number; r: number; kind: 'tree' | 'canes' | 'planter' | 'rock' }

export interface CityFloraSystem {
  /** Add this to the scene; move or turn it to put the district somewhere else. */
  readonly group: THREE.Group
  readonly plan: FloraPlan
  readonly colliders: readonly FloraCollider[]
  /** Once a frame. `windStrength` 0 = still, 1 = a fresh breeze (as usual), 2 = a storm. */
  update(dt: number, windStrength?: number): void
  /** Takes it out of the scene and frees everything it made. */
  dispose(): void
  info(): { drawCalls: number; triangles: number; instances: number; time: number; wind: number }
}

const TAU = Math.PI * 2
const UP = new THREE.Vector3(0, 1, 0)

export function createCityFloraSystem(options: CityFloraOptions): CityFloraSystem {
  const { faction, detail = 'high', shadows = true, groundAt = () => 0 } = options
  const config: ThemeConfig = { faction, seed: options.seed, theme: options.theme }
  const theme = themeOf(config)
  const level = FLORA_DETAIL[detail]
  const site = options.site ?? siteFor(config)
  const plan = planFlora(config, site, detail)
  const mats = floraMaterials(faction, theme, detail, options.wind?.x ?? PLANT.windX, options.wind?.z ?? PLANT.windZ)
  const own = (part: number) => makeRng(floraSeed(config, part))

  const group = new THREE.Group()
  group.name = `city-flora-${faction}`
  const meshes: THREE.InstancedMesh[] = []
  const made: THREE.BufferGeometry[] = []
  const colliders: FloraCollider[] = []

  const at = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  const tip = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const matrix = new THREE.Matrix4()
  const tone = new THREE.Color()

  type Cast = 'leaves' | 'solid' | 'none'
  /** `n` copies of a model; `place` sets `at`, `turn`, `size` and `tone` for each. */
  const stand = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, n: number, cast: Cast, place: (i: number) => void): THREE.InstancedMesh | null => {
    made.push(geometry)
    if (n === 0) return null
    const mesh = new THREE.InstancedMesh(geometry, material, n)
    mesh.name = `flora-${name}`
    for (let i = 0; i < n; i++) {
      tone.setRGB(1, 1, 1)
      place(i)
      mesh.setMatrixAt(i, matrix.compose(at, turn, size))
      mesh.setColorAt(i, tone)
    }
    mesh.castShadow = shadows && cast !== 'none'
    mesh.receiveShadow = shadows
    if (cast === 'leaves') mesh.customDepthMaterial = mats.leafDepth
    mesh.computeBoundingSphere()
    // (room for the wind, so a crown at the edge of the view is not dropped while it leans in)
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1
    meshes.push(mesh)
    group.add(mesh)
    return mesh
  }
  const put = (p: Plant, y = 0, scale = p.scale): void => {
    at.set(p.x, groundAt(p.x, p.z) + y, p.z)
    turn.setFromAxisAngle(UP, p.yaw)
    size.setScalar(scale)
  }
  /** No two plants quite the same green. */
  const vary = (tint: number, by = 0.16): void => {
    const l = 1 - by / 2 + tint * by
    tone.setRGB(l * (0.95 + tint * 0.1), l, l * (1.04 - tint * 0.08))
  }

  for (let v = 0; v < PLANT.variants; v++) {
    const some = plan.trees.filter((t) => t.variant === v)
    const model = treeModel(theme, own(20 + v), level.cards, level.sides)
    stand(`tree-${v}-wood`, model.wood, mats.wood, some.length, 'solid', (i) => { put(some[i]); vary(some[i].tint) })
    stand(`tree-${v}-leaves`, model.leaves, mats.leaves, some.length, 'leaves', (i) => { put(some[i]); vary(some[i].tint) })
  }
  for (const t of plan.trees) colliders.push({ x: t.x, z: t.z, r: theme.tree.radius * 1.5 * t.scale, kind: 'tree' })

  const accent: PlantModel = accentModel(theme, own(30), level.cards, level.sides)
  stand('accent-wood', accent.wood, mats.wood, plan.accents.length, 'solid', (i) => { put(plan.accents[i]); vary(plan.accents[i].tint) })
  stand('accent-leaves', accent.leaves, mats.leaves, plan.accents.length, 'leaves', (i) => { put(plan.accents[i]); vary(plan.accents[i].tint) })
  for (const a of plan.accents) {
    colliders.push({ x: a.x, z: a.z, kind: theme.accent.kind === 'canes' ? 'canes' : 'tree', r: (theme.accent.kind === 'canes' ? theme.accent.spread + 0.05 : theme.tree.radius * theme.accent.scale * 1.8) * a.scale })
  }

  // Ivy hangs by its top, so a tall patch is a stretched one: `wide` and `high` are its real size.
  const ivy = ivyModel(theme, own(31), level.cards)
  const hang = (i: number): void => {
    const p = plan.ivy[i]
    at.set(p.x, groundAt(p.x, p.z) + p.y, p.z)
    turn.setFromAxisAngle(UP, p.yaw)
    // (every other one the other way round: half as much to recognise)
    size.set(p.tint < 0.5 ? -p.wide : p.wide, p.high, (p.wide + p.high) / 2)
    vary(p.tint, 0.22)
  }
  stand('ivy-stems', ivy.wood, mats.wood, plan.ivy.length, 'none', hang)
  stand('ivy-leaves', ivy.leaves, mats.leaves, plan.ivy.length, 'none', hang)

  const stone = { planter: theme.colors.planter, moss: theme.colors.moss, soil: theme.colors.soil, mossy: theme.mossy }
  stand('planters', planterModel(theme.planter, stone, own(32), detail === 'high'), mats.stone, plan.planters.length, 'solid', (i) => { put(plan.planters[i]); vary(plan.planters[i].tint, 0.1) })
  for (const p of plan.planters) colliders.push({ x: p.x, z: p.z, r: (theme.planter === 'trough' ? 0.9 : 0.8) * p.scale, kind: 'planter' })

  // Two bushes in a trough, one big one in a round planter, the rest free on the ground.
  const bushes: { p: Plant; x: number; y: number; z: number; s: number }[] = []
  for (const p of plan.planters) {
    const wide = theme.planter === 'trough'
    for (const side of wide ? [-1, 1] : [0]) {
      const off = side * 0.38 * p.scale
      bushes.push({ p, x: p.x + Math.cos(p.yaw) * off, z: p.z - Math.sin(p.yaw) * off, y: (SOIL - 0.06) * p.scale, s: (wide ? 0.88 + 0.12 * side * (p.tint - 0.5) : 1.12) * p.scale })
    }
  }
  for (const p of plan.shrubs) bushes.push({ p, x: p.x, y: -0.03, z: p.z, s: p.scale })
  stand('shrubs', shrubModel(own(33), level.cards), mats.leaves, bushes.length, 'leaves', (i) => {
    const b = bushes[i]
    at.set(b.x, groundAt(b.p.x, b.p.z) + b.y, b.z)
    turn.setFromAxisAngle(UP, b.p.yaw + i * 1.7)
    size.setScalar(b.s)
    vary(b.p.tint, 0.24)
  })

  stand('tufts', tuftModel(), mats.leaves, plan.tufts.length, 'none', (i) => { put(plan.tufts[i]); vary(plan.tufts[i].tint, 0.3) })

  for (let v = 0; v < PLANT.variants; v++) {
    const some = plan.boulders.filter((b) => b.variant === v)
    stand(`rocks-${v}`, rockModel(theme.colors.rock, theme.colors.moss, theme.mossy, own(34 + v), detail === 'low' ? 3 : 4), mats.stone, some.length, 'solid', (i) => {
      put(some[i])
      size.set(some[i].scale * 1.9, some[i].scale * 1.75 * some[i].flat, some[i].scale * 1.6)
      vary(some[i].tint, 0.14)
    })
  }
  for (const b of plan.boulders) if (b.scale > 0.3) colliders.push({ x: b.x, z: b.z, r: b.scale * 0.95, kind: 'rock' })

  stand('pebbles', rockModel(theme.colors.rock, theme.colors.moss, theme.mossy * 0.25, own(36), detail === 'low' ? 0 : 1, 1.2), mats.stone, plan.pebbles.length, 'none', (i) => {
    const p = plan.pebbles[i]
    put(p, -p.scale * 0.1)
    size.set(p.scale * 2, p.scale * 1.3, p.scale * (1.5 + p.tint * 0.6))
    vary(p.tint, 0.4)
  })

  // Loose leaves: the first `flying` of them leave the trees, sail down the wind and land; the rest lie where others fell.
  const flying = plan.trees.length > 0 ? Math.round(level.drift * theme.drifting) : 0
  const lying = plan.trees.length > 0 ? Math.round(level.drift * 1.4 * theme.drifting) : 0
  const leafSize = theme.leafShape === 'maple' ? 0.15 : theme.leafShape === 'blossom' ? 0.055 : 0.11
  const rnd = own(40)
  const away = mats.wind.uFloraDir.value
  interface Loose { x: number; y: number; z: number; ground: number; rate: number; from: number; spin: number; swing: number; size: number }
  const loose: Loose[] = []
  const DRIFT = 7
  for (let i = 0; i < flying; i++) {
    const t = plan.trees[Math.floor(rnd() * plan.trees.length)]
    const a = rnd() * TAU
    const d = Math.sqrt(rnd()) * 2.6 * t.scale
    const x = t.x + Math.sin(a) * d
    const z = t.z + Math.cos(a) * d
    const y = theme.tree.trunk * t.scale * (0.9 + rnd() * 0.45) + (theme.tree.trunk < 4 ? 1 : 0)
    // A leaf falls about 0.6 m/s.
    loose.push({ x, y, z, ground: groundAt(x, z), rate: (0.5 + rnd() * 0.3) / y, from: rnd(), spin: rnd() * TAU, swing: 0.25 + rnd() * 0.4, size: leafSize * (0.75 + rnd() * 0.5) })
  }
  const drift = stand('loose-leaves', looseLeafModel(), mats.leaves, flying + lying, 'none', () => {
    const t = plan.trees[Math.floor(rnd() * plan.trees.length)]
    const a = rnd() * TAU
    const d = 0.4 + Math.sqrt(rnd()) * 3.4
    const x = t.x + Math.sin(a) * d + away.x * 0.8
    const z = t.z + Math.cos(a) * d + away.y * 0.8
    at.set(x, groundAt(x, z) + 0.012, z)
    turn.setFromAxisAngle(UP, rnd() * TAU).multiply(tip.setFromAxisAngle(at.clone().set(1, 0, 0), (rnd() - 0.5) * 0.4))
    size.setScalar(leafSize * (0.75 + rnd() * 0.5))
    vary(rnd(), 0.45)
  })
  if (drift) {
    drift.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // They travel: no sphere round where they began would hold them.
    drift.frustumCulled = false
  }

  let time = 0
  let fall = 0
  let wind = 1
  const axis = new THREE.Vector3()
  const blowLoose = (): void => {
    if (!drift || flying === 0) return
    for (let i = 0; i < flying; i++) {
      const l = loose[i]
      const age = (l.from + fall * l.rate) % 1
      // In the air for most of its time, then still on the ground until it is gone.
      const air = Math.min(1, age / 0.86)
      const sway = Math.sin(time * 1.7 + l.spin) * l.swing * (1 - air * air)
      const far = air * DRIFT * wind * (0.55 + l.swing)
      at.set(l.x + away.x * far - away.y * sway, Math.max(l.ground + 0.015, l.ground + l.y * (1 - air)), l.z + away.y * far + away.x * sway)
      const roll = air < 1 ? l.spin + air * l.y * 2.6 : l.spin
      axis.set(Math.sin(l.spin * 3), 0.35, Math.cos(l.spin * 3)).normalize()
      turn.setFromAxisAngle(UP, roll)
      // It tumbles, and lies flat when it lands.
      tip.setFromAxisAngle(axis, Math.sin(roll * 1.6) * 1.3 * ramp01((1 - air) * 8))
      turn.multiply(tip)
      size.setScalar(l.size * ramp01(age * 14) * ramp01((1 - age) * 14))
      drift.setMatrixAt(i, matrix.compose(at, turn, size))
    }
    drift.instanceMatrix.clearUpdateRanges()
    // Until the first upload the whole buffer has to go.
    if (sent) drift.instanceMatrix.addUpdateRange(0, flying * 16)
    drift.instanceMatrix.needsUpdate = true
  }
  let sent = false
  if (drift) drift.onAfterRender = () => { sent = true }
  blowLoose()

  let gone = false
  return {
    group,
    plan,
    colliders,
    update(dt, windStrength = 1) {
      if (gone) return
      // (a tab that slept comes back with one long frame)
      const d = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1)
      const want = clamp(Number.isFinite(windStrength) ? windStrength : 1, 0, 2)
      wind += (want - wind) * (1 - Math.exp(-d * 1.6))
      // The clock itself runs faster in a stronger wind; it is added up, so a change of wind never makes a leaf jump.
      time += d * (0.7 + 0.45 * wind)
      fall += d * (0.75 + 0.25 * wind)
      mats.wind.uFloraTime.value = time
      mats.wind.uFloraWind.value = wind
      blowLoose()
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const m of meshes) m.dispose()
      for (const g of made) g.dispose()
      mats.dispose()
      group.clear()
    },
    info() {
      let triangles = 0
      let instances = 0
      for (const m of meshes) {
        const g = m.geometry
        triangles += ((g.index?.count ?? g.getAttribute('position').count) / 3) * m.count
        instances += m.count
      }
      return { drawCalls: meshes.length, triangles, instances, time, wind }
    },
  }
}

const ramp01 = (v: number): number => {
  const t = clamp(v, 0, 1)
  return t * t * (3 - 2 * t)
}
