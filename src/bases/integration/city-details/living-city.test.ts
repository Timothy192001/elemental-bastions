import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { createDistrict, disposeBuildingAssets } from '../../city-details/modular-buildings/index.ts'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout } from '../../city-details/walls-gates-towers/index.ts'
import { ArtSurfaces, FINISHES, meanColour, tintBetween } from './art-surfaces.ts'
import { pavedAt } from './courtyard.ts'
import { ForgeSparks, gust, LIFE, LivingCity, smokeVents, SPARK, stallKeepers, wallFlags, wallWatch } from './living-city.ts'
import { outpostLots, outpostWaypoints, planCityDetails, type CityQuality } from './plan.ts'

let checks = 0
const ok = (v: unknown, what: string): void => {
  checks++
  assert.ok(v, what)
}
const near = (a: number, b: number, what: string, slack = 1e-6): void => ok(Math.abs(a - b) <= slack, `${what}: ${a} against ${b}`)

for (const faction of FACTION_IDS) {
  const plan = planCityDetails(faction, 1)
  const { layout } = plan
  const { inner } = layout.walls
  const inside = (p: { x: number; z: number }): boolean => p.x > inner.minX && p.x < inner.maxX && p.z > inner.minZ && p.z < inner.maxZ

  for (const giant of [false, true]) {
    const at = `${faction} ${giant ? 'city' : 'outpost'}`
    const height = giant ? 9 : 5
    const walls = buildCityPerimeter(perimeterFromLayout(layout, { height, watchtowers: giant ? 3 : 1, stairs: false, textureSize: 64, detail: 'lite' }))
    const { walkways } = walls

    for (const quality of ['low', 'medium', 'high'] as const) {
      // the watch: on the walls, on all four sides, each on a beat of their own
      const watch = wallWatch(walkways, LIFE[quality].guards)
      ok(watch.length === 2 * LIFE[quality].guards, `${at}: a full watch`)
      ok(watch.every((w) => !inside(w)), `${at}: the watch is on the walls`)
      const sides = new Set(watch.map((w) => (Math.abs(w.x) > inner.maxX ? `x${Math.sign(w.x)}` : `z${Math.sign(w.z)}`)))
      ok(sides.size === 4, `${at}: all four walls are watched`)
      for (let i = 0; i < watch.length; i += 2) ok(Math.hypot(watch[i].x - watch[i + 1].x, watch[i].z - watch[i + 1].z) > 4, `${at}: room to walk`)

      const flags = wallFlags(walkways, LIFE[quality].every)
      ok(flags.length >= 12 && flags.length <= 48, `${at}: ${flags.length} flags`)
      ok(flags.every((f) => !inside(f) && f.y! > height), `${at}: flags stand on the parapet`)
    }

    // the houses' chimneys, where the houses are
    const lots = giant ? plan.lots : outpostLots(plan)
    const houses = createDistrict({ faction, seed: 1, lots })
    const all = houses.buildings.reduce((n, b) => n + b.meta.smoke.length, 0)
    ok(all > 0, `${at}: chimneys`)
    const vents = smokeVents(houses.buildings, plan.places.fires, 'high')
    ok(vents.length <= LIFE.high.chimneys + LIFE.high.braziers, `${at}: smoke within its budget`)
    for (const v of vents.slice(0, Math.min(all, LIFE.high.chimneys))) {
      ok(v.y > 3 && houses.buildings.some((b) => Math.hypot(b.lot.x - v.x, b.lot.z - v.z) < 12), `${at}: smoke rises from a roof`)
    }

    // a living district: right heights, nobody new in the open yard, sparks only where a hammer falls
    const stalls = plan.props.filter((p) => p.kind === 'market-stall')
    const waypoints = giant ? plan.waypoints : outpostWaypoints(plan)
    const quality: CityQuality = 'low'
    let smoked = 0
    const life = new LivingCity({
      faction, seed: 1, quality, height, shadows: false, walkways, inner, stalls: giant ? stalls : [], waypoints, buildings: houses.buildings, fires: plan.places.fires,
      smoke: (v) => {
        smoked = v.length
        return new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
      },
    })
    const made = life.info()
    ok(made.guards === LIFE.low.guards && made.vents === smoked && smoked > 0, `${at}: ${JSON.stringify(made)}`)
    ok(life.colliders().length === made.keepers, `${at}: only keepers are in the walker's way`)
    life.strike(1, 1, 1)
    for (let i = 0; i < 600; i++) life.update(1 / 30, { x: 0, z: 15 })
    ok(life.info().strikes === 1 && life.colliders().length === made.keepers, `${at}: after 20 s the watch is still on the walls`)
    let meshes = 0
    life.group.traverse((o) => { if (o instanceof THREE.Mesh) meshes++ })
    ok(meshes <= 6, `${at}: ${meshes} draw calls at most`)
    life.dispose()
    ok(life.group.children.length <= 1, `${at}: put away`)

    // the names the art pack is laid over still exist
    const names = new Set<string>()
    for (const root of [walls.group, houses]) root.traverse((o) => { if (o instanceof THREE.Mesh) names.add((o.material as THREE.Material).name) })
    for (const name of ['fort-masonry', 'fort-timber', 'fort-iron', 'eb-building-wood', 'eb-building-metal']) ok(names.has(name) && FINISHES[name], `${at}: ${name}`)
    ok(names.has('eb-building-ashlar') || names.has('eb-building-rubble'), `${at}: house stone`)
    // with no page to paint on, everything keeps its own look
    ok(new ArtSurfaces().apply(walls.group) === 0, `${at}: nothing changes in node`)
    houses.dispose()
    walls.dispose()
  }

  // keepers stand behind their own stall, as far back as the others
  const stalls = plan.props.filter((p) => p.kind === 'market-stall')
  const keepers = stallKeepers(stalls, plan.waypoints)
  const merchants = plan.waypoints.filter((w) => w.role === 'merchant')
  ok(keepers.length + merchants.length === stalls.length, `${faction}: every stall is minded`)
  for (const k of keepers) ok(stalls.some((s) => Math.hypot(s.x - k.x, s.z - k.z) < 1.6 && s.yaw === k.yaw), `${faction}: ${k.id} at a stall`)
  ok(stallKeepers(stalls, []).length === 0, 'no example, no keeper')

  // the yard stays sand; streets and wall feet are paved
  const yard = layout.zones.find((z) => z.id === 'training-ground')!.centre
  ok(pavedAt(layout, yard.x, yard.z) === 0, `${faction}: open training sand`)
  ok(pavedAt(layout, 0, 20) === 1 && pavedAt(layout, inner.maxX - 0.2, 0) === 1, `${faction}: avenue and wall foot`)
  let paved = 0
  for (let x = -36; x <= 36; x += 2) for (let z = -39; z <= 39; z += 2) paved += pavedAt(layout, x, z) > 0.5 ? 1 : 0
  ok(paved / (37 * 40) < 0.35, `${faction}: mostly sand (${paved})`)
}
disposeFortressMaterials()
disposeBuildingAssets()

