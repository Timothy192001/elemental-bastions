// The Marketplace as it stands: where things are, that every counter can be walked to, what it costs to draw, and that
// nothing is left behind. No page and no graphics card needed.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../core/index.ts'
import { newWallet } from '../../economy/wallet/index.ts'
import { buildShapes, moveCircle, pushOut } from '../../walker/index.ts'
import { purseHost, type MarketHost } from './host.ts'
import { MERCHANT_IDS } from './goods.ts'
import { PLAZA, marketColliders, marketLayout, marketPoints, merchantOfZone, placed } from './layout.ts'
import { newMarket } from './market.ts'
import { createMarketplace, type MarketplaceModule } from './marketplace.ts'
import { surfacesHeld } from './materials.ts'
import { CounterPose } from './merchant.ts'
import { MARKET_THEMES } from './theme.ts'
import { amountText, clockText, errorText } from './ui.ts'

const fs = (await import('node:fs' as string)) as { readFileSync(path: URL, how: string): string; readdirSync(path: URL): string[] }
const BODY = 0.4
const TURNED = { x: 140, z: -60, yaw: 2.2 }

// ---- the layout ----
for (const f of FACTION_IDS) for (let seed = 0; seed < 25; seed++) {
  const l = marketLayout(f, seed)
  assert.deepEqual(marketLayout(f, seed), l)
  assert.deepEqual([...l.stalls.map((s) => s.merchant)].sort(), [...MERCHANT_IDS].sort())
  // from the entrance to every counter, on foot, round whatever is in the way; also in a market turned within its city
  const at = seed % 2 ? TURNED : undefined
  const shapes = buildShapes(marketColliders(l, at))
  const start = placed(at ?? { x: 0, z: 0, yaw: 0 }, l.entrance.x, l.entrance.z)
  const reached = flood(shapes, start.x, start.z)
  for (const p of marketPoints(l, at)) {
    assert.ok(pushOut(shapes, p.x, p.z, BODY).free, `${f} ${seed} ${p.zoneId} is inside something`)
    assert.ok(reached(p.x, p.z), `${f} ${seed} ${p.zoneId} cannot be reached`)
    assert.ok(merchantOfZone(p.zoneId))
  }
  // two stalls never touch, goods and all
  l.stalls.forEach((a, i) => l.stalls.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 6.4, `${f} ${seed}`)))
}
assert.notEqual(JSON.stringify(marketLayout('stone', 1)), JSON.stringify(marketLayout('stone', 2)))
assert.equal(merchantOfZone('market-nobody'), null)

/** Everywhere a walker gets to from (x, z), half a metre at a time. */
function flood(shapes: ReturnType<typeof buildShapes>, x0: number, z0: number): (x: number, z: number) => boolean {
  const seen = new Map<string, { x: number; z: number }>()
  const key = (x: number, z: number): string => `${Math.round((x - x0) * 2)},${Math.round((z - z0) * 2)}`
  const next = [{ x: x0, z: z0 }]
  while (next.length) {
    const p = next.pop()!
    if (seen.has(key(p.x, p.z)) || Math.hypot(p.x - x0, p.z - z0) > 26) continue
    seen.set(key(p.x, p.z), p)
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
      const q = moveCircle(shapes, p.x, p.z, dx, dz, BODY)
      if (Math.hypot(q.x - p.x - dx, q.z - p.z - dz) < 0.02) next.push(q)
    }
  }
  return (x, z) => [...seen.values()].some((p) => Math.hypot(p.x - x, p.z - z) < 0.5)
}

// ---- the scene ----
const print = (m: MarketplaceModule): string => m.group.children.map((o) => {
  const g = (o as THREE.Mesh).geometry
  const p = g.getAttribute('position').array
  let sum = 0
  for (let i = 0; i < p.length; i += 7) sum += p[i] * ((i % 11) + 1)
  return `${o.name} ${p.length} ${sum.toFixed(3)}`
}).join('\n')

