// Puts a whole Gale city together: the plan, the merged stonework, the copies, the cloth, the chimes and the clouds.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { makeGaleMaterials, type GaleMaterials } from './materials.ts'
import { Mesher } from './mesh.ts'
import { stepClock, vaneSpeed, vaneYaw, WIND } from './motion.ts'
import {
  at, BALUSTER, buildBridge, buildChime, buildCliff, buildCloth, buildHouse, buildPavilion, buildPinnacle, buildPortal,
  buildStack, buildStackWall, buildStair, buildTerrace, buildVaneArrow, buildVaneCups, buildVanePole, LAMP_ARCHES, newParts,
  type ChimeHook, type Parts, type Solid,
} from './parts.ts'
import { bridgeAt, floorAt, planGaleCity, solidsOf, type GalePlan, type Vec3 } from './plan.ts'
import { SURFACE_TILE, type GaleSurface } from './textures.ts'
import { resolveGaleTheme, type GaleCityConfig, type GalePalette, type GaleTheme } from './theme.ts'

/** The city's parts, each a group of its own to hide, move or leave out. */
export type GaleModule = 'stonework' | 'pavilions' | 'pinnacles' | 'vanes' | 'pennants' | 'chimes' | 'clouds'

export interface GaleCitySkin {
  /** Add this to the scene. The city's plaza floor lies at its y = 0; the cliff climbs toward -z. */
  group: THREE.Group
  modules: Readonly<Record<GaleModule, THREE.Group>>
  /** The city's own surfaces, ready for other meshes (uv in metres over `SURFACE_TILE`). */
  materials: Readonly<Record<GaleSurface, THREE.MeshStandardMaterial>>
  theme: GaleTheme
  plan: GalePlan
  cost: { triangles: number; drawCalls: number }
  /** Once a frame, `dt` in seconds. */
  update(dt: number): void
  /** 0 still .. 1 usual .. 2 storm */
  setWind(wind: number): void
  recolour(palette: Partial<GalePalette>): void
  /** Dresses other meshes in this city's materials; `surfaceOf` returns null for those to leave alone. */
  applyMaterials(root: THREE.Object3D, surfaceOf: (mesh: THREE.Mesh) => GaleSurface | null): number
  /** Height of the walkable ground at a place in the city's frame, or null. */
  floorAt(x: number, z: number): number | null
  /** Upright cylinders that stand in the way, in the city's frame. */
  solids: ReturnType<typeof solidsOf>
  dispose(): void
}

const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

function ropePoint(r: GalePlan['ropes'][number], t: number): Vec3 {
  return {
    x: r.from.x + (r.to.x - r.from.x) * t,
    y: r.from.y + (r.to.y - r.from.y) * t - r.sag * 4 * t * (1 - t),
    z: r.from.z + (r.to.z - r.from.z) * t,
  }
}

