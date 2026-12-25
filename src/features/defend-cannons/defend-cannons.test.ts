// The shells and the choice (pure), then the real raid without its picture: what the player's cannon fires under each order,
// what a covering shell does for the soldiers, that all of it comes off again, and whole raids for every faction.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defend-cannons/defend-cannons.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CANNON_NAMES, CANNON_SHELLS, ORDER_INFO, SOLDIER_ORDERS, landing, orderCall, type WallBlow, type WallHudView } from '../../bases/city-expansion/wall-defense/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { FeatureContext } from '../types.ts'
import plugin, { COVERING, DEFEND_CANNONS, DefendCannons, SHELL_NAMES, callText, elementalShells, shellName, tacticOf } from './register.ts'
import { TICK, frameOf, makeRaid, play } from './lab/play.ts'

const flat = (): number => 0

// ---- the choice ----

{
  assert.deepEqual(SOLDIER_ORDERS.filter((o) => tacticOf(o) === 'sally'), ['forward-sally'])
  assert.equal(tacticOf(null), 'walls')
  // the words take the place of others in the same plate and banner: no longer than the longest there
  const plate = Math.max(...FACTION_IDS.map((f) => `${CANNON_NAMES[f].gun}: ${CANNON_NAMES[f].shell}`.length))
  const said = Math.max(...FACTION_IDS.flatMap((f) => SOLDIER_ORDERS.map((o) => orderCall(f, o, 'defend').text.length)))
  for (const f of FACTION_IDS) {
    for (const t of ['walls', 'sally'] as const) assert.ok(`${CANNON_NAMES[f].gun}: ${shellName(f, t)}`.length <= plate)
    for (const o of SOLDIER_ORDERS) assert.ok((callText(f, o) ?? '').length <= said, callText(f, o) ?? '')
  }
  assert.ok(ORDER_INFO.defend['forward-sally'])
}

// ---- the shells ----

{
  const from = { x: 6, y: 8.5, z: 45 }
  const v = { x: 0, y: 4, z: 30 }
  const at = (f: (typeof FACTION_IDS)[number]) => elementalShells(CANNON_SHELLS[f], from, v, flat)
  for (const f of FACTION_IDS) {
    assert.deepEqual([at(f)[0].from, at(f)[0].v], [from, v], `${f}: the first lands where the ring was`)
    assert.equal(at(f)[0].spec.radius, CANNON_SHELLS[f].radius, `${f}: and is as wide as the ring`)
    assert.ok(at(f).every((s) => s.spec.source === 'cannon' && s.spec.look !== 'shard'))
  }
  assert.ok(at('tide').length === 1 && at('tide')[0].spec.roll! > 5 && at('tide')[0].spec.knock! > 0)
  assert.ok(at('gale')[0].spec.knock! > CANNON_SHELLS.gale.knock! * 1.4 && at('gale')[0].spec.roll! > 5)
  const boulders = at('stone').map((s) => landing(s.from, s.v, s.spec.gravity, flat))
  assert.equal(boulders.length, 3)
  assert.ok(boulders[1].x < boulders[0].x - 2 !== boulders[2].x < boulders[0].x - 2, 'one to each side')
  const bombs = at('flame').map((s) => landing(s.from, s.v, s.spec.gravity, flat))
  assert.equal(bombs.length, 3)
  for (let i = 1; i < 3; i++) {
    assert.ok(Math.abs(bombs[i].time - bombs[i - 1].time - DEFEND_CANNONS.flame.after) < 0.02, 'one after the other')
    assert.ok(Math.abs(bombs[i - 1].z - bombs[i].z - DEFEND_CANNONS.flame.creep) < 0.05, 'and back along the road')
  }
  // a mark right under the wall: none of them comes back onto it
  for (const s of elementalShells(CANNON_SHELLS.flame, from, { x: 0, y: -8, z: 14 }, flat)) assert.ok(landing(s.from, s.v, s.spec.gravity, flat).z > from.z + 6)
  // what a better cannon adds stays
  assert.ok(elementalShells({ ...CANNON_SHELLS.gale, knock: 30 }, from, v, flat)[0].spec.knock! > 40)
}

// ---- on the real raid ----

const blow = (foe: number, source: WallBlow['source'], damage = 10): WallBlow => ({ foe, source, damage, faction: 'stone', x: 0, z: 0, dirX: 0, dirZ: 1 })
const run = (d: CityDefense, s: number): void => {
  for (let t = 0; t < s; t += TICK) d.update(TICK, frameOf(d))
}
const shells = (d: CityDefense) => d.walls.shots.flying.filter((s) => s.spec.source === 'cannon' && s.spec.look !== 'shard')