for (const faction of FACTION_IDS) {
  const low = createMarketplace({ faction, seed: 3, detail: 'low', merchant: null })
  const i = low.info()
  assert.ok(i.triangles < 115_000 && i.meshes <= 40, `${faction}: ${i.triangles} triangles in ${i.meshes} meshes`)
  assert.equal(low.interactions.length, 5)
  assert.equal(low.ui, null)
  for (const o of low.group.children) {
    const g = (o as THREE.Mesh).geometry
    for (const name of ['position', 'normal', 'color', 'aLamp']) {
      const a = g.getAttribute(name)
      if (a) for (const v of a.array) if (!Number.isFinite(v)) throw new Error(`${faction} ${o.name}: ${name} is not a number`)
    }
    assert.ok(!(o as THREE.Light).isLight, 'no lights')
  }
  const box = new THREE.Box3().setFromObject(low.group)
  assert.ok(box.min.y > -0.2 && box.max.y < 7 && box.max.x < PLAZA.radius + 1 && box.max.z < PLAZA.radius + 1, faction)
  low.update(1 / 60, { x: 0, z: 9 })
  low.update(0)
  low.dispose()
  low.dispose()
  low.update(1 / 60)
  assert.equal(low.group.children.length, 0)
  assert.equal(surfacesHeld(), 0, `${faction} leaves pictures behind`)
}

// The same seed twice is the same market, another seed is not; two on one page share their pictures.
const scene = new THREE.Scene()
const a = createMarketplace({ faction: 'gale', seed: 5, detail: 'low', merchant: null })
const held = surfacesHeld()
const b = createMarketplace({ faction: 'gale', seed: 5, detail: 'low', merchant: null, position: TURNED, yaw: TURNED.yaw })
const c = createMarketplace({ faction: 'gale', seed: 6, detail: 'low', merchant: null })
assert.equal(surfacesHeld(), held)
assert.equal(print(a), print(b))
assert.notEqual(print(a), print(c))
scene.add(a.group, b.group, c.group)
// what is drawn stands where the walker stops
const counter = b.interactions[0], stall = b.layout.stalls[0]
const drawn = new THREE.Vector3(placed(stall, 0, PLAZA.counter).x, 0, placed(stall, 0, PLAZA.counter).z).applyMatrix4((b.group.updateMatrixWorld(true), b.group.matrixWorld))
assert.ok(Math.hypot(drawn.x - counter.x, drawn.z - counter.z) < 1e-6)
for (const m of [a, b, c]) m.dispose()
assert.equal(scene.children.length, 0)
assert.equal(surfacesHeld(), 0)

// ---- the merchants ----
{
  const made: string[] = []
  let live = 0, near = 0, seen = 0
  const m = createMarketplace({
    faction: 'tide', seed: 2, detail: 'low',
    merchant: async (place) => {
      made.push(place.merchant)
      if (place.merchant === 'broker') throw new Error('no file')
      live++
      return { root: new THREE.Group(), update: (_dt, look, _level, greets) => { seen = Math.max(seen, Math.abs(look)); if (greets) near++ }, dispose: () => { live-- } }
    },
  })
  const warn = console.warn
  console.warn = () => {}
  await m.ready
  console.warn = warn
  assert.equal(made.length, 5)
  assert.equal(m.info().merchants, 4, 'one who cannot be had does not empty the market')
  const s = m.layout.stalls.find((x) => x.merchant === 'trader')!
  const customer = placed(s, 0.8, PLAZA.counter)
  for (let i = 0; i < 60; i++) m.update(1 / 60, customer)
  assert.ok(near >= 59 && near <= 60 && seen > 0.2 && seen < 1.5, `${near} ${seen}`)
  m.dispose()
  assert.equal(live, 0)
}

// At the counter: hands in front, elbows bent, never straight, whatever pose the clips left the body in.
{
  const { root, bones } = puppet()
  const pose = new CounterPose(root, 4)
  assert.ok(pose.able)
  const at = (n: string): THREE.Vector3 => bones.get(n)!.getWorldPosition(new THREE.Vector3()).applyMatrix4(root.matrixWorld.clone().invert())
  for (const greets of [false, true]) for (let i = 0; i < 90; i++) {
    for (const [n, bone] of bones) if (n !== 'root') bone.quaternion.setFromEuler(new THREE.Euler(i * 0.3, i * 0.2, i * 0.1))
    root.updateMatrixWorld(true)
    pose.apply(1 / 30, 0.3, greets)
    if (i < 60) continue
    for (const s of ['l', 'r']) {
      const [up, elbow, wrist] = [at(`upperarm_${s}`), at(`lowerarm_${s}`), at(`hand_${s}`)]
      const bend = 180 - THREE.MathUtils.radToDeg(up.sub(elbow).angleTo(wrist.clone().sub(elbow)))
      assert.ok(bend > 25 && bend < 130, `elbow ${bend}`)
      assert.ok(wrist.z > 0.12 && wrist.y > 0.85 && wrist.y < 1.2, `wrist ${wrist.toArray()}`)
      assert.ok(elbow.y < 1.4 && (s === 'l' ? elbow.x > 0.1 : elbow.x < -0.1))
    }
    assert.ok(Math.abs(at('Head').x) < 0.1 && at('Head').y > 1.5)
  }
}