export function buildGaleCitySkin(config: GaleCityConfig): GaleCitySkin {
  const theme = resolveGaleTheme(config)
  const plan = planGaleCity(theme)
  const mats: GaleMaterials = makeGaleMaterials(theme)
  const rng = makeRng(theme.seed ^ 0x51c3)
  const { detail, weathering } = theme

  const group = new THREE.Group()
  group.name = `gale-city-${theme.tier}-${theme.seed}`
  const names: readonly GaleModule[] = ['stonework', 'pavilions', 'pinnacles', 'vanes', 'pennants', 'chimes', 'clouds']
  const modules = Object.fromEntries(names.map((name) => {
    const g = new THREE.Group()
    g.name = `gale-${name}`
    group.add(g)
    return [name, g]
  })) as Record<GaleModule, THREE.Group>

  const meshes: THREE.Mesh[] = []
  const add = <T extends THREE.Mesh>(where: GaleModule, name: string, mesh: T, cast = true): T => {
    mesh.name = `gale-${name}`
    mesh.castShadow = cast
    mesh.receiveShadow = where !== 'clouds'
    modules[where].add(mesh)
    meshes.push(mesh)
    return mesh
  }
  const copies = (where: GaleModule, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, at_: readonly THREE.Matrix4[], cast = true): THREE.InstancedMesh | null => {
    if (!at_.length) {
      geo.dispose()
      return null
    }
    const mesh = new THREE.InstancedMesh(geo, mat, at_.length)
    at_.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.computeBoundingSphere()
    return add(where, name, mesh, cast)
  }
  const solids = (parts: Parts, each: (surface: Solid, geo: THREE.BufferGeometry) => void): void => {
    for (const [surface, m] of Object.entries(parts) as [Solid, Mesher][]) if (m.triangles) each(surface, m.build())
  }

  // ---- stonework: everything there is one of, merged by material
  const parts = newParts(detail)
  const balusters: Vec3[] = []
  for (const t of plan.terraces) {
    buildTerrace(parts, plan, t, weathering, balusters)
    buildCliff(parts, plan, t, weathering, detail)
  }
  for (const s of plan.stairs) buildStair(parts, plan, s, weathering)
  for (const s of plan.stacks) buildStack(parts, s, theme.seed, weathering, detail)
  for (const b of plan.bridges) {
    buildBridge(parts, b, weathering, detail)
    buildStackWall(parts, plan.stacks[b.stack], b, weathering)
  }
  // doors and shutters are painted in the pennants' dye: what turns this cedar into that, a little faded
  const wood = new THREE.Color(theme.palette.cedar)
  const coat = new THREE.Color(theme.palette.cloth).lerp(new THREE.Color(0x9a9a94), 0.22)
  const paint = [coat.r / wood.r, coat.g / wood.g, coat.b / Math.max(0.02, wood.b)].map((c) => Math.min(4, c * 1.25)) as [number, number, number]
  plan.houses.forEach((h, i) => buildHouse(parts, h, theme.seed + i * 131, weathering, paint))
  const portal = newParts(detail)
  buildPortal(portal, detail, paint)
  for (const m of plan.masts) {
    parts.stone.place(at(m.x, m.y, m.z))
    parts.stone.box(0, 0.22, 0, 0.62, 0.44, 0.62, SURFACE_TILE.stone, 'x', 0.05)
    parts.cedar.place(at(m.x, m.y, m.z))
    parts.cedar.lathe(0, 0.4, 0, [[0.095, 0], [0.085, m.height * 0.5], [0.05, m.height - 0.4]], 8, SURFACE_TILE.cedar)
    parts.brass.place(at(m.x, m.y + m.height, m.z))
    parts.brass.lathe(0, -0.04, 0, [[0.05, 0], [0.1, 0.03], [0.1, 0.08], [0.04, 0.12], [0.09, 0.22], [0.07, 0.32], [0, 0.46]], 10, 1)
  }
  parts.cedar.place(null, [1.25, 1.35, 1.4])
  for (const r of plan.ropes) {
    const n = 14
    for (let i = 0; i < n; i++) parts.cedar.bar(ropePoint(r, i / n), ropePoint(r, (i + 1) / n), 0.018, 4, SURFACE_TILE.cedar)
  }
  solids(parts, (surface, geo) => add('stonework', surface, new THREE.Mesh(geo, mats.city[surface])))
  const doors = plan.portals.map((p) => at(p.x, p.y, p.z, p.yaw))
  solids(portal, (surface, geo) => copies('stonework', `portal-${surface}`, geo, mats.city[surface], doors, false))
  const post = new Mesher()
  post.lathe(0, 0, 0, detail === 'low' ? BALUSTER.filter((_, i) => i % 2 === 0) : BALUSTER, detail === 'low' ? 5 : 8, SURFACE_TILE.stone)
  copies('stonework', 'balusters', post.build(), mats.city.stone, balusters.map((b) => at(b.x, b.y, b.z)), detail !== 'low')

  // ---- pavilions, and where their chimes hang
  const hooks: ChimeHook[] = []
  const small = plan.pavilions.filter((p) => !p.great)
  const unit = newParts(detail)
  const unitHooks = buildPavilion(unit, { radius: 3.3, great: false }, detail)
  const smallAt = small.map((p) => at(p.x, p.y, p.z, p.yaw, p.radius / 3.3))
  solids(unit, (surface, geo) => copies('pavilions', `pavilion-${surface}`, geo, mats.city[surface], smallAt))
  const hang = (list: readonly ChimeHook[], m: THREE.Matrix4, s: number): void => {
    for (const h of list) {
      P.set(h.x, h.y, h.z).applyMatrix4(m)
      hooks.push({ x: P.x, y: P.y, z: P.z, scale: h.scale * s })
    }
  }
  smallAt.forEach((m) => hang(unitHooks, m, 1))
  for (const p of plan.pavilions) {
    if (!p.great) continue
    const great = newParts(detail)
    const list = buildPavilion(great, p, detail)
    const m = at(p.x, p.y, p.z, 0)
    hang(list, m, 1)
    solids(great, (surface, geo) => add('pavilions', `great-${surface}`, new THREE.Mesh(geo, mats.city[surface])).position.set(p.x, p.y, p.z))
  }
  for (const b of plan.bridges) for (const t of LAMP_ARCHES) {
    const p = bridgeAt(b, t)
    hooks.push({ x: p.x, y: p.y + 3.04, z: p.z, scale: 0.62 })
  }
  copies('chimes', 'chimes', buildChime(detail), mats.chime, hooks.map((h) => at(h.x, h.y, h.z, h.x + h.z, h.scale)), false)

  // ---- pinnacles
  for (const shape of [0, 1, 2] as const) {
    const m = new Mesher()
    buildPinnacle(m, shape, detail)
    copies('pinnacles', `pinnacle-${shape}`, m.build(), mats.city.cliff, plan.pinnacles.filter((p) => p.shape === shape).map((p) =>
      new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(UP, p.yaw), new THREE.Vector3(p.radius, p.height, p.radius))))
  }

  // ---- vanes
  const vaneMesh = (name: string, build: (m: Mesher) => void): THREE.InstancedMesh | null => {
    const m = new Mesher(detail !== 'low')
    build(m)
    return copies('vanes', name, m.build(), mats.city.brass, plan.vanes.map((v) => at(v.x, v.y, v.z, 0, v.height)))
  }
  vaneMesh('vane-poles', buildVanePole)
  const arrows = vaneMesh('vane-arrows', buildVaneArrow)
  const cups = vaneMesh('vane-cups', (m) => buildVaneCups(m, detail))
  const turned = plan.vanes.map(() => rng() * Math.PI * 2)
  const turnVanes = (time: number, dt: number, wind: number): void => {
    if (!arrows || !cups) return
    plan.vanes.forEach((v, i) => {
      turned[i] = (turned[i] + vaneSpeed(v.x, v.z, time, wind) * dt) % (Math.PI * 2)
      S.setScalar(v.height)
      arrows.setMatrixAt(i, M.compose(P.set(v.x, v.y + v.height * 0.72, v.z), Q.setFromAxisAngle(UP, vaneYaw(v.x, v.z, time, wind)), S))
      cups.setMatrixAt(i, M.compose(P.set(v.x, v.y + v.height * 1.02, v.z), Q.setFromAxisAngle(UP, turned[i]), S))
    })
    arrows.instanceMatrix.needsUpdate = true
    cups.instanceMatrix.needsUpdate = true
  }

  // ---- pennants on the ropes, streamers on the masts
  const windYaw = Math.atan2(WIND.x, WIND.z)
  const flags: THREE.Matrix4[] = []
  const dyes: THREE.Color[] = []
  const isPale: boolean[] = []
  const dye = new THREE.Color(theme.palette.cloth)
  const pale = new THREE.Color(theme.palette.clothPale)
  const shade = (c: THREE.Color): THREE.Color => c.clone().multiplyScalar(0.86 + rng() * 0.24)
  if (theme.pennants > 0) for (const r of plan.ropes) {
    const length = Math.hypot(r.to.x - r.from.x, r.to.y - r.from.y, r.to.z - r.from.z)
    const every = 0.78 / theme.pennants
    const n = Math.floor((length - 1.6) / every)
    // across the rope, and always on the side the wind blows to
    let yaw = Math.atan2(-(r.to.z - r.from.z), r.to.x - r.from.x)
    if (Math.cos(yaw - windYaw) < 0) yaw += Math.PI
    for (let i = 0; i < n; i++) {
      const p = ropePoint(r, (0.8 + (i + 0.5) * every) / length)
      flags.push(at(p.x, p.y - 0.01, p.z, yaw + (rng() - 0.5) * 0.12, 0.92 + rng() * 0.2))
      isPale.push(i % 2 === 1)
      dyes.push(shade(i % 2 ? pale : dye))
    }
  }
  const dyed = (mesh: THREE.InstancedMesh | null, colours: readonly THREE.Color[]): void => {
    if (!mesh) return
    colours.forEach((c, i) => mesh.setColorAt(i, c))
    mesh.customDepthMaterial = mats.clothDepth
  }
  const flagMesh = copies('pennants', 'flags', buildCloth('flag', detail), mats.city.cloth, flags, detail !== 'low')
  dyed(flagMesh, dyes)
  const streamers = plan.masts.map((m) => at(m.x + 0.06, m.y + m.height - 0.75, m.z, windYaw - Math.PI / 2 + (rng() - 0.5) * 0.24, 0.9 + rng() * 0.2))
  const streamerDyes = plan.masts.map((_, i) => shade(i % 3 === 2 ? pale : dye))
  const streamerMesh = copies('pennants', 'streamers', buildCloth('streamer', detail), mats.city.cloth, streamers)
  dyed(streamerMesh, streamerDyes)

  // ---- clouds: wisps between the stacks and about the shoulders of the cliff
  const wisps = Math.round((detail === 'low' ? 10 + theme.tier : 14 + theme.tier * 3) * theme.clouds)
  if (wisps) {
    const quad = new THREE.PlaneGeometry(1, 1)
    const drift: number[] = []
    const spots: THREE.Matrix4[] = []
    const top = plan.terraces[theme.tier].y
    for (let i = 0; i < wisps; i++) {
      const behind = i % 3 === 0
      const side = i % 2 ? 1 : -1
      const x = behind ? (rng() * 2 - 1) * plan.bounds.maxX : side * (46 + rng() * (plan.bounds.maxX - 34))
      const z = behind ? plan.bounds.minZ - 4 - rng() * 14 : plan.bounds.minZ * (0.05 + rng() * 0.95)
      const y = behind ? top * 0.7 + rng() * 16 : -3 + rng() * (top + 4)
      const w = 20 + rng() * 22
      spots.push(new THREE.Matrix4().makeScale(w, w * (0.24 + rng() * 0.12), 1).setPosition(x, y, z))
      const laps = WIND.driftMin + Math.floor(rng() * (WIND.driftMax - WIND.driftMin + 1))
      drift.push(rng(), laps, 34 + rng() * 26, 0.3 + rng() * 0.32)
    }
    quad.setAttribute('aDrift', new THREE.InstancedBufferAttribute(new Float32Array(drift), 4))
    const mesh = copies('clouds', 'wisps', quad, mats.cloud, spots, false)
    if (mesh) {
      mesh.frustumCulled = false
      mesh.renderOrder = 2
    }
  }

  // nothing but the vanes' heads ever moves: spare three.js the sums
  group.traverse((o) => {
    if (o === group) return
    o.updateMatrix()
    o.matrixAutoUpdate = false
  })

  const cost = { triangles: 0, drawCalls: meshes.length }
  for (const m of meshes) {
    const g = m.geometry
    const n = (g.index ? g.index.count : g.getAttribute('position').count) / 3
    cost.triangles += n * (m instanceof THREE.InstancedMesh ? m.count : 1)
  }

  let time = 0
  let wind = theme.wind
  let gone = false
  turnVanes(0, 0, wind)
  return {
    group, modules, materials: mats.plain, theme, plan, cost, solids: solidsOf(plan),
    update(dt) {
      if (gone) return
      const next = stepClock(time, dt)
      if (next === time) return
      time = next
      mats.uniforms.uTime.value = time
      turnVanes(time, Math.min(dt, 1), wind)
    },
    setWind(w) {
      wind = Number.isFinite(w) ? Math.min(2, Math.max(0, w)) : 1
      mats.uniforms.uWind.value = wind
    },
    recolour(palette) {
      mats.recolour(palette)
      const swap = (mesh: THREE.InstancedMesh | null, usesPale: (i: number) => boolean): void => {
        if (!mesh?.instanceColor) return
        for (let i = 0; i < mesh.count; i++) {
          const c = usesPale(i) ? palette.clothPale : palette.cloth
          if (c !== undefined) mesh.setColorAt(i, dye.set(c))
        }
        mesh.instanceColor.needsUpdate = true
      }
      swap(flagMesh, (i) => isPale[i])
      swap(streamerMesh, (i) => i % 3 === 2)
    },
    applyMaterials(root, surfaceOf) {
      let n = 0
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        const surface = surfaceOf(o)
        if (!surface) return
        o.material = mats.plain[surface]
        n++
      })
      return n
    },
    floorAt: (x, z) => floorAt(plan, x, z),
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const m of meshes) {
        m.geometry.dispose()
        if (m instanceof THREE.InstancedMesh) m.dispose()
      }
      for (const g of Object.values(modules)) g.clear()
      group.clear()
      mats.dispose()
    },
  }
}
