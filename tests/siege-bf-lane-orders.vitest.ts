import { PerspectiveCamera, Scene, type Mesh } from 'three'
import { expect, it, vi } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Stage3, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { BattlePlans } from '../src/features/siege-battle-plans/siege.ts'
import plugin from '../src/features/siege-bf-lane-orders/register.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import { Standards } from '../src/features/siege-bf-lane-orders/standards.ts'
import { guide } from '../src/features/siege-bf-lane-orders/ranks.ts'

function siege(player: 'attacker' | 'defender' = 'attacker') {
  const m = new SiegeMatch({
    player, seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  m.hero = { up: true, x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0 }
  m.begin()
  m.step(1 / 30)
  return m
}

function split(o: Orders) {
  expect(o.give('right', 'a1')).toBeNull()
  expect(o.give('gate', 'a2')).toBeNull()
  expect(o.give('center', 'a3')).toBeNull()
  expect(o.give('left', 'a4')).toBeNull()
}

it('joins Attack only, and returns the stage methods on disposal', () => {
  expect(plugin.modes).toEqual(['siege'])
  const { init, draw, dispose } = Stage3.prototype
  const off = plugin.mount!({} as FeatureContext)
  try {
    expect(followersOf(siege('defender'))).toHaveLength(0)
    expect(followersOf(siege())[0]).toBeInstanceOf(Orders)
  } finally { off?.() }
  expect(followersOf(siege())).toHaveLength(0)
  expect(Stage3.prototype.init).toBe(init)
  expect(Stage3.prototype.draw).toBe(draw)
  expect(Stage3.prototype.dispose).toBe(dispose)
})

it('walks actual squads down different roads and separates midfield from the gate', () => {
  const m = siege(), o = new Orders(m)
  expect(guide(o, [])).toBeUndefined()
  const rally = m.commander.ground.rally
  split(o)
  expect(m.commander.ground.rally).toBe(rally)
  const plans = m.commander.plans
  expect(plans.get('a1')!.target?.id).toBe('weak-right')
  expect(plans.get('a4')!.target?.id).toBe('weak-left')
  expect(plans.get('a2')!.target?.id).toBe('gate')
  expect(plans.get('a3')!.end).toMatchObject(m.ground.field.lanes.center.line[2])
  for (let i = 0; i < 300; i++) {
    m.step(1 / 30)
    o.step()
  }
  expect(m.bands.get('a1')!.proxy.x).toBeLessThan(-24)
  expect(m.bands.get('a4')!.proxy.x).toBeGreaterThan(24)
  expect(m.bands.get('a2')!.proxy.z).toBeGreaterThan(m.ground.field.camp.maxZ + 15)
  expect(o.give('charge', 'a3')).toBeNull()
  expect(plans.get('a3')!.target?.id).toBe('gate')
  expect(o.find('a3')!.lane).toBe('gate')
})

it('takes the standard and supporting ranks along when a free squad charges', () => {
  const m = siege(), o = new Orders(m), a = new Army(m, 'low')
  const restore = guide(o, [a])
  try {
    expect(o.give('charge', 'a2')).toBeNull()
    expect(m.commander.plans.get('a2')?.target?.id).toBe(m.ground.field.lanes.center.goal)
    expect(o.parties.map(p => p.lane)).toEqual([null, 'gate', null, null])
    const front = Math.max(...a.figures.map(f => f.z))
    // Outside files have to reach the crossing before turning onto the road.
    for (let i = 0; i < 960; i++) a.step(1 / 60)
    const marching = a.figures.filter(f => f.z > front + 10)
    expect(marching).toHaveLength(a.size / 4)
    expect(marching.every(f => Math.abs(f.x) < 13)).toBe(true)
  } finally { restore?.() }
})

it('leaves other squads idle, respects refusal, and releases only units given a later order', () => {
  const m = siege(), o = new Orders(m)
  expect(o.give('right', 'a2')).toBeNull()
  expect(o.give('right', 'a2')).toMatch(/Ready/)
  expect(o.give('gate', 'gone')).toBeTruthy()
  expect(o.find('a2')!.lane).toBe('right')
  for (let i = 0; i < 105; i++) m.step(1 / 30)
  expect(m.commander.orders.get('a1')?.command ?? null).toBeNull()
  expect(o.give('left')).toBeNull()
  expect(o.parties.every(p => p.lane === 'left')).toBe(true)
  expect(m.command({command:'flank-left', squads:['a2']}).ok).toBe(false)
  o.step()
  expect(o.find('a2')!.lane).toBe('left')
  expect(m.command({ command: 'follow-hero', squads: ['a2'] }).ok).toBe(true)
  o.step()
  expect(o.parties.map(p => p.lane)).toEqual(['left', null, 'left', 'left'])
  expect(m.command({ command: 'scatter' }).ok).toBe(true)
  o.step()
  expect(o.parties.every(p => !p.request)).toBe(true)
})

it('takes a squad out of a running plan and keeps scoped hold and rally separate', () => {
  const m = siege(), plan = new BattlePlans(m), o = new Orders(m)
  expect(plan.give('pincer')).toBeNull()
  expect(o.give('gate', 'a1')).toBeNull()
  for (let i = 0; i < 240; i++) {
    m.step(1 / 30)
    plan.step(1 / 30)
    o.step()
  }
  expect(o.find('a1')!.lane).toBe('gate')
  expect(m.commander.orders.get('a1')?.target?.id).toBe('gate')
  expect(o.give('hold', 'a1')).toBeNull()
  expect(o.give('rally', 'a2')).toBeNull()
  expect(m.commander.orders.get('a1')?.command).toBe('regroup')
  expect(m.commander.orders.get('a2')?.command).toBe('follow-hero')
  m.phase = 'breach_transition'
  o.step()
  expect(o.parties.every(p => !p.request)).toBe(true)
  expect(o.give('gate')).toBeTruthy()
})

it.each(['low','medium','high'] as const)('moves mixed ranks at %s without moving a body twice', tier => {
  const m = siege(), o = new Orders(m), a = new Army(m, tier)
  const place = a['place']
  const restore = guide(o, [a])
  split(o)
  a.shape = 'wedge'
  const x = a.figures.map(f => f.x)
  a.step(1/60)
  expect(a.figures.every((f, i) => Math.abs(f.x - x[i]) < 0.12)).toBe(true)
  for (let i = 0; i < 960; i++) a.step(1/60)
  const center = m.ground.field.lanes.center.line[2].z
  const quarter = a.size / 4
  expect(a.figures.filter(f => f.x > 25).length).toBeGreaterThan(quarter * 0.7)
  expect(a.figures.filter(f => f.x < -25).length).toBeGreaterThan(quarter * 0.7)
  expect(a.figures.filter(f => Math.abs(f.x) < 13 && f.z <= center).length).toBeGreaterThan(quarter * 0.7)
  expect(a.figures.filter(f => Math.abs(f.x) < 13 && f.z > center).length).toBeGreaterThan(quarter * 0.7)
  expect(a.fire()).toBeNull()
  a.step(1/60)
  expect(a.volley).toBeGreaterThan(0)
  restore?.()
  expect(a['place']).toBe(place)
})

// Stub only the cloth painting. Use the actual scene, geometry, and buffer writes.
function flags(o: Orders, scene: Scene) {
  const context = new Proxy({}, { get: () => () => {} })
  vi.stubGlobal('Path2D', class {})
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  try {
    return new Standards({ scene, tier: () => 'high', heightAt: () => 0 } as unknown as Stage3Host, o)
  } finally {
    vi.unstubAllGlobals()
  }
}

it('keeps four standards separate on a shared road and clears them on supersession', () => {
  const m = siege(), o = new Orders(m), scene = new Scene()
  const markers = flags(o, scene)
  const camera = new PerspectiveCamera()
  const mesh = scene.getObjectByName('eblo-standards') as Mesh
  expect(o.give('gate')).toBeNull()
  for (const p of o.parties) m.bands.get(p.id)!.q.members[0].x = 0
  markers.draw(camera)
  expect(mesh.geometry.drawRange.count).toBe(24)
  const pos = mesh.geometry.getAttribute('position')
  // A farther standard projects lower even when the world heights agree.
  const projected = (i: number) => pos.getY(i) / -pos.getZ(i)
  for (let i = 4; i < 16; i += 4) expect(projected(i)).toBeGreaterThan(projected(i - 1))
  expect(m.command({command: 'regroup'}).ok).toBe(true)
  o.step()
  markers.draw(camera)
  expect(mesh.geometry.drawRange.count).toBe(0)
  markers.dispose()
  expect(scene.children).toHaveLength(0)
})

it('keeps split high quality ranks within the tick budget', () => {
  const m = siege(), o = new Orders(m), a = new Army(m, 'high')
  const restore = guide(o, [a])
  split(o)
  const camera = new PerspectiveCamera()
  const markers = flags(o, new Scene())
  function run(n: number) {
    for (let i = 0; i < n; i++) {
      a.step(1/60)
      o.step()
      markers.draw(camera)
    }
  }
  run(3000)
  const samples: number[] = []
  for (let i = 0; i < 15; i++) {
    const before = process.memoryUsage().heapUsed
    run(180)
    const diff = process.memoryUsage().heapUsed - before
    if (diff >= 0) samples.push(diff/180)
  }
  const median = samples.sort((x,y) => x-y)[samples.length >> 1]
  console.info('Split ranks', median, 'bytes per tick')
  expect(median).toBeLessThan(6000)
  markers.dispose()
  restore?.()
}, 15000)