/** A standing figure with its arms out, as the fighters are modelled. */
function puppet(): { root: THREE.Group; bones: Map<string, THREE.Bone> } {
  const bones = new Map<string, THREE.Bone>()
  const add = (name: string, from: string | null, x: number, y: number, z: number): void => {
    const o = new THREE.Bone()
    o.name = name
    o.position.set(x, y, z)
    if (from) bones.get(from)!.add(o)
    bones.set(name, o)
  }
  add('root', null, 0, 0, 0)
  add('pelvis', 'root', 0, 0.95, 0)
  let up = 'pelvis'
  for (const [n, y] of [['spine_01', 0.12], ['spine_02', 0.13], ['spine_03', 0.13], ['neck_01', 0.18], ['Head', 0.1]] as const) { add(n, up, 0, y, 0); up = n }
  for (const [s, k] of [['l', 1], ['r', -1]] as const) {
    add(`thigh_${s}`, 'pelvis', k * 0.1, -0.03, 0)
    add(`calf_${s}`, `thigh_${s}`, 0, -0.42, 0)
    add(`foot_${s}`, `calf_${s}`, 0, -0.42, 0)
    add(`ball_${s}`, `foot_${s}`, 0, -0.06, 0.13)
    add(`clavicle_${s}`, 'spine_03', k * 0.03, 0.11, 0)
    add(`upperarm_${s}`, `clavicle_${s}`, k * 0.15, 0, 0)
    add(`lowerarm_${s}`, `upperarm_${s}`, k * 0.28, 0, 0)
    add(`hand_${s}`, `lowerarm_${s}`, k * 0.26, 0, 0)
    for (const [f, z] of [['index_01', 0.03], ['middle_01', 0.01], ['pinky_01', -0.03]] as const) add(`${f}_${s}`, `hand_${s}`, k * 0.09, 0, z)
  }
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
  mesh.add(bones.get('root')!)
  const root = new THREE.Group()
  root.add(mesh)
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton([...bones.values()]))
  root.position.set(4, 0, -7)
  root.rotation.y = 1.1
  root.updateMatrixWorld(true)
  return { root, bones }
}

// ---- the purse ----
{
  let shards = 20, fail = false
  let kept = { wallet: newWallet({ gold: 100 }), market: null as ReturnType<typeof newMarket> | null }
  const host: MarketHost = purseHost({
    read: () => kept,
    write: (next) => { if (fail) return false; kept = next; return true },
    shards: { shards: () => shards, change: (by) => { if (shards + by < 0) return false; shards += by; return true } },
  })
  assert.equal(host.read().wallet.shards, 20)
  const next = { wallet: { ...host.read().wallet, shards: 14 }, market: newMarket('stone', 1, 0) }
  assert.ok(host.commit(next, null))
  assert.deepEqual([shards, kept.wallet.shards, host.read().wallet.shards], [14, 0, 14])
  fail = true
  assert.ok(!host.commit({ ...next, wallet: { ...next.wallet, shards: 5 } }, null))
  assert.equal(shards, 14, 'Shards come back when the save fails')
}

// ---- words ----
assert.deepEqual([clockText(5), clockText(65.9), clockText(3661), clockText(-3)], ['0:05', '1:05', '1:01:01', '0:00'])
assert.equal(amountText({ gold: 60, essence: 5, shards: 0 }), '60 gold and 5 essence')
assert.ok(errorText({ reason: 'sold-out', left: 0 }).startsWith('Sold out'))

// ---- this folder's own rules: names that are not ours, and imports from other steps' front doors only ----
assert.equal(Object.keys(MARKET_THEMES).length, 4)
const here = new URL('./', import.meta.url)
const banned = new RegExp(['ava' + 'tar', 'ben' + 'der', 'ben' + 'ding'].join('|'), 'i')
for (const name of fs.readdirSync(here)) {
  if (!name.endsWith('.ts')) continue
  const text = fs.readFileSync(new URL(name, here), 'utf8')
  assert.ok(!banned.test(text), name)
  for (const [, from] of text.matchAll(/from '(\.\.\/\.\.\/[^']+)'/g)) assert.ok(from.endsWith('/index.ts'), `${name}: ${from}`)
}
console.log('marketplace scene: ok')
