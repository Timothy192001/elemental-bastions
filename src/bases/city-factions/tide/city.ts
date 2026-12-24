// Puts the Tide city together: one group, a sub-group for each part, one clock, one way to take it all down.
import * as THREE from 'three'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import type { Rect } from '../../layout/index.ts'
import {
  buildCitadel,
  buildGate,
  buildHouses,
  buildStalls,
  buildWalls,
  merlonGeometry,
  type Fittings,
  type Merlon,
} from './architecture.ts'
import { buildBraziers, buildMist, type Flame } from './atmosphere.ts'
import { buildCanals, buildGround, canalCuts } from './canals.ts'
import { resolveTheme, type TideCityConfig, type TideModule, type TideTheme } from './config.ts'
import { crystal, icicle, metricUvs, withWornEdges, type Builder } from './geo.ts'
import { createTideMaterials, dressInTide, type TideMaterials } from './materials.ts'
import { planTideCity, type TidePlan } from './plan.ts'
import { TILE } from './textures.ts'

export interface TideCitySkin {
  /** The whole city, its ground at y = 0, the War Gate toward +z. Move, turn and copy it as one thing. */
  group: THREE.Group
  /** The same parts by name, to hide one or to put another kit's in its place. */
  modules: Readonly<Partial<Record<TideModule, THREE.Group>>>
  /** The PBR materials by what they are, shared by every mesh here. */
  materials: TideMaterials['slots']
  /** Puts those materials on another kit's meshes, by name; call what it returns to take them off again. */
  dress(root: THREE.Object3D): () => void
  /** Every frame, in seconds: the water, the ice on it, flames, mist and motes. */
  update(dt: number): void
  /** 0 night to 1 day: windows and fire glow show at night, mist and motes darken. */
  setDaylight(day: number): void
  /** Every flame, for whoever adds real lights (this kit adds none). City frame. */
  flames: readonly Readonly<Flame>[]
  /** Holes the ground must have for the canals, for when another kit draws the ground. City frame. */
  canalCuts: readonly Rect[]
  plan: Readonly<TidePlan>
  faction: FactionId
  stats: { drawCalls: number; triangles: number }
  dispose(): void
}

function icicleMesh(list: THREE.Matrix4[], mats: TideMaterials, light: boolean): THREE.InstancedMesh {
  const g = icicle(light)
  metricUvs(g, TILE.ice)
  const p = g.getAttribute('position')
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3))
  const mesh = new THREE.InstancedMesh(g, mats.slots.ice, list.length)
  mesh.name = 'tide-icicles'
  list.forEach((m, i) => mesh.setMatrixAt(i, m))
  return mesh
}

function merlonMeshes(list: Merlon[], mats: TideMaterials): THREE.Object3D[] {
  if (!list.length) return []
  const m = new THREE.Matrix4()
  return merlonGeometry()
    .meshes(mats.slots)
    .map((proto) => {
      const mesh = new THREE.InstancedMesh(proto.geometry, proto.material, list.length)
      mesh.name = `tide-merlons-${proto.name.slice(5)}`
      list.forEach((k, i) => mesh.setMatrixAt(i, m.makeRotationY(k.yaw).scale(new THREE.Vector3(k.size, k.size, k.size)).setPosition(k.x, k.y, k.z)))
      mesh.castShadow = mesh.receiveShadow = true
      return mesh
    })
}

/** Loose clusters about the city: three crystals, each instanced. */
function clusterMeshes(theme: TideTheme, plan: TidePlan, mats: TideMaterials): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  const shapes = 3
  const lists: THREE.Matrix4[][] = Array.from({ length: shapes }, () => [])
  for (const c of plan.clusters) {
    const rnd = makeRng(c.seed)
    const count = 5 + Math.floor(rnd() * 4)
    for (let i = 0; i < count; i++) {
      const h = c.size * (i === 0 ? 1.9 : 0.6 + rnd() * 0.75)
      const wide = c.size * (i === 0 ? 1.7 : 1.05) * (0.8 + rnd() * 0.35)
      const a = ((i + rnd() * 0.6) / Math.max(1, count - 1)) * Math.PI * 2
      const lean = i === 0 ? (rnd() - 0.5) * 0.16 : 0.24 + rnd() * 0.4
      const off = i === 0 ? 0 : c.size * 0.3
      const m = new THREE.Matrix4()
        .makeTranslation(c.x + Math.sin(a) * off, -0.08 * h, c.z + Math.cos(a) * off)
        .multiply(new THREE.Matrix4().makeRotationY(a))
        .multiply(new THREE.Matrix4().makeRotationX(lean))
        .scale(new THREE.Vector3(wide, h, wide))
      lists[i % shapes].push(m)
    }
  }
  lists.forEach((list, k) => {
    if (!list.length) return
    const g = crystal(makeRng(theme.seed * 3 + k))
    metricUvs(g, TILE.ice, k * 0.31, k * 0.17)
    const mesh = new THREE.InstancedMesh(g, mats.slots.ice, list.length)
    mesh.name = `tide-crystals-${k}`
    list.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.castShadow = mesh.receiveShadow = true
    out.push(mesh)
  })
  return out
}

