import { afterEach, expect, it, vi } from 'vitest'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { Army } from '../src/features/astra-siege-grand-army-tactics/army.ts'
import { extend, Outwatch } from '../src/features/astra-siege-long-approach-garrison/approach.ts'
import { Drawer } from '../src/features/siege-bf-lane-orders/drawer.ts'
import { guide } from '../src/features/siege-bf-lane-orders/ranks.ts'
import { Orders } from '../src/features/siege-bf-lane-orders/orders.ts'
import plugin, { cover } from '../src/features/siege-squad-cover/register.ts'
import wall from '../src/features/siege-wall-volley/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = {} as FeatureContext
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function siege(tier: 'low' | 'medium' | 'high' = 'low') {
  const m = new SiegeMatch({
    player: 'attacker', seed: 7, attacker: 'flame', defender: 'stone', attackers: [], defenders: [],
    wallLevel: 3, turretLevel: 3, trophies: { attack: 500, defend: 500 },
  })
  extend(m)
  const watch = new Outwatch(m)
  m.begin()
  m.step(0.05)
  const army = new Army(m, tier)
  const orders = new Orders(m)
  return { m, army, orders, watch }
}

it('lands the first covering volley while the two wings meet the outer guard', () => {
  const { m, army, orders, watch } = siege()
  guide(orders, [army])
  expect(orders.give('right')).toBeNull()
  expect(orders.give('left', 'a4')).toBeNull()
  function step() {
    m.step(0.05)
    watch.step(0.05)
    orders.step()
    army.step(0.05)
  }
  for (let i = 0; i < 700; i++) {
    step()
    if (!(i % 5) && cover(army, 'a4') === null) break
  }
  expect(army.volley).toBeGreaterThan(0)
  const hit = vi.spyOn(m, 'strikeAt')
  for (let i = 0; i < 57; i++) step()
  expect(hit).toHaveBeenCalledOnce()
  expect(hit.mock.results[0].value).toBe(true)
})

function setup(tier: 'low' | 'medium' | 'high' = 'low') {
  const { m, army, orders } = siege(tier)
  const squad = m.bands.get('a1')!
  const edge = squad.q.members.at(-1)!
  const scouts = m.bands.get('outwatch-scouts')!
  const [foe, bait] = scouts.q.members
  const bow = m.bands.get('outwatch-wing1')!.q.members[0]
  // Keep the other garrison troops well clear of the chosen squad.
  for (const band of m.bands.values()) {
    if (band.q.side === 'defend') for (const s of band.q.members) Object.assign(s, { x: 0, z: FACE - 1 })
  }
  Object.assign(edge, { x: 32, z: FACE - 30 })
  Object.assign(foe, { x: edge.x, z: edge.z + 2 })
  Object.assign(bait, { x: army.figures[3].x, z: army.figures[3].z })
  return { m, army, orders, squad, edge, scouts, foe, bait, bow }
}

it.each(['low', 'medium', 'high'] as const)('covers one exposed file on %s with one shared salvo', tier => {
  const { m, army, orders, squad, foe, bait } = setup(tier)
  cleanup.push(wall.mount!(ctx) as () => void)
  expect(orders.give('right')).toBeNull()
  expect(orders.give('left', squad.id)).toBeNull()
  const plan = m['last'], road = orders.find(squad.id)!.request
  const hit = vi.spyOn(m, 'strikeAt')
  expect(cover(army, squad.id)).toBeNull()
  expect([army.target, army.tx, army.tz]).toEqual([foe.id, foe.x, foe.z])
  expect(m['last']).toBe(plan)
  expect(m['told'].get(squad.id)).toBe(road)
  expect(army.fire()).toMatch(/9s/)
  expect(cover(army, 'a2')).toMatch(/9s/)
  m.heroTargets('defender')
  for (let i = 0; i < 185; i++) army.step(0.05)
  expect(hit).toHaveBeenCalledOnce()
  expect(hit.mock.calls[0].slice(0, 3)).toEqual(['attacker', foe.id, 42])
  expect(foe.hp).toBeLessThan(foe.maxHp)
  expect(bait.hp).toBe(bait.maxHp)
  expect(army.fire()).toBeNull()
  expect(m['pool'].find(t => t.id === army.target)?.thing).toBe(true)
})

it('passes over a wounded scout for a fresh threat, but covers against a lone wounded foe', () => {
  const { army, squad, edge, foe, scouts } = setup()
  const other = scouts.q.members[2]
  foe.hp = 5
  Object.assign(other, { x: edge.x, z: edge.z + 5 })
  expect(cover(army, squad.id)).toBeNull()
  expect(army.target).toBe(other.id)
  other.z = FACE - 1
  army.reload = army.volley = 0
  expect(cover(army, squad.id)).toBeNull()
  expect(army.target).toBe(foe.id)
})

