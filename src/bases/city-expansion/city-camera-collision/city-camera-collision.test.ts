// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-camera-collision/city-camera-collision.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout, type CityPerimeter } from '../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { starterBaseLayout, type BaseLayout } from '../../layout/index.ts'
import { WALKER, noInput, type BaseCollider } from '../../walker/index.ts'
import { CityCollision, CityWalker, FADE, FOLLOW, OcclusionFade, buildCitySolids, fadeAt, type CitySite, type Ramp } from './index.ts'
import { reachable } from './lab/reach.ts'

const FRAME = 1 / 60
const H = 7
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b} (by ${by})`)

interface City { layout: BaseLayout; walls: CityPerimeter; site: CitySite }
function cityOf(faction: FactionId, yard: BaseCollider[] = []): City {
  const layout = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(layout, { detail: 'lite', textureSize: 64 }))
  walls.setPortcullis(0)
  walls.setOpen(1)
  // (the gate's two towers are the perimeter's pylons)
  const own = layout.solids.filter((s) => !s.id.startsWith('gate-tower')).map((s): BaseCollider => ({ kind: 'poly', points: s.area.map((p) => [p.x, p.z] as const), height: s.height }))
  return { layout, walls, site: { yard: [...own, ...yard], fortress: walls } }
}
const walk = (site: CitySite, x: number, z: number, yaw = 0): CityWalker => new CityWalker({ site, points: [], spawn: { x, z, yaw }, onInteract: () => {} })
/** Runs the way the stick points in the world, whatever the camera does. */
function run(w: CityWalker, toX: number, toZ: number, seconds: number, each?: () => void): void {
  for (let t = 0; t < seconds; t += FRAME) {
    const a = Math.atan2(toX - w.state.x, toZ - w.state.z) - w.orbit.yaw
    const far = Math.hypot(toX - w.state.x, toZ - w.state.z)
    if (far < 0.15) return
    w.update(FRAME, { ...noInput(), moveX: -Math.sin(a), moveY: Math.cos(a) })
    each?.()
  }
}
const on = (r: Ramp, u: number, side = 0): { x: number; z: number } => {
  const a = r.from + (r.to - r.from) * u
  return r.axis === 'x' ? { x: a, z: (r.minZ + r.maxZ) / 2 + side } : { x: (r.minX + r.maxX) / 2 + side, z: a }
}

const stone = cityOf('stone')

// ---- the fortress taken apart
{
  const { ramps, decks } = buildCitySolids(stone.site)
  assert.equal(ramps.length, 4, 'a stair at both ends of the front and back walls')
  for (const r of ramps) assert.ok(r.y0 === 0 && r.y1 === H, `${r.id} climbs to the walk`)
  assert.equal(decks.length, stone.walls.modules.filter((m) => m.kind === 'wall').length + 4, 'a walk on every wall, a landing on every stair')
}

// ---- every stair can be climbed, walked off onto the wall, and come down again
for (const r of new CityCollision(stone.site).parts.ramps) {
  const foot = on(r, -0.12)
  const w = walk(stone.site, foot.x, foot.z)
  assert.equal(w.raised, 0, `${r.id}: begins on the ground`)
  let jolt = 0
  let last = w.groundY
  const smooth = (): void => {
    jolt = Math.max(jolt, Math.abs(w.groundY - last))
    last = w.groundY
  }
  const top = on(r, 1.07)
  run(w, top.x, top.z, 8, smooth)
  near(w.raised, H, 0.01, `${r.id}: up on the landing`)
  assert.ok(jolt < 0.09, `${r.id}: the feet climb evenly (${jolt.toFixed(3)} m in a frame)`)
  // over the kerb's gap onto the wall, and along it
  const deck = w.world.parts.decks.find((d) => d.id === r.id.replace('/stair', '/walk'))!
  run(w, top.x, (deck.minZ + deck.maxZ) / 2, 3)
  near(w.state.z, (deck.minZ + deck.maxZ) / 2, 0.2, `${r.id}: onto the walk`)
  run(w, 0.55 * top.x, w.state.z, 4)
  near(w.raised, H, 0.01, `${r.id}: along the wall`)
  // the kerb and the parapet hold: pushing at them for a while leads nowhere
  for (const z of [-60, 60]) {
    run(w, w.state.x, z, 1.5)
    assert.ok(w.raised > H - 0.01 && w.state.z > deck.minZ && w.state.z < deck.maxZ, `${r.id}: nobody falls off the wall (z ${w.state.z.toFixed(2)})`)
  }
  run(w, top.x, (deck.minZ + deck.maxZ) / 2, 5)
  run(w, top.x, top.z, 2)
  run(w, foot.x, foot.z, 8)
  near(w.raised, 0, 0.01, `${r.id}: and down again`)

  // from the side the stair is a wall, and its edge holds whoever is on it
  const yardSide = Math.sign(-(r.minZ + r.maxZ))
  const beside = on(r, 0.6, yardSide * 2)
  const v = walk(stone.site, beside.x, beside.z)
  run(v, on(r, 0.6).x, on(r, 0.6).z, 2)
  assert.ok(v.raised < 0.01, `${r.id}: no way up through its side`)
  const mid = on(r, 0.6)
  const u = walk(stone.site, mid.x, mid.z)
  near(u.raised, 0.6 * H, 0.05, `${r.id}: somebody put on the stair stands on it`)
  run(u, mid.x, yardSide * -60 + mid.z, 0.01)
  run(u, mid.x, mid.z + yardSide * 60, 1.5)
  assert.ok(u.raised > 0.5 * H, `${r.id}: nobody steps off its edge`)
}

// ---- the gate: shut it stops, open it lets through, under the arch
{
  const w = walk(stone.site, 0, 34)
  stone.walls.setOpen(0)
  run(w, 0, 50, 5)
  assert.ok(w.state.z < 41, `the shut gate stops (z ${w.state.z.toFixed(2)})`)
  stone.walls.setOpen(1)
  run(w, 0, 50, 5)
  assert.ok(w.state.z > 49, 'the open one does not, with nothing renewed')
  assert.equal(w.raised, 0, 'and its arch is walked under, not onto')
  stone.walls.setPortcullis(1)
  run(w, 0, 34, 5)
  assert.ok(w.state.z > 43, 'the portcullis stops too')
  stone.walls.setPortcullis(0)
}

// ---- every faction: all the stations and every stair on foot from the plaza, and nobody gets out but by the gate
for (const faction of FACTION_IDS) {
  const { layout, walls, site } = faction === 'stone' ? stone : cityOf(faction)
  const box = { minX: -46, maxX: 46, minZ: -49, maxZ: 50 }
  const world = new CityCollision(site)
  const open = reachable(world, layout.spawn.x, layout.spawn.z, box, 0.5)
  for (const p of layout.interactions) assert.ok(open.some((s) => s.floor < 0.6 && Math.hypot(s.x - p.x, s.z - p.z) < 0.8), `${faction}: ${p.id} can be walked up to`)
  for (const r of world.parts.ramps) assert.ok(open.some((s) => s.floor === H && Math.abs(s.x - r.to) < 2 && Math.abs(s.z - r.minZ) < 3), `${faction}: ${r.id} leads up`)
  assert.ok(open.some((s) => s.z > 48), `${faction}: out through the open gate`)
  walls.setOpen(0)
  const shut = reachable(world, layout.spawn.x, layout.spawn.z, box, 0.5)
  const { outer } = layout.walls
  for (const s of shut) assert.ok(s.x > outer.minX && s.x < outer.maxX && s.z > outer.minZ && s.z < outer.maxZ, `${faction}: the walls are tight (${s.x}, ${s.z}, ${s.floor})`)
  walls.setOpen(1)
}

// ---- the camera
const free: CitySite = { yard: [], fortress: { colliders: [], walkways: [] } }
const still = (w: CityWalker, seconds: number): void => {
  for (let t = 0; t < seconds; t += FRAME) w.update(FRAME, noInput())
}
{
  const w = walk(free, 0, 0)
  still(w, 2)
  const c = w.cameraSpot()
  near(w.follow.reach, FOLLOW.dist, 1e-3, 'in the open it stands off as far as asked')
  assert.ok(c.z < -3 && c.x < -0.4, 'behind, over the right shoulder (right is -x looking along +z)')
  near(c.x, c.aimX, 1e-6, 'and looks straight ahead past the head')
}
{
  // a house close behind: in front of its wall at once, never inside, and out again gently
  const house: BaseCollider = { kind: 'box', minX: -6, maxX: 6, minZ: -10, maxZ: -2, height: 8 }
  const w = walk({ ...free, yard: [house] }, 0, 0)
  assert.ok(w.cameraSpot().z > -1.8, 'it is on the walker\'s side of the wall')
  let leap = 0
  let was = w.follow.reach
  run(w, 0, 12, 6, () => {
    assert.ok(w.cameraSpot().z > -1.8 || w.cameraSpot().y > 8, 'never in the house')
    leap = Math.max(leap, w.follow.reach - was)
    was = w.follow.reach
  })
  assert.ok(leap <= FOLLOW.outMost * FRAME + 1e-6 && w.follow.reach > FOLLOW.dist - 0.1, 'it drifts out again')
}
{
  // walking past a corner: it is drawn in ahead of time, so the picture does not jump
  const w = walk({ ...free, yard: [{ kind: 'box', minX: 1.2, maxX: 9, minZ: -4, maxZ: 4, height: 8 }] }, 0.5, -9)
  let jump = 0
  let was = w.follow.reach
  run(w, 0.5, 9, 6, () => {
    jump = Math.max(jump, was - w.follow.reach)
    was = w.follow.reach
  })
  assert.ok(jump < 0.12, `along a wall it does not jump (${jump.toFixed(3)} m in a frame)`)
}
{
  // a lantern's post is looked through, not run from
  const post: BaseCollider = { kind: 'box', minX: -0.7, maxX: -0.3, minZ: -2.4, maxZ: -2, height: 3 }
  const w = walk({ ...free, yard: [post] }, 0, 0)
  still(w, 1)
  near(w.follow.reach, FOLLOW.dist, 1e-3, 'a post behind does not draw it in')
}
{
  // a wall right beside the walker takes the shoulder's room
  const w = walk({ ...free, yard: [{ kind: 'box', minX: -5, maxX: -0.45, minZ: -20, maxZ: 20, height: 8 }] }, 0, 0)
  still(w, 1)
  assert.ok(w.cameraSpot().x > -0.45 + FOLLOW.pad - 1e-6, 'the shoulder is not in the wall')
}
{
  // down the stair it looks over the steps behind; from anywhere, whichever way, it is in nothing solid
  const world = new CityCollision(stone.site)
  const check = (w: CityWalker, what: string): void => {
    const c = w.cameraSpot()
    const floor = world.surfaceAt(c.x, c.z, c.y)
    assert.ok(c.y > floor + 0.1, `${what}: above the floor`)
    for (const s of world.parts.solids) {
      const b = s.shape
      if (!s.camera || (s.live && !s.live.solid) || c.x <= b.minX || c.x >= b.maxX || c.z <= b.minZ || c.z >= b.maxZ) continue
      if (b.pts.length !== 4) continue
      assert.ok(c.y <= s.lo || c.y >= s.hi, `${what}: not in a wall (${c.x.toFixed(2)}, ${c.y.toFixed(2)}, ${c.z.toFixed(2)})`)
    }
  }
  const r = world.parts.ramps[0]
  const w = walk(stone.site, on(r, 1.07).x, on(r, 1.07).z)
  w.orbit.yaw = Math.sign(r.from - r.to) * (Math.PI / 2)
  run(w, on(r, -0.1).x, on(r, -0.1).z, 8, () => check(w, 'down the stair'))
  for (const [x, z] of [on(r, 0.5), on(r, 1.07), { x: 20, z: 41.5 }, { x: 0, z: 38 }, { x: 0, z: 41.5 }, { x: 35.5, z: 0 }].map((p) => [p.x, p.z])) {
    const v = walk(stone.site, x, z)
    for (let i = 0; i < 200; i++) {
      v.update(FRAME, { ...noInput(), lookX: 30, lookY: i % 50 < 25 ? 8 : -8 })
      check(v, `turning about at ${x.toFixed(1)}, ${z.toFixed(1)}`)
    }
  }
}

// ---- what is looked through: what is in the way, not the wall beside, nor what one leans on; and all is given back
{
  const [a, b] = [{ x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 4 }]
  near(fadeAt(a, b, { x: 0, y: 1.5, z: 2 }), FADE.most, 1e-6, 'an awning between them')
  assert.equal(fadeAt(a, b, { x: 0.65, y: 1.5, z: 2 }), 0, 'the wall beside')
  assert.equal(fadeAt(a, b, { x: 0, y: 1, z: 3.6 }), 0, 'what is right at the back')
  const stand = (h: number, m: THREE.Material): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), m)
  const [wall, pebble, floor, glow] = [0, 0, 0, 0].map(() => new THREE.MeshStandardMaterial())
  glow.transparent = true
  const own = (): void => {}
  wall.onBeforeCompile = own
  const root = new THREE.Group()
  const ground = stand(3, floor)
  root.add(stand(3, wall), stand(3, wall), stand(0.3, pebble), stand(3, glow), ground)
  const fade = new OcclusionFade(root, [ground])
  assert.equal(fade.materials, 1, 'the wall alone, once')
  assert.ok(wall.customProgramCacheKey().endsWith('|eb-city-fade'), 'with a program of its own')
  fade.dispose()
  assert.ok(wall.onBeforeCompile === own && !wall.customProgramCacheKey().includes('eb-city-fade'), 'as it was')
}

// ---- frames of any length lead to the same place; a door below is not at hand from the wall
{
  const ends = [30, 60, 144].map((fps) => {
    const r = stone.walls.walkways.find((k) => k.kind === 'stair')!
    const s = Math.sign(r.to.x - r.from.x)
    const w = walk(stone.site, r.from.x - s, r.from.z, (s * Math.PI) / 2)
    for (let i = 0; i < 2 * fps; i++) w.update(1 / fps, { ...noInput(), moveY: 1 })
    return w
  })
  for (const w of ends) near(w.raised, ends[1].raised, 0.12, 'as high at any frame rate')
  const door = { zoneId: 'x', label: 'X', x: 20, z: 40.5 }
  const w = new CityWalker({ site: stone.site, points: [door], spawn: { x: 20, z: 41.5 }, onInteract: () => {} })
  still(w, 0.1)
  assert.ok(w.raised === H && w.prompt === null, 'no prompt through the wall')
  const g = new CityWalker({ site: stone.site, points: [{ ...door, z: 38 }], spawn: { x: 20, z: 38 }, onInteract: () => {} })
  still(g, 0.1)
  assert.equal(g.prompt?.zoneId, 'x', 'but at it')
  // the townsfolk push: a little aside, never over the edge
  for (let i = 0; i < 120; i++) {
    w.state.z -= 0.05
    w.update(FRAME, noInput())
  }
  assert.ok(w.raised === H, 'nobody is pushed off the wall')
  // put on the ground again, it is there at once
  Object.assign(w.state, { x: 0, z: 10 })
  w.setColliders()
  assert.ok(w.raised === 0 && Math.hypot(w.state.x, w.state.z - 10) < 0.01, 'warped')
}
assert.ok(WALKER.radius < 0.65, 'the walker fits the gap in the kerb')

disposeFortressMaterials()
console.log('city camera and collision: ok')