{
  const d = makeRaid('stone')
  const inside = d as unknown as { struck(b: WallBlow): void }
  const step = d.walls.shots.step
  const mine = new DefendCannons(d)
  const { cannons, shots } = d.walls
  const gun = cannons.list.find((c) => c.id === 'cannon-front-2')!
  cannons.take(gun, 'player')
  run(d, 0.2)

  // the wall's orders: three boulders for one, and a little longer to load
  assert.equal(d.walls.fire(), true)
  run(d, TICK)
  assert.equal(shells(d).length, 3)
  assert.ok(Math.abs(gun.loadTime - 4 * DEFEND_CANNONS.load) < 1e-9 && gun.load < gun.loadTime)
  run(d, 0.3)
  assert.equal(shells(d).length, 3, 'once a shot')
  // a crew's shell stays as it is
  shots.clear()
  const other = cannons.list.find((c) => c.id === 'cannon-front-3')!
  cannons.take(other, 5)
  cannons.fire(other)
  run(d, TICK)
  assert.equal(shells(d).length, 1)
  cannons.leave(5)

  // the sally: one plain shell, and whoever it strikes stands open to the soldiers for a while
  d.raid.sound()
  run(d, 0.3)
  const [a, b] = d.raid.living
  const lost = (id: number, w: WallBlow['source']): number => {
    const r = d.raid.raiders.find((o) => o.id === id)!
    const was = r.hp
    inside.struck(blow(id, w))
    return was - r.hp
  }
  assert.equal(lost(a.id, 'troop'), 10, 'nothing of it while the walls are held')
  d.order('forward-sally')
  shots.clear()
  gun.load = 0
  assert.equal(d.walls.fire(), true)
  run(d, TICK)
  assert.equal(shells(d).length, 1)
  assert.deepEqual(mine.fired, { walls: 1, sally: 1 })
  const { army, open, time } = DEFEND_CANNONS.sally
  assert.equal(lost(a.id, 'cannon'), 10)
  assert.ok(mine.isOpen(a.id) && !mine.isOpen(b.id))
  assert.ok(Math.abs(lost(a.id, 'troop') - 10 * army * open) < 1e-9)
  assert.ok(Math.abs(lost(b.id, 'troop') - 10 * army) < 1e-9)
  assert.equal(lost(b.id, 'player'), 10)
  run(d, time + 0.2)
  mine.update()
  assert.ok(!mine.isOpen(a.id))

  // off again, also from under somebody else's
  const over = shots.step
  shots.step = (dt) => over.call(shots, dt)
  mine.dispose()
  assert.ok(!Object.hasOwn(d, 'struck'))
  assert.equal(lost(b.id, 'troop'), 10)
  d.order('hold-ramparts')
  shots.clear()
  gun.load = 0
  d.walls.fire()
  run(d, TICK)
  assert.equal(shells(d).length, 1, 'plain again')
  shots.step = step
  d.dispose()
}

{
  // the prompt and the banner that are there already say it
  const d = makeRaid('tide')
  const plate = { textContent: '' }
  const said: string[] = []
  const hud = {
    root: { querySelector: () => plate },
    update: (v: WallHudView) => void (v.cannon && !plate.textContent && (plate.textContent = v.cannon.name)),
    announce: (c: { text: string }) => void said.push(c.text),
    dispose: () => undefined,
  }
  ;(d.walls as unknown as { hud: unknown }).hud = hud
  const { update } = hud
  const mine = new DefendCannons(d)
  d.walls.cannons.take(d.walls.cannons.list[0], 'player')
  run(d, TICK)
  assert.equal(plate.textContent, `${CANNON_NAMES.tide.gun}: ${SHELL_NAMES.tide}`)
  d.order('forward-sally')
  run(d, TICK)
  assert.equal(plate.textContent, `${CANNON_NAMES.tide.gun}: ${COVERING}`)
  d.order('lockdown-gate')
  assert.deepEqual(said, [callText('tide', 'forward-sally'), orderCall('tide', 'lockdown-gate', 'defend').text])
  mine.dispose()
  assert.equal(hud.update, update)
  d.dispose()
}

{
  // the plugin: only in the city, one raid after the other, and nothing left behind
  const [one, two] = [makeRaid('gale'), makeRaid('gale')]
  for (const d of [one, two]) one.group.clone(false).add(d.group)
  let raid: CityDefense | null = null
  const ctx = { mode: 'menu', hook: () => raid } as unknown as FeatureContext & { mode: string }
  const laid = (d: CityDefense): boolean => Object.hasOwn(d, 'struck')
  const cleanup = plugin.mount!(ctx) as () => void
  raid = one
  plugin.update!(ctx, TICK)
  assert.ok(!laid(one), 'not in the menu')
  ctx.mode = 'city'
  plugin.update!(ctx, TICK)
  assert.ok(laid(one))
  ctx.mode = 'base'
  plugin.update!(ctx, TICK)
  assert.ok(laid(one), 'a screen over the raid does not end it')
  raid = two
  plugin.update!(ctx, TICK)
  assert.ok(!laid(one) && laid(two))
  cleanup()
  assert.ok(!laid(two))
  one.dispose()
  two.dispose()
}

// ---- whole raids: both choices are worth something, and neither wins by itself ----

for (const f of FACTION_IDS) {
  const walls = play(f, { stance: 'hold', player: true, on: true })
  assert.equal(walls.ended, 'held', `${f}: the walls, with a gunner`)
  const out = play(f, { stance: 'charge', player: true, on: true })
  assert.equal(out.wave, 5, `${f}: a covered sally comes to the last wave`)
  assert.ok(walls.men > out.men, `${f}: men are the price of a sally`)
  const alone = play(f, { stance: 'charge', player: false, on: true })
  assert.equal(alone.ended, 'lost', `${f}: a sally nobody covers fails`)
  assert.ok(out.felled > alone.felled * 1.5)
  console.log(f.padEnd(6), `walls gate ${walls.gate.toFixed(2)} in ${Math.round(walls.seconds)} s`, `| sally ${out.ended} gate ${out.gate.toFixed(2)}, ${out.men}/20 men in ${Math.round(out.seconds)} s`, `| not covered: lost in wave ${alone.wave}`)
}
console.log('defend cannons: shells, both tactics, prompt, whole raids ok')