it('can cover against a distant archer when a closer soldier is stunned', () => {
  const { army, squad, edge, foe, bow } = setup()
  foe.stunT = 1
  Object.assign(bow, { x: edge.x, z: edge.z + 13 })
  expect(cover(army, squad.id)).toBeNull()
  expect(army.target).toBe(bow.id)
})

it.each(['lost', 'empty', 'wall', 'across', 'broken', 'down', 'clear', 'breach'])(
  'keeps the shot available when the target or selection is invalid (%s)', reason => {
    const { army, m, squad, scouts, foe, edge, bait } = setup()
    Object.assign(bait, { x: 0, z: FACE - 1 })
    if (reason === 'empty') squad.q.members.length = 0
    if (reason === 'wall') scouts.onWall = true
    if (reason === 'across') { edge.z = FACE - 2; foe.z = FACE + 1 }
    if (reason === 'broken') scouts.q.broken = true
    if (reason === 'down') foe.downT = 0.3
    if (reason === 'clear') foe.z = FACE - 1
    if (reason === 'breach') vi.spyOn(m, 'stage', 'get').mockReturnValue('inner')
    expect(cover(army, reason === 'lost' ? 'gone' : squad.id)).toBeTruthy()
    expect([army.reload, army.volley, army.target]).toEqual([0, 0, -1])
  },
)

it('respects an ordinary volley already in flight and does not redirect it', () => {
  const { army, squad, bait } = setup()
  expect(army.fire()).toBeNull()
  expect(army.target).toBe(bait.id)
  army.step(0.05)
  const shot = [army.target, army.tx, army.tz, army.volley, army.reload]
  expect(cover(army, squad.id)).toMatch(/9s/)
  expect([army.target, army.tx, army.tz, army.volley, army.reload]).toEqual(shot)
})

function controls() {
  vi.stubGlobal('PointerEvent', class extends Event {
    constructor(type: string, init: PointerEventInit) {
      super(type, init)
      const { pointerId, button, clientX, clientY } = init
      Object.assign(this, { pointerId, button, clientX, clientY })
    }
  })
  const { army, orders, squad, foe } = setup()
  const tile = Object.assign(new EventTarget(), {
    lastElementChild: { textContent: '' }, setAttribute: vi.fn(), remove: vi.fn(), disabled: false,
  })
  vi.stubGlobal('document', { createElement: () => tile })
  const off = plugin.mount!(ctx) as () => void
  cleanup.push(army.screen(), off)
  const append = vi.fn()
  const drawer: Drawer = Object.assign(Object.create(Drawer.prototype), {
    page: true, orders, revision: orders.revision, drawer: { hidden: false }, note: {}, selected: '',
    root: { classList: { contains: () => false } }, grid: { lastElementChild: { append } },
  })
  function select(id: string) {
    drawer['selected'] = id
    drawer.update()
  }
  function pointer(type: string, pointerId = 11) {
    tile.dispatchEvent(new PointerEvent(type, { pointerId, button: 0, clientX: 12, clientY: 16 }))
  }
  return { army, squad, foe, tile, append, drawer, select, pointer }
}

it.each(['switch', 'return', 'remove', 'reload'])('retires a held Cover order on %s and accepts a fresh tap', change => {
  const { army, foe, select, pointer } = controls()
  if (change === 'reload') army.reload = 0.5
  select(change === 'switch' ? 'a2' : 'a1')
  pointer('pointerdown')
  pointer('pointerdown', 22)
  pointer('pointerup', 22)
  if (change === 'return') select('a2')
  if (change === 'remove') select('')
  if (change === 'reload') army.reload = 0
  select('a1')
  // A detached tile may never receive the original release.
  if (change !== 'remove') pointer('pointerup')
  expect([army.reload, army.volley, army.target]).toEqual([0, 0, -1])
  pointer('pointerdown', 33)
  select('a1')
  pointer('pointerup', 33)
  expect(army.target).toBe(foe.id)
  expect(army.reload).toBeGreaterThan(0)
})

it('only offers cover on a live selection, shows the shared timer and removes the tile on cleanup', () => {
  const { update, dispose } = Drawer.prototype
  const { screen } = Army.prototype
  const { army, squad, foe, tile, append, drawer, select } = controls()
  drawer.update()
  expect(append).not.toHaveBeenCalled()
  select(squad.id)
  expect(append).toHaveBeenCalledWith(tile)
  tile.dispatchEvent(Object.assign(new Event('click'), { detail: 0 }))
  drawer.update()
  expect(army.target).toBe(foe.id)
  expect(tile.disabled).toBe(true)
  expect(tile.lastElementChild.textContent).toBe('9s')
  select('')
  expect(tile.remove).toHaveBeenCalledOnce()
  cleanup.pop()!()
  expect(Army.prototype.screen).toBe(screen)
  expect(Drawer.prototype.update).toBe(update)
  expect(Drawer.prototype.dispose).toBe(dispose)
})
