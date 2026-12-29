import { expect, it, vi } from 'vitest'
import { Scene } from 'three'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { Equipment } from '../src/features/astra-siege-grand-army-tactics/equipment.ts'
import plugin from '../src/features/astra-siege-grand-army-tactics/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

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

function run(a: Army, frames: number) {
  for (let i = 0; i < frames; i++) a.step(1 / 60)
}

it('musters only for an invasion and removes the muster on cleanup', () => {
  const ctx = { scene: new Scene(), hook: () => ({ tier: 'low' }) } as unknown as FeatureContext
  const off = plugin.mount!(ctx)
  try {
    expect(followersOf(siege('defender'))).toHaveLength(0)
    expect(followersOf(siege())[0]).toBeInstanceOf(Army)
  } finally { off?.() }
  expect(followersOf(siege())).toHaveLength(0)
})

it.each([['low', 96], ['medium', 144], ['high', 192]] as const)('fills four role pools at %s', (tier, size) => {
  const m = siege()
  const a = new Army(m, tier)
  const gear = new Equipment(a)
  const scene = new Scene()
  scene.add(gear.group)
  expect(new Set(a.figures.map(f => f.key)).size).toBe(size)
  expect(new Set(a.figures.map(f => f.squad)).size).toBe(12)
  expect(new Set(a.figures.map(f => f.role)).size).toBe(4)
  gear.update()
  expect(gear.meshes.map(mesh => mesh.count)).toEqual([size / 4, size / 4, size / 4, size / 4, 0])
  expect(gear.meshes.every(mesh => mesh.isInstancedMesh)).toBe(true)
  gear.dispose()
  expect(scene.children).toHaveLength(0)
})

it('shapes the files and keeps planted troops stationary when braced', () => {
  const a = new Army(siege(), 'high')
  const center = a.figures[0]
  const edge = a.figures[84]
  expect(Math.abs(center.z - edge.z)).toBeLessThan(0.4)
  a.shape = 'wedge'
  run(a, 210)
  expect(center.z - edge.z).toBeGreaterThan(3)
  a.shape = 'phalanx'
  expect(a.give('hold')).toBeNull()
  run(a, 300)
  expect(a.brace).toBe(1)
  const planted = a.figures.map(f => [f.x, f.z])
  run(a, 90)
  expect(a.figures.map(f => [f.x, f.z])).toEqual(planted)
  expect(a.figures.every(f => f.pace === 0)).toBe(true)
})

it.each(['left', 'right'] as const)('drives the %s road first and respects refusals', side => {
  const m = siege()
  const a = new Army(m, 'medium')
  expect(a.give(side)).toBeNull()
  expect(m.commander.orders.get('a1')?.command).toBe('flank-' + side)
  run(a, 240)
  const wing = a.figures[side === 'left' ? 4 : 8]
  expect(wing.z - a.figures[0].z).toBeGreaterThan(5)
  expect(side === 'left' ? wing.x : -wing.x).toBeGreaterThan(28)
  expect(a.give('rally')).toBeNull()
  expect(a.give(side)).toMatch(/Ready/)
  expect(a.order).toBe('rally')
  const before = wing.z
  run(a, 180)
  expect(wing.z).toBeLessThan(before - 8)
})

it('charges across roads, then focuses all squads on the gate and stops at the wall', () => {
  const m = siege()
  const a = new Army(m, 'low')
  expect(a.give('charge')).toBeNull()
  expect(m.commander.orders.get('a1')?.command).toBe('scatter')
  run(a, 120)
  expect(a.give('gate')).toBeNull()
  for (const o of m.commander.orders.values()) expect(o.command).toBe('attack-wall')
  run(a, 1500)
  expect(a.figures.every(f => f.z < m.ground.field.wall.faceZ)).toBe(true)
  expect(a.figures[0].z).toBeGreaterThan(m.ground.field.wall.faceZ - 3)
})

it('lands a single delayed salvo, with the same damage under reduced motion', () => {
  const m = siege()
  const a = new Army(m, 'high')
  const gear = new Equipment(a)
  const hit = vi.spyOn(m, 'strikeAt')
  expect(a.fire()).toBeNull()
  expect(a.fire()).toMatch(/9s/)
  run(a, 70)
  gear.update()
  expect(gear.meshes[4].count).toBe(48)
  a.still = true
  gear.update()
  expect(gear.meshes[4].count).toBe(16)
  expect(hit).not.toHaveBeenCalled()
  run(a, 130)
  expect(hit).toHaveBeenCalledTimes(1)
  expect(hit.mock.calls[0].slice(0, 3)).toEqual(['attacker', a.target, 42])
  expect(hit.mock.results[0].value).toBe(true)
  gear.update()
  expect(gear.meshes[4].count).toBe(0)
  gear.dispose()
})

