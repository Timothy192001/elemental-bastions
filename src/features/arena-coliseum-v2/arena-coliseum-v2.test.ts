import assert from 'node:assert/strict'
import * as THREE from 'three'
import { DUEL } from '../../game/duel.ts'
import { useMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { surfaceAt } from '../../game/terrain.ts'
import front from '../arena-crowd-atmosphere/register.ts'
import { SIDES, STAND, layBays, rowAt } from '../arena-crowd-atmosphere/rules.ts'
import type { FeatureContext } from '../types.ts'
import { DUST, airGeometry } from './air.ts'
import { signPath } from './banners.ts'
import { buildBowl } from './bowl.ts'
import { stirOf } from './mood.ts'
import { BOWL, DRIFTS, UPPER, WATCHERS, allFlown, firePlaces, hangBanners, levels, ringPieces, seatWatchers, stairs } from './plan.ts'
import plugin from './register.ts'
import { shape } from './watchers.ts'

useMap('ruined-plain')
const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
const l = levels(bays)

// ---- the plan ----

const ring = ringPieces()
assert.equal(ring.length, 48)
ring.forEach((p, i) => {
  const next = ring[(i + 1) % ring.length]
  const gap = (next.a0 - p.a1) % (Math.PI * 2)
  assert.ok(Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap))) < 1e-9, 'the ring is closed')
})
for (const b of bays) assert.ok(ring.some((p) => p.kind === 'stand' && Math.abs((p.a0 + p.a1) / 2 - b.a) < 1e-9 && p.faction === b.faction), 'every lower bay has its piece')
for (const b of bays) assert.ok(l.walk > b.y + STAND.rows * STAND.rise, 'the walkway is over every lower row')

// ---- the stone ----

