// Everybody who commands or draws the raid's army, on one raid together, as they run in the game: the army's switch, the
// command bar's hand, the formations, the marks of an order, and the champion. What a frame of all of them leaves for the
// garbage collector, that nobody does another's work again, and that a raid under them is still a raid.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/war-gate-army-orders/one-raid.test.ts
import assert from 'node:assert/strict'
import { OrderShow } from '../army-march-orders-vfx/show.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { SiegeChampions } from '../siege-champion-bosses/works.ts'
import { Commander } from '../siege-commander-orders/commander.ts'
import { RaidFormations } from '../squad-formations/raid.ts'
import { layWaves } from '../war-gate-tactics/raid.ts'
import { Army } from './army.ts'
import { leaveByGate } from './raid-watch.ts'

/** Bytes a frame of all five, in the middle of a fight. It was 48,600 (charge) and 8,000 (hold) before they were put
 *  together, and is about 2,500 and 800 now. */
const BUDGET = { charge: 6000, hold: 3000 } as const
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const DT = 1 / 20

fakePage()
layWaves()

for (const stance of ['charge', 'hold'] as const) {
  const { defense: d, frame } = fakeCity('stone')
  // (no page: a champion's plate would want a canvas)
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const champions = new SiegeChampions(d)
  page.document = document
  const horn = { sounded: 0, sound: () => true, hush: () => undefined, dispose: () => undefined }
  const show = new OrderShow(d, { volumes: () => ({}) as never, muted: () => false, still: () => false }, horn)
  const commander = new Commander(d)
  const formations = new RaidFormations(d)
  const army = new Army(d)
  /** (in the order the registry runs them: by their folders' names) */
  const all = (dt: number): void => {
    show.update(dt)
    commander.update()
    formations.update(dt)
    formations.lead(() => undefined)
    army.update(dt)
  }
  let leaders = 0
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      frame(DT, false)
      all(DT)
      leaders = Math.max(leaders, d.raid.raiders.filter((r) => r.hp > 0 && r.most >= 1e6).length)
    }
  }
  const { garrison } = d.walls
  d.raid.sound()
  run(2)
  while (d.raid.phase === 'wave') {
    for (const r of d.raid.living) d.raid.hurt(r.id, { damage: 1e5 })
    run(0.25)
  }

  // the gate is barred: they wait behind it, held back once a tick, and go out by the front
  if (stance === 'charge') {
    // (from Hold & Fire, and on the other bar: the switch used to shut the gate on this sally, and nobody ever went out)
    d.order('man-cannons')
    run(10)
    assert.equal(army.stance, 'hold')
    d.brace()
    run(6)
    assert.ok(d.gate.braces.standing > 0)
    assert.equal(commander.give('forward-sally'), null)
    assert.equal(leaveByGate(d), false)
    const held = garrison.soldiers.find((s) => s.post && !s.post.up)!
    const way = [{ x: 0, z: 0 }]
    held.path = way as typeof held.path
    assert.equal(leaveByGate(d), false)
    assert.equal(held.path, way, 'not a second time in the same tick')
    run(0.1)
    assert.notEqual(held.path, way, 'but in the next')
  } else assert.equal(commander.give('man-cannons'), null)
  run(16)
  assert.equal(army.stance, stance, 'the switch shows what the bar gave')
  if (stance === 'charge') assert.ok(army.facts.out >= 14, `${army.facts.out} are out`)

  d.raid.sound()
  run(13)
  assert.ok(champions.proxy && leaders === 1, `${leaders} champions at once`)
  assert.ok(garrison.living.length > 12 && d.raid.living.length > 6, 'in the middle of a fight')
  assert.ok(army.facts.men === garrison.living.length && army.facts.foes === d.raid.living.length)
  if (stance === 'charge') {
    const out = garrison.living.filter((s) => s.z > army.gate && !d.walls.space.isUp(s.y))
    const nearest = Math.min(...d.raid.living.flatMap((f) => out.map((s) => Math.hypot(f.x - s.x, f.z - s.z))))
    assert.ok(Math.abs(army.facts.nearest - nearest) < 1e-9)
  }
  commander.give(d.walls.order === 'forward-sally' ? 'forward-sally' : 'man-cannons')
  run(1)

  if (gc && node) {
    // the raid itself is held, and its clock goes on: only these five are measured
    const { list } = d.walls.cannons
    const look = (champions as unknown as { look(): unknown }).look.bind(champions)
    const one = (): void => {
      for (const c of list) c.since += 1e-7
      all(1e-6)
      look()
    }
    for (let i = 0; i < 2000; i++) one()
    let bytes = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const was = node.memoryUsage().heapUsed
      for (let i = 0; i < 500; i++) one()
      const now = (node.memoryUsage().heapUsed - was) / 500
      if (now >= 0) bytes = Math.min(bytes, now)
    }
    console.log(`${stance}: ${bytes.toFixed(0)} bytes a frame (limit ${BUDGET[stance]})`)
    assert.ok(bytes < BUDGET[stance], `${stance}: ${bytes.toFixed(0)} bytes a frame`)
  }
  show.dispose()
  commander.dispose()
  formations.dispose()
  champions.dispose()
  d.dispose()
}

console.log('one raid: ok')
