// The command bar without its page: the orders' rules, and the commander on the real raid (walls, garrison, gate) without
// a picture. The page itself, both ways up, is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { SOLDIER_ORDERS } from '../../bases/city-expansion/wall-defense/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { RAID, type Raider } from '../../bases/integration/city-defense/raid.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { Commander } from './commander.ts'
import { COMMANDS, Cooldowns, commandOf, inPlace, isChampion, rate, squadsOf, type Man, type Situation } from './orders.ts'
import plugin from './register.ts'

// ---- the rules ----

{
  assert.deepEqual(COMMANDS.map((c) => c.name), ['Hold Ramparts', 'Volley Wall Cannons', 'Shield Wall Gate', 'Sally Forth', 'Focus Siege Champion'])
  // each of wall-defense's orders once
  assert.deepEqual(COMMANDS.map((c) => c.order).sort(), [...SOLDIER_ORDERS].sort())
}

{
  const c = new Cooldowns()
  assert.equal(c.wait('man-cannons'), 0)
  c.start('man-cannons')
  assert.equal(c.wait('man-cannons'), commandOf('man-cannons').cooldown)
  c.step(10)
  assert.equal(c.wait('man-cannons'), commandOf('man-cannons').cooldown - 10)
  assert.equal(c.wait('forward-sally'), 0, 'each waits for itself alone')
  c.step(1000)
  assert.equal(c.wait('man-cannons'), 0)
}

{
  const at = (s: Partial<Situation>): Situation => ({ phase: 'wave', foes: 0, atGate: 0, rams: 0, champion: false, shooters: 12, spears: 8, ...s })
  assert.equal(rate('hold-ramparts', at({ foes: 14 })).pips, 3)
  assert.equal(rate('hold-ramparts', at({ foes: 14, shooters: 2 })).pips, 1)
  assert.equal(rate('man-cannons', at({ foes: 14 })).pips, 3)
  assert.equal(rate('man-cannons', at({ foes: 8, atGate: 8 })).pips, 1)
  assert.equal(rate('man-cannons', at({})).pips, 1)
  assert.equal(rate('lockdown-gate', at({ foes: 5, rams: 1 })).pips, 3)
  assert.equal(rate('lockdown-gate', at({ foes: 5 })).pips, 2)
  assert.equal(rate('forward-sally', at({ foes: 6 })).pips, 3)
  assert.equal(rate('forward-sally', at({ foes: 40 })).pips, 1)
  assert.equal(rate('forward-sally', at({ foes: 6, champion: true })).pips, 1)
  assert.equal(rate('focus-breachers', at({ foes: 6, champion: true })).pips, 3)
  assert.equal(rate('focus-breachers', at({ foes: 6, rams: 1 })).pips, 2)
  assert.equal(rate('focus-breachers', at({ foes: 6 })).pips, 1)
  for (const c of COMMANDS) assert.ok(rate(c.order, at({})).why)
}

{
  const man = (role: Man['role'], hp: number, arrived: boolean, cannon?: string): Man => ({ role, hp, arrived, post: { cannon } })
  const men = [man('archer', 9, true), man('archer', 0, true), man('archer', 9, false), man('guard', 9, true, 'a'), man('guard', 9, true), man('caster', 0, false)]
  const [bows, staffs, spears] = squadsOf(men)
  assert.deepEqual([bows.alive, bows.of, bows.doing], [2, 3, 'marching'])
  assert.deepEqual([staffs.alive, staffs.of, staffs.doing], [0, 1, 'fallen'])
  assert.deepEqual([spears.alive, spears.doing], [2, 'guns'])
  assert.deepEqual(inPlace('hold-ramparts', men), { there: 3, of: 4 })
  assert.deepEqual(inPlace('man-cannons', men), { there: 1, of: 1 }, 'a volley counts its gunners')
}

// ---- on the real raid ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const layout = starterBaseLayout('stone', 1)
const materials = new Map<string, THREE.Material>()
buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
  const m = (o as THREE.Mesh).material as THREE.Material | undefined
  if (m) materials.set(m.name, m)
})
const kit = createCityThemeKit({ faction: 'stone', seed: 1, textureSize: 64 })

function stand() {
  const d = new CityDefense({ faction: 'stone', layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit, cards: quiet })
  const commander = new Commander(d)
  const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 20) {
      d.update(1 / 20, frame)
      commander.update()
    }
  }
  return { d, commander, run }
}

