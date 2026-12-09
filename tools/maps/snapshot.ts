// Dev tool: print a fingerprint of the map rules (ground heights, city spots, roads, posts, colliders,
// ambience, footsteps, ash) as JSON. Run it before and after a change to the map code; the same output
// means the map did not move.  node --experimental-strip-types tools/maps/snapshot.ts [mapId]
import { BASE_POS, FIELD_LIMIT, LAYOUTS, ROAD_LIST, WORLD_HALF } from '../../src/game/elements.ts'
import { heightAt, ridgeColliders, surfaceAt, inMoat } from '../../src/game/terrain.ts'
import { CONQUEST_POSTS } from '../../src/game/conquest.ts'
import { cityColliders } from '../../src/game/base-plan.ts'
import { ambienceAt } from '../../src/game/ambience.ts'
import { surfaceAt as footSurface } from '../../src/game/footsteps.ts'
import { ashDensity } from '../../src/game/weather.ts'

const id = process.argv[2]
if (id) {
  const maps = await import('../../src/game/maps.ts')
  maps.useMap(id)
}
let hs = 0
let ss = 0
let moat = 0
const feet: Record<string, number> = {}
let amb = 0
let ash = 0
for (let x = -WORLD_HALF; x <= WORLD_HALF; x += 3.7) {
  for (let z = -WORLD_HALF; z <= WORLD_HALF; z += 3.7) {
    hs += heightAt(x, z) * (1 + ((x * 7 + z * 13) % 5))
    ss += surfaceAt(x, z)
    if (inMoat(x, z)) moat++
    const f = footSurface(x, z, () => false)
    feet[f] = (feet[f] ?? 0) + 1
    const a = ambienceAt({ x, z, lift: 1.6, time: 'gold', rain: false })
    for (const v of Object.values(a)) amb += v as number
    ash += ashDensity(x, z)
  }
}
const r = (n: number) => +n.toFixed(6)
const cc = (cityColliders as unknown as (...a: unknown[]) => { x: number; z: number; r: number }[])
let cities = 0
try {
  for (const id of Object.keys(LAYOUTS)) for (const c of cc(id, LAYOUTS[id as 'fire'].yaw)) cities += c.x + c.z * 2 + c.r * 3
} catch (e) {
  cities = -1
}
console.log(JSON.stringify({
  WORLD_HALF, FIELD_LIMIT, BASE_POS, LAYOUTS, ROAD_LIST, CONQUEST_POSTS,
  heights: r(hs), surface: r(ss), moat, feet, amb: r(amb), ash: r(ash), cities: r(cities),
  ridges: ridgeColliders().length, ridgeSum: r(ridgeColliders().reduce((s, c) => s + c.x + 2 * c.z + 3 * c.r, 0)),
}, null, 1))