it('keeps a moving high detail army and all kit buffers within budget', () => {
  const m = siege()
  const a = new Army(m, 'high')
  const kit = new Equipment(a)
  a.give('rally')
  a.fire()
  a.afterStep = () => kit.update()
  let t = 0
  function march(n: number) {
    for (let k = 0; k < n; k++) {
      m.hero!.z = -105 + 28 * Math.sin(++t / 160)
      // Keep the full arrow pool in flight throughout the moving sample.
      a.volley = 1.2
      a.step(1 / 60)
    }
  }
  march(4000)
  const readings: number[] = []
  for (let n = 0; n < 15; n++) {
    const before = process.memoryUsage().heapUsed
    march(180)
    const diff = process.memoryUsage().heapUsed - before
    if (diff >= 0) readings.push(diff / 180)
  }
  const median = readings.sort((x, y) => x - y)[readings.length >> 1]
  console.info('192 troops and equipment', median, 'bytes per tick')
  expect(median).toBeLessThan(2000)
  expect(kit.meshes[4].count).toBe(48)
  expect(a.figures).toHaveLength(192)
  kit.dispose()
}, 15000)

it('screens real soldiers behind braced shields, restores the blow and removes the layer', () => {
  const m = siege()
  const a = new Army(m, 'medium')
  const original = m.army.hit
  const off = a.screen()
  expect(a.give('hold')).toBeNull()
  run(a, 120)
  const s = m.bands.get('a1')!.q.members[0]
  s.x = a.figures[0].x
  s.z = a.figures[0].z - 4
  const blow = { damage: 20, knock: 1, fromX: s.x, fromZ: s.z + 9 }
  const before = s.hp
  m.army.hit(s.id, blow)
  expect(before - s.hp).toBeCloseTo(15)
  expect(blow.damage).toBe(20)
  expect(blow.knock).toBe(1)
  blow.fromZ = s.z - 9
  m.army.hit(s.id, blow)
  expect(before - s.hp).toBeCloseTo(35)
  off()
  expect(m.army.hit).toBe(original)
})

it('adds actions inside the existing drawer only, handles a second finger and returns the page intact', async () => {
  const { FakeElement } = await import('../src/features/combat-siege/testing.ts')
  const { Drawer } = await import('../src/features/astra-siege-grand-army-tactics/drawer.ts')
  const a = new Army(siege(), 'low')
  const root = new FakeElement()
  const head = new FakeElement('head')
  const tiles = root.querySelector('.ebod-tiles')
  const opener = root.querySelector('.ebod-open')
  const close = vi.fn(() => opener.setAttribute('aria-expanded', 'false'))
  Object.assign(opener, { click: close })
  vi.stubGlobal('document', { head, createElement: (tag: string) => new FakeElement(tag) })
  try {
    const tray = new Drawer(root as unknown as HTMLElement, a)
    expect(tiles.children).toHaveLength(10)
    expect(root.children).toHaveLength(0)
    const wedge = tiles.children.find(b => b.dataset.tactic === 'wedge')!
    const flank = tiles.children.find(b => b.dataset.tactic === 'right')!
    const press = { clientX: 30, clientY: 60, pointerId: 2 }
    wedge.send('click', { detail: 0 })
    expect(a.shape).toBe('line')
    opener.setAttribute('aria-expanded', 'true')
    wedge.send('pointerdown', press)
    wedge.send('pointerup', press)
    expect(a.shape).toBe('wedge')
    expect(wedge.getAttribute('aria-pressed')).toBe('true')
    expect(close).not.toHaveBeenCalled()
    flank.send('pointerdown', press)
    flank.send('pointerup', { ...press, clientX: 100 })
    expect(a.order).toBeNull()
    flank.send('click', { detail: 0 })
    expect(a.order).toBe('right')
    expect(close).toHaveBeenCalledOnce()
    tray.dispose()
    expect(tiles.children).toHaveLength(0)
    expect(head.children).toHaveLength(0)
  } finally { vi.unstubAllGlobals() }
})