{
  // cool-downs go by the raid's own time: a raid that stands still takes nothing off them
  const { d, commander, run } = stand()
  assert.equal(commander.view().order, 'hold-ramparts', 'the raid begins with one')
  assert.equal(commander.give('lockdown-gate'), null)
  assert.equal(d.walls.order, 'lockdown-gate')
  const wait = commander.give('lockdown-gate')
  assert.equal(wait, commandOf('lockdown-gate').cooldown, 'not twice')
  for (let i = 0; i < 100; i++) commander.update()
  assert.equal(commander.cooldowns.wait('lockdown-gate'), wait)
  run(2)
  assert.ok(Math.abs(commander.cooldowns.wait('lockdown-gate') - (wait! - 2)) < 0.11)
  // the shield wall brings timber, once: what the player takes away again stays away
  run(10)
  assert.ok(d.gate.braces.standing > 0, 'the doors are braced')
  assert.equal(d.brace(), true)
  run(8)
  assert.equal(d.gate.braces.standing, 0)
  // a sally opens the gate, whatever barred it
  d.brace()
  run(6)
  assert.equal(commander.give('forward-sally'), null)
  run(14)
  assert.equal(d.walls.space.gateOpen, 1)
  assert.ok(d.walls.abroad > 10, `${d.walls.abroad} outside: by the front gate, not round by the back`)
  const v = commander.view()
  assert.ok(v.there > 0 && v.there <= v.of && v.of === d.walls.garrison.living.length, `${v.there} of ${v.of}`)
  // the shield wall waits with its timber until all are in again
  assert.equal(commander.give('lockdown-gate'), null)
  run(1)
  assert.equal(d.gate.braces.standing, 0)
  run(25)
  assert.ok(d.gate.braces.standing > 0 && d.walls.abroad === 0)
  commander.dispose()
  d.dispose()
}

{
  // a volley: every crew finds its cannon loaded once, and once only
  const { d, commander, run } = stand()
  commander.give('man-cannons')
  run(20)
  const crewed = d.walls.cannons.list.filter((c) => typeof c.gunner === 'number')
  assert.ok(crewed.length > 5)
  for (const c of crewed) c.load = 4
  commander.update()
  run(0.05)
  assert.ok(crewed.every((c) => c.load > 3.8), 'the volley is over')
  run(10)
  for (const c of crewed) c.load = 4
  assert.equal(commander.give('man-cannons'), null)
  run(0.1)
  assert.ok(crewed.every((c) => c.load === 0 || c.since < 0.2), 'loaded where they stand, or fired already')
  for (const c of crewed) c.load = 4
  run(0.1)
  assert.ok(crewed.every((c) => c.load > 3.8), 'no second shell')
  // the player's cannon is not touched
  run(25)
  d.walls.cannons.take(crewed[0], 'player')
  crewed[0].load = 4
  assert.equal(commander.give('man-cannons'), null)
  commander.update()
  d.walls.cannons.list[0].since += 0.05 // (a tick of the raid's clock)
  commander.update()
  assert.equal(crewed[0].load, 4)
  commander.dispose()
  d.dispose()
}

{
  // the champion before the rams, and the rams again without it
  const { d, commander } = stand()
  const raider = (id: number, most: number): Raider => ({
    id, kind: 'ram', role: 'guard', post: null, breacher: true, x: 0, y: 0, z: 80, vx: 0, vy: 0, vz: 0, r: 1.5, yaw: 0, hp: most, most,
    slow: 0, drag: 0, stun: 0, burn: 0, wait: 9, since: 9, dead: 0, stride: 0, lane: 0, arrived: false,
  })
  const ram = raider(1, RAID.health.ram)
  const champion = raider(2, 1e6)
  assert.ok(isChampion(champion, RAID.health.ram) && !isChampion(ram, RAID.health.ram))
  d.raid.raiders.push(ram)
  commander.give('focus-breachers')
  assert.equal(ram.breacher, true, 'no champion: the rams')
  assert.deepEqual([commander.view().situation.champion, commander.view().situation.rams], [false, 1])
  d.raid.raiders.push(champion)
  commander.update()
  assert.deepEqual([ram.breacher, champion.breacher], [false, true])
  assert.deepEqual([commander.view().situation.champion, commander.view().situation.rams], [true, 1])
  champion.hp = 0
  commander.update()
  assert.equal(ram.breacher, true, 'it has fallen')
  champion.hp = 1
  commander.update()
  commander.give('hold-ramparts')
  assert.equal(ram.breacher, true, 'another order')
  // the count is from the standing order on
  d.raid.felled += 3
  assert.equal(commander.view().felled, 3)
  // an order given past the bar is seen too
  d.order('forward-sally')
  commander.update()
  assert.deepEqual([commander.view().order, commander.view().felled], ['forward-sally', 0])
  commander.dispose()
  d.dispose()
}

{
  // the plugin asks for a raid in the city only, and leaves no listener behind
  let listening = 0
  const page = globalThis as unknown as { window: unknown }
  page.window = { addEventListener: () => void listening++, removeEventListener: () => void listening-- }
  const asked: string[] = []
  const ctx = (mode: string): FeatureContext => ({ mode, hook: (name: string) => (asked.push(name), null) }) as unknown as FeatureContext
  assert.equal(plugin.id, 'siege-commander-orders')
  const off = plugin.mount!(ctx('menu'))
  plugin.update!(ctx('duel'), 0.016)
  assert.deepEqual(asked, [])
  plugin.update!(ctx('city'), 0.016)
  assert.deepEqual(asked, ['cityRaid'])
  assert.equal(listening, 1)
  if (off) off()
  assert.equal(listening, 0)
}

console.log('siege-commander-orders ok')