const stone = buildBowl(bays)
const { position, normal, uv, color } = stone.attributes
for (const a of [position, normal, uv, color]) assert.ok((a.array as Float32Array).every(Number.isFinite))
const [a, b, c, n, e1, e2] = Array.from({ length: 6 }, () => new THREE.Vector3())
let nearest = Infinity
const index = stone.index!
for (let i = 0; i < index.count; i += 3) {
  a.fromBufferAttribute(position, index.getX(i))
  b.fromBufferAttribute(position, index.getX(i + 1))
  c.fromBufferAttribute(position, index.getX(i + 2))
  n.fromBufferAttribute(normal, index.getX(i))
  assert.ok(Math.abs(n.length() - 1) < 1e-3, `normal ${i}`)
  e1.subVectors(b, a).cross(e2.subVectors(c, a))
  assert.ok(e1.length() > 1e-7, `triangle ${i / 3} has no area`)
  assert.ok(e1.normalize().dot(n) > 0.9, `triangle ${i / 3} faces the other way`)
  // (the nearest point of a wall's flat face, not only its corners)
  nearest = Math.min(nearest, Math.hypot((a.x + b.x) / 2, (a.z + b.z) / 2), Math.hypot((a.x + c.x) / 2, (a.z + c.z) / 2), Math.hypot((b.x + c.x) / 2, (b.z + c.z) / 2))
}
assert.ok(nearest > DUEL.ring + 8.5, `clear of the ring and the camera behind a fighter at its edge: ${nearest}`)
assert.ok(index.count / 3 < 20000, `${index.count / 3} triangles`)
// the front rows' people stand on our floors: straight down from their knees there is stone at their feet
const mesh = new THREE.Mesh(stone, new THREE.MeshBasicMaterial())
const ray = new THREE.Raycaster()
const floorAt = (x: number, y: number, z: number): number => {
  ray.set(a.set(x, y + 0.3, z), b.set(0, -1, 0))
  return ray.intersectObject(mesh)[0]?.point.y ?? NaN
}
for (const bay of bays) for (let r = 0; r < bay.rows; r++) {
  const y = bay.y + r * STAND.rise
  const d = rowAt(r)
  assert.ok(Math.abs(floorAt(Math.sin(bay.a) * d, y, Math.cos(bay.a) * d) - y) < 0.02, 'a floor under the front rows')
}
// no hole down to the ground, and no ruin through it: from above, stone all the way round
for (let i = 0; i < 180; i++) for (const d of [STAND.from - 0.2, UPPER.from + 3, UPPER.to - 0.3]) {
  const t = (i / 180) * Math.PI * 2
  const [x, z] = [Math.sin(t) * d, Math.cos(t) * d]
  const lane = Math.abs(((t + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4) < Math.PI / 4 - STAND.half + 0.01
  if (d < BOWL.wall && lane) continue
  assert.ok(floorAt(x, 40, z) > surfaceAt(x, z), `stone at ${i * 2} degrees, ${d} m`)
}

// ---- the people, the cloths, the fires ----

const seats = seatWatchers(bays, WATCHERS.high)
assert.equal(seats.length, WATCHERS.high, 'there is a place for everybody')
assert.deepEqual(seatWatchers(bays, WATCHERS.high), seats, 'the same every time')
for (const tier of ['low', 'medium', 'high'] as const) for (let q = 0; q < 4; q++) {
  const there = seats.slice(0, WATCHERS[tier]).filter((s) => Math.floor(((Math.atan2(s.x, s.z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) === q)
  assert.ok(there.length > WATCHERS[tier] * 0.2, `${tier}: ${there.length} in a quarter`)
  assert.ok(there.filter((s) => s.fan === q).length > there.length * 0.6, 'most of them its own')
}
for (const s of seats) {
  const d = Math.hypot(s.x, s.z)
  assert.ok(Math.abs(floorAt(s.x, s.y, s.z) - s.y) < 0.02, `a floor under (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`)
  if (d > UPPER.from) for (const t of stairs()) assert.ok(Math.abs(Math.sin(Math.atan2(s.x, s.z) - t)) * d > BOWL.stair || Math.cos(Math.atan2(s.x, s.z) - t) < 0, 'the stairs are free')
}
const hung = hangBanners(bays)
assert.ok(allFlown(hung), 'all four factions')
assert.equal(new Set(SIDES.map(signPath)).size, 4)
for (const f of SIDES) assert.ok(signPath(f).startsWith('M'), `${f} has a sign`)
const flames = firePlaces(l)
assert.equal(flames.length, 24)
// (the shader folds the ring eight times: every fire must lie on the first three when folded)
for (const f of flames) {
  const [x, z] = [Math.abs(f.x), Math.abs(f.z)]
  assert.ok(flames.slice(0).some((g) => g.x > 0 && g.z > 0 && g.x < g.z && Math.abs(g.x - Math.min(x, z)) < 1e-9 && Math.abs(g.z - Math.max(x, z)) < 1e-9 && g.y === f.y))
}
const body = shape()
assert.ok(body.index!.count / 3 <= 64, `${body.index!.count / 3} triangles somebody`)

// ---- the dust lies on the ground ----

const air = airGeometry(surfaceAt, DRIFTS.high, flames)
for (let i = 0; i < air.attributes.position.count; i++) if (air.attributes.aCard.getW(i) === 0) {
  a.fromBufferAttribute(air.attributes.position, i)
  assert.ok(Math.abs(a.y - surfaceAt(a.x, a.z) - DUST.over) < 1e-4)
}

// ---- how stirred up it is ----

const mood = (cheer: number, wave: number): number => stirOf({ cheer: [cheer, 0, 0, 0], wave })
assert.equal(mood(0.4, 0), 0, 'a clap: nothing')
assert.ok(mood(0.9, 0) > 0.3 && mood(0.9, 0) < 0.6)
assert.equal(mood(1, 1), 1, 'a knockout')

// ---- the plugin ----

// a page just big enough to paint on
const brush: unknown = new Proxy(() => brush, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : brush), set: () => true })
const made: string[] = []
Object.assign(globalThis, {
  document: { createElement: (tag: string) => { made.push(tag); return { width: 0, height: 0, getContext: () => brush } } },
  Path2D: class {},
  ImageData: class { data: Uint8ClampedArray; constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4) } },
})
const scene = new THREE.Scene()
const sun = new THREE.DirectionalLight(0xffffff, 3)
scene.add(sun)
const duel = { active: true, phase: 'fight', round: 1, wins: [0, 0], player: { id: 1, x: 0, z: 6, hp: 200 }, foe: { id: 2, x: 0, z: 8, hp: 200, maxHp: 200 } }
const game = { phase: 'menu', mode: 'menu', paused: false, tier: 'low' }
const ctx = {
  scene,
  get phase() { return game.phase },
  get mode() { return game.mode },
  get paused() { return game.paused },
  element: 'fire',
  player: () => ({ x: 0, y: 0, z: 6, yaw: 0, hp: duel.player.hp, maxHp: 200 }),
  hook(name: string) {
    if (name === 'duelInfo') return { ...duel, wins: [...duel.wins] }
    if (name === 'fightInfo') return { last: [] }
    if (name === 'perfInfo') return { tier: game.tier }
    if (name === 'fighterSpots') return [{ id: duel.foe.id, f: 'water', x: 0, z: 8 }]
    throw new Error(`no hook ${name}`)
  },
} as unknown as FeatureContext
const ours = (): THREE.Mesh[] => scene.children.filter((o) => o.name.startsWith('coliseum-')) as THREE.Mesh[]
const get = (name: string): THREE.Mesh => scene.getObjectByName(name) as THREE.Mesh
let both = false
const step = (s: number): void => { for (let i = 0; i < s * 30; i++) { plugin.update!(ctx, 1 / 30); if (both) front.update!(ctx, 1 / 30) } }
const stir = (): number => (get('coliseum-air').material as THREE.ShaderMaterial).uniforms.uStir.value

const off = plugin.mount!(ctx) as () => void
step(0.1)
assert.equal(ours().length, 0, 'nothing in the menu')
Object.assign(game, { phase: 'play', mode: 'stand' })
step(0.1)
assert.equal(ours().length, 0, 'nor in Last Stand on the same map')

// by itself: it reads the fight on its own
Object.assign(game, { phase: 'intro', mode: 'duel' })
step(0.2)
assert.equal(ours().length, 4, 'stone, people, banners, air')
assert.ok(ours().every((o) => !o.castShadow && !(o as unknown as THREE.Light).isLight))
assert.equal((get('coliseum-watchers') as THREE.InstancedMesh).count, WATCHERS.low)
step(6)
assert.ok(stir() < 0.02, 'quiet')
duel.foe.hp = 0
Object.assign(duel, { phase: 'outro', wins: [1, 0] })
step(1.5)
assert.ok(stir() > 0.9, 'a knockout')
game.tier = 'high'
step(2.1)
assert.equal((get('coliseum-watchers') as THREE.InstancedMesh).count, WATCHERS.high)
let freed = 0
for (const o of ours()) {
  o.geometry.addEventListener('dispose', () => freed++)
  ;(o.material as THREE.Material).addEventListener('dispose', () => freed++)
  ;(o.material as THREE.MeshStandardMaterial).map?.addEventListener('dispose', () => freed++)
}
Object.assign(game, { phase: 'menu', mode: 'menu' })
plugin.onModeChange!(ctx, 'menu')
assert.equal(ours().length, 0, 'all gone')
assert.equal(freed, 10, 'and freed')

// with the front rows there: their timber makes room, and both feel the same
both = true
const offFront = front.mount!(ctx) as () => void
Object.assign(duel, { phase: 'fight', wins: [0, 0], foe: { ...duel.foe, id: 5, hp: 200 } })
Object.assign(game, { phase: 'play', mode: 'duel' })
step(6)
assert.equal(get('arena-stands').visible, false, 'the timber is out of the picture')
assert.ok(get('arena-crowd').visible, 'its people are not')
const theirs = (front as unknown as { now: { mood: Parameters<typeof stirOf>[0] } }).now.mood
duel.foe.hp = 0
Object.assign(duel, { phase: 'outro', wins: [1, 0] })
step(1.5)
assert.ok(theirs.wave > 0.9 && Math.abs(stir() - stirOf(theirs)) < 0.05, 'one wave through both')
// the page is not touched, and a frame leaves next to nothing behind
assert.ok(made.every((t) => t === 'canvas'), 'nothing but pictures is made: no button')
offFront()
off()
assert.equal(ours().length, 0)
assert.deepEqual(scene.children, [sun], 'the scene is as it was')

// ---- the edits to three's own shaders take ----

for (const [chunk, lib] of [['#include <emissivemap_fragment>', THREE.ShaderLib.standard.fragmentShader], ['#include <uv_vertex>', THREE.ShaderLib.standard.vertexShader], ['#include <beginnormal_vertex>', THREE.ShaderLib.standard.vertexShader],
  ['#include <begin_vertex>', THREE.ShaderLib.lambert.vertexShader], ['#include <color_vertex>', THREE.ShaderLib.lambert.vertexShader]] as const) assert.ok(lib.includes(chunk), chunk)

console.log(`arena-coliseum-v2: ok (${index.count / 3} triangles of stone)`)