// sparks: a blow writes its own few, over and over in the same pool, and leaves the embers alone
const sparks = new ForgeSparks(72, { x: 5, y: 1, z: 6 }, 3)
const from = sparks.mesh.geometry.getAttribute('aFrom')
const go = sparks.mesh.geometry.getAttribute('aGo')
const embers = Math.floor(72 * SPARK.embers)
const ember = from.getX(0)
for (let i = 0; i < 40; i++) {
  sparks.update(0.5)
  sparks.strike(1, 2, 3)
}
ok(from.count === 72 && from.getX(0) === ember && go.getW(0) < 0, 'embers keep rising')
let fresh = 0
for (let i = embers; i < 72; i++) {
  ok(from.getX(i) === 1 && go.getW(i) > 0 && go.getY(i) > 0, 'a spark flies up from the anvil')
  if (from.getW(i) === 20) fresh++
}
ok(fresh === SPARK.burst, 'one burst at a time')
sparks.dispose()

for (let t = 0; t < 120; t += 0.5) for (const w of [0, 0.35, 1.7, 3]) ok(gust(w, t) >= 0.55 && gust(w, t) <= 1.7, 'flags always fly')

// tints: the pack takes on the average of what it replaces
const grey = meanColour(new Uint8Array(4 * 70).fill(128))
near(grey[0], 0.2158, 'mid grey in linear light', 1e-3)
const to = [0.5, 0.3, 0.1] as const
tintBetween(grey, to).forEach((k, i) => near(k * grey[i], to[i], 'tint'))
ok(tintBetween([0, 0, 0], [1, 1, 1]).every((k) => k <= 4), 'never blown out')

// a dressed wall keeps its names (Defend's gate finds the city's iron, stone and timber by them) and is dressed once
const painted = new ArtSurfaces()
const picture = (): THREE.Texture => new THREE.DataTexture(new Uint8Array(4 * 16).fill(128), 4, 4)
const sets = (painted as unknown as { sets: Map<string, unknown> }).sets
for (const kind of ['flagstone', 'ashlar', 'timber', 'forged']) {
  sets.set(kind, { maps: { map: picture(), normalMap: picture(), roughnessMap: picture() }, mean: grey })
}
for (const [name, finish] of Object.entries(FINISHES)) {
  const source = new THREE.MeshStandardMaterial({ name })
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), source)
  ok(painted.apply(mesh) === 1 && mesh.material !== source && mesh.material.name === name, `${name} is dressed and keeps its name`)
  ok(painted.dress(mesh.material, finish) === mesh.material && painted.apply(mesh) === 0, `${name} is dressed once`)
}
painted.dispose()

console.log(`living-city: ${checks} checks passed`)