/** What `root` costs to draw, before shadows. */
function measure(root: THREE.Object3D): TideCitySkin['stats'] {
  const stats = { drawCalls: 0, triangles: 0 }
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isMesh && !(o as THREE.Points).isPoints) return
    stats.drawCalls++
    if (!mesh.isMesh) return
    const g = mesh.geometry
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3
    stats.triangles += n * (mesh.isInstancedMesh ? mesh.count : 1)
  })
  return stats
}

/**
 * Builds a whole Tide city on the plan of `starterBaseLayout('tide', seed)`. The first one paints the shared
 * textures, so make it behind a loading screen; later ones reuse them.
 */
export function buildTideCitySkin(config: TideCityConfig): TideCitySkin {
  const theme = resolveTheme(config)
  return withWornEdges(theme.quality === 'desktop', () => build(theme))
}

function build(theme: TideTheme): TideCitySkin {
  const plan = planTideCity(theme)
  const mats = createTideMaterials(theme)
  const on = theme.modules
  const group = new THREE.Group()
  group.name = 'tide-city'
  const modules: Partial<Record<TideModule, THREE.Group>> = {}
  const put = (id: TideModule, objects: readonly THREE.Object3D[], icicles: THREE.Matrix4[] = []): void => {
    const g = new THREE.Group()
    g.name = `tide-${id}`
    if (objects.length) g.add(...objects)
    if (icicles.length) g.add(icicleMesh(icicles, mats, theme.quality === 'phone'))
    modules[id] = g
    group.add(g)
  }
  const built = (id: TideModule, b: Builder, merlons: Merlon[] = []): void => put(id, [...b.meshes(mats.slots), ...merlonMeshes(merlons, mats)], b.icicles)

  const fittings: Fittings = { beacons: [] }
  if (on.ground) put('ground', [buildGround(theme, plan, mats.slots.paving)])
  if (on.walls) {
    const w = buildWalls(theme, plan, fittings)
    built('walls', w.b, w.merlons)
  }
  if (on.gate) {
    const g = buildGate(theme, plan, fittings)
    built('gate', g.b, g.merlons)
  }
  if (on.citadel) built('citadel', buildCitadel(theme, plan, fittings))
  if (on.houses) built('houses', buildHouses(theme, plan))
  if (on.stalls) built('stalls', buildStalls(theme, plan))
  const canals = on.canals ? buildCanals(theme, plan, mats) : null
  if (canals) put('canals', canals.objects, canals.icicles)
  if (on.spires) put('spires', clusterMeshes(theme, plan, mats))
  if (on.braziers) put('braziers', buildBraziers(theme, plan, fittings.beacons, mats))
  if (on.atmosphere) put('atmosphere', buildMist(theme, plan, mats))

  // Nothing here moves but what the shaders and `update` move.
  group.traverse((o) => {
    if (o !== group) o.matrixAutoUpdate = false
  })

  const flames: Flame[] = on.braziers
    ? [...plan.braziers.map((p) => ({ x: p.x, y: 1.16, z: p.z, size: 1.15 })), ...fittings.beacons]
    : []
  const { clock } = mats
  const undress = new Set<() => void>()
  let done = false
  const skin: TideCitySkin = {
    group,
    modules,
    materials: mats.slots,
    plan,
    flames,
    faction: theme.faction,
    canalCuts: on.canals ? canalCuts(plan) : [],
    stats: measure(group),
    dress(root) {
      const off = dressInTide(root, mats.slots)
      const once = (): void => {
        if (undress.delete(once)) off()
      }
      undress.add(once)
      return once
    },
    update(dt) {
      if (done || !(dt > 0)) return
      // A tab left in the background comes back with a huge step.
      const step = Math.min(dt, 0.1)
      clock.uTideTime.value = (clock.uTideTime.value + step) % 3600
      clock.uTideFlow.value = (clock.uTideFlow.value + (step * theme.flow) / TILE.water) % 1
      canals?.update(step)
    },
    setDaylight(day) {
      const k = clamp(day, 0, 1)
      clock.uTideDay.value = k
      mats.slots.glass.emissiveIntensity = 1.7 - 1.67 * k
    },
    dispose() {
      if (done) return
      done = true
      for (const off of [...undress]) off()
      group.removeFromParent()
      const own = new Set(Object.values(mats.slots) as THREE.Material[])
      group.traverse((o) => {
        const mesh = o as THREE.InstancedMesh
        if (!mesh.geometry) return
        mesh.geometry.dispose()
        const m = mesh.material as THREE.Material
        if (!own.has(m)) m.dispose()
        if (mesh.isInstancedMesh) mesh.dispose()
      })
      group.clear()
      mats.dispose()
    },
  }
  return skin
}

