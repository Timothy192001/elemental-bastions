// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/training-yard-drills/training-yard-drills.test.ts
// The lessons, the captain's place in all four yards, its springs, the walker with it in the way, and what a tick costs.
// `npm test` runs it through tests/training-yard-drills.vitest.ts; the running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { distanceToPolygon, starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { planCityDetails } from '../../bases/integration/city-details/plan.ts'
import { BaseWalker, INTERACT, Interactions, noInput } from '../../bases/walker/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import { GUARD } from '../../game/guard.ts'
import { HOLD, chargeNow } from '../../game/hold-charge.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { PROMPT as DUMMY } from '../duel-practice-dummy/place.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import { planYard } from '../open-starter-courtyard/yard-plan.ts'
import type { FeatureContext } from '../types.ts'
import { ARM, Captain, armAt } from './captain.ts'
import { CHAIN, Drill, FOOT, GAP, GOAL, PROMPT, SPOT, STAND, TIMING, ZONE, type Lesson, type Word } from './drill.ts'
import plugin from './register.ts'
import { Yard, yardShown } from './yard.ts'

let n = 0
const test = (name: string, run: () => void): void => {
  try {
    run()
    n++
  } catch (e) {
    console.error(`FAIL ${name}`)
    throw e
  }
}
const TICK = 1 / 60
let off: (() => void) | null = null
const listening = new Map<string, number>()
const styles: string[] = []

/** Steps a drill; what it said comes back. */
function go(d: Drill, seconds: number, each?: (d: Drill) => void, dt = TICK): Word[] {
  const said: Word[] = []
  for (let t = 0; t < seconds; t += dt) {
    each?.(d)
    d.update(dt)
    if (d.word) said.push(d.word)
  }
  return said
}
const tap = (d: Drill): void => {
  d.press()
  d.release()
}
/** One tap a blow, once the last one has landed. */
const rhythm = (d: Drill): void => {
  const { step, t } = d.combo
  if (d.lesson === 'combo' && (step < 0 || t > COMBOS[d.el][CHAIN[step]].hitAt)) tap(d)
}
/** Somebody who does it all well; `early`: how long before the blow the guard goes up (s). */
const good = (early: number) => (d: Drill): void => {
  if (d.lesson === 'combo') rhythm(d)
  else if (d.lesson === 'parry') {
    if (d.wind >= 0 && d.windLeft <= early) tap(d)
  } else if (d.lesson === 'charge') {
    if (d.hold.level >= 1) d.release()
    else if (d.hold.id === null) d.press()
  }
}
/** A drill brought to a lesson. */
function to(lesson: Lesson, f: (typeof FACTION_IDS)[number] = 'stone'): Drill {
  const d = new Drill(f)
  for (let i = 0; d.lesson !== lesson; i++) {
    assert.ok(i < 6000, `never got to ${lesson}`)
    good(0.1)(d)
    d.update(TICK)
  }
  d.drop()
  go(d, TIMING.brief + 0.05)
  return d
}

// ---- the lessons

test('done well it goes through all three lessons, for every faction and at every frame rate', () => {
  for (const f of FACTION_IDS) for (const hz of [30, 60, 120]) {
    const d = new Drill(f)
    const said = go(d, 45, good(0.1), 1 / hz)
    const times = (w: Word): number => said.filter((x) => x === w).length
    assert.deepEqual([times('combo'), times('parried') + times('perfect'), times('full')], [GOAL.combo, GOAL.parry, GOAL.charge], `${f} ${hz}: ${said}`)
    assert.ok(d.lesson === 'done' && d.over && said.length === 8, `${f} ${hz}: ${said}`)
  }
})

test('the chain is a match\'s opener, link and finisher, and the last blow is the hardest', () => {
  const d = to('combo')
  const steps: number[] = []
  const power: number[] = []
  go(d, 4, (x) => {
    rhythm(x)
    if (x.swing >= 0) steps.push(x.step)
    if (x.power) power.push(x.power)
  })
  assert.deepEqual(steps.slice(0, 3), [0, 1, 4])
  assert.ok(power[2] > power[0] && power[0] === power[1])
})

test('one tap is one blow, and a chain left lying says so once and does not count', () => {
  const d = to('combo')
  tap(d)
  let blows = 0
  const said = go(d, 3, (x) => { if (x.power) blows++ })
  assert.deepEqual([said, blows, d.count], [['dropped'], 1, 0])
  // held down, the button is still only one
  d.press()
  blows = 0
  go(d, 3, (x) => { if (x.power) blows++ })
  assert.equal(blows, 1)
})

test('a parry asks for the game\'s own moment', () => {
  const at = (early: number): Drill['met'] => {
    const d = to('parry')
    let met: Drill['met'] = null
    let sent = false
    go(d, 4, (x) => {
      if (x.met) met ??= x.met
      if (!sent && x.wind >= 0 && x.windLeft <= early + TICK) {
        sent = true
        x.press()
      }
    })
    return met
  }
  assert.equal(at(GUARD.parryWindow * 0.6), 'parried')
  assert.equal(at(GUARD.parryWindow + 0.1), 'blocked')
  assert.equal(at(-1), 'hit')
  const d = to('parry')
  assert.deepEqual([...new Set(go(d, 5, good(GUARD.perfectWindow * 0.5)))], ['perfect'])
  // a tap long before the blow leaves nobody guarded
  const e = to('parry')
  let sent = false
  assert.equal(go(e, 2.6, (x) => { if (!sent && x.wind > 0.2) sent = true, tap(x) })[0], 'hit')
})

test('a full hold counts, a short one does not, and a hand taken away throws nothing', () => {
  const d = to('charge', 'flame')
  d.press()
  go(d, HOLD.tap + HOLD.full * 0.5)
  d.release()
  assert.ok(d.threw && d.thrown > 0.4 && d.thrown < 0.6)
  assert.deepEqual([go(d, 1.5), d.count], [['short'], 0])
  d.press()
  go(d, HOLD.tap + HOLD.full + 0.2)
  d.release()
  assert.deepEqual([go(d, d.lead + 0.1), d.count], [['full'], 1])
  go(d, 1)
  d.threw = false
  d.press()
  go(d, 2)
  d.drop()
  assert.deepEqual([go(d, 2), d.threw, d.count], [[], false, 1])
})

test('no odd frame breaks it', () => {
  const d = new Drill('gale')
  for (const dt of [0, -1, NaN, 0.1, 2, 60, 60, 60]) {
    d.press()
    d.update(dt)
    d.release()
  }
  assert.ok(Number.isFinite(d.wind) && Number.isFinite(d.combo.t))
})

// ---- the place

test('it stands on open ground in every yard, clear of the ranks and of every other prompt', () => {
  for (const f of FACTION_IDS) {
    for (const seed of [1, 2, 3, 7, 19]) for (const s of starterBaseLayout(f, seed).solids) {
      assert.ok(distanceToPolygon(s.area, SPOT.x, SPOT.z) > FOOT + 1, `${f}: ${s.id}`)
      assert.ok(distanceToPolygon(s.area, STAND.x, STAND.z) > 0.9, `${f}: ${s.id}`)
    }
    const plan = planCityDetails(f)
    for (const w of planYard(plan, 1).waypoints) for (const p of [SPOT, STAND]) assert.ok(Math.hypot(w.x - p.x, w.z - p.z) > 1.8, `${f}: ${w.id}`)
    for (const p of [...plan.points, DUMMY]) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > PROMPT.range! + (p.range ?? INTERACT.range) + 1, `${f}: ${p.label}`)
  }
  assert.ok(Math.abs(SPOT.x) > 13 + FOOT, 'the middle of the yard stays open')
  assert.ok(GAP > FOOT + 0.35 && PROMPT.range! > GAP)
})

// ---- the captain

test('its arm draws back, and is down as the blow lands', () => {
  assert.equal(armAt(0), ARM.rest)
  assert.equal(armAt(0.7), ARM.back)
  assert.ok(Math.abs(armAt(1) - ARM.hit) < 1e-9)
})

test('it rocks when struck, comes to rest and never tips over; no lights, few pieces', () => {
  for (const f of FACTION_IDS) {
    const c = new Captain(f, { calm: false, light: false })
    for (let i = 0; i < 30; i++) {
      c.struck(2.2, true)
      c.parried(true)
      c.update(0.05, -1, false)
      assert.ok(Math.abs(c.info().lean) <= 0.5 && c.info().arm >= ARM.back)
    }
    assert.ok(c.info().bits > 0)
    for (let i = 0; i < 200; i++) c.update(0.05, -1, false)
    const at = c.info()
    assert.ok(Math.abs(at.lean) < 0.01 && Math.abs(at.arm - ARM.rest) < 0.01 && at.bits === 0, JSON.stringify(at))
    let lights = 0
    let pieces = 0
    let triangles = 0
    c.group.traverse((o) => {
      if ((o as THREE.Light).isLight) lights++
      const m = o as THREE.Mesh
      if (m.isMesh || (o as THREE.Points).isPoints) pieces++
      if (m.isMesh) triangles += (m.geometry.index ?? m.geometry.attributes.position).count / 3
    })
    assert.deepEqual([lights, pieces], [0, 6])
    assert.ok(triangles < 8000, String(triangles))
    c.dispose()
  }
})

// ---- the yard

const scene = (view = ''): THREE.Scene => {
  const s = new THREE.Scene()
  for (const name of ['outpost', 'city', 'defend']) {
    const g = new THREE.Group()
    g.name = name
    g.visible = name === view
    s.add(g)
  }
  return s
}

test('only the starter base has it', () => {
  assert.deepEqual([yardShown(null), yardShown(new THREE.Scene()), yardShown(scene()), yardShown(scene('city')), yardShown(scene('defend'))], [null, null, true, false, false])
})

test('the walker finds it, stands to it in a drill, and forgets it with the yard', () => {
  const now = (): unknown[] => [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, BaseHero.prototype.update, BaseHero.prototype.dispose]
  // (a hero's body needs its files: this one has none)
  const was = BaseHero.prototype.update
  BaseHero.prototype.update = () => {}
  const before = now()
  let used = 0
  let gone = 0
  let drilled = 0
  const yard = new Yard({ here: () => true, reduceMotion: () => false, phone: () => false, use: () => void used++, gone: () => void gone++, drill: (dt) => (drilled += dt, dt) })
  const stage = scene()
  const root = new THREE.Group()
  stage.add(root)
  const hero = Object.assign(Object.create(BaseHero.prototype), { root, look: heroLook('gale', undefined), state: {} }) as BaseHero
  const walker = new BaseWalker({ colliders: [], points: [{ zoneId: 'other', label: 'Other', x: 0, z: 0 }], onInteract: () => {}, spawn: { x: STAND.x - 5, z: STAND.z, yaw: STAND.yaw } })
  const run = (seconds: number, input = noInput()): void => {
    for (let t = 0; t < seconds; t += TICK) {
      walker.update(TICK, input)
      hero.update(TICK)
    }
  }
  run(0.1)
  assert.ok(yard.faction === 'gale' && yard.captain?.group.parent === stage && yard.captain.group.visible)
  walker.setColliders([])
  run(3, { ...noInput(), moveY: 1, sprint: true })
  const far = Math.hypot(walker.state.x - SPOT.x, walker.state.z - SPOT.z)
  assert.ok(far > FOOT && far < 1.6, `stopped at ${far}`)
  assert.equal(walker.prompt?.label, PROMPT.label)
  assert.equal(walker.interactions['points'].length, 2)
  assert.ok(walker.interactions.tap() && used === 1)
  // in a drill nothing the hands do moves them, and the same prompt ends it
  yard.drill(true)
  run(2, { ...noInput(), moveX: 1, moveY: -1 })
  assert.ok(Math.hypot(walker.state.x - STAND.x, walker.state.z - STAND.z) < 0.05 && drilled > 1.9)
  assert.equal(walker.prompt?.label, 'End practice')
  yard.drill(false)
  run(0.05)
  assert.equal(walker.prompt?.label, PROMPT.label)
  // the Giant City has none of it; back in the yard it is there again
  stage.getObjectByName('city')!.visible = true
  run(0.05)
  assert.deepEqual([yard.captain!.group.visible, walker['shapes'].length, walker.interactions['points'].length, gone], [false, 0, 1, 1])
  stage.getObjectByName('city')!.visible = false
  run(0.05)
  assert.deepEqual([yard.captain!.group.visible, walker['shapes'].length, walker.interactions['points'].length], [true, 1, 2])
  yard.leave()
  assert.deepEqual([yard.captain, walker['shapes'].length, walker.interactions['points'].map((p) => p.zoneId).includes(ZONE)], [null, 0, false])
  yard.dispose()
  assert.ok(now().every((f, i) => f === before[i]), 'all is put back')
  BaseHero.prototype.update = was
})

// ---- what a tick costs

test('the hero\'s motion graph and a whole drill beside it stay under 6,000 bytes a tick', () => {
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const hero = new TestHero(fighter('fire'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(0)
  delete (rig as Partial<typeof rig>).update
  const captain = new Captain('flame', { calm: false, light: false })
  let d = new Drill('flame')
  const play = good(0.1)
  // the plugin's own frame, without a page to write on
  const practice = Object.assign(Object.create(Object.getPrototypeOf(plugin.now ?? mounted())), {
    drill: d, page: { show() {} }, sound: { heard() {} }, yard: { captain }, stop: 0,
  }) as { drill: Drill; step(dt: number, s: CaptainState): number }
  const run = (): void => {
    for (let i = 0; i < 480; i++) {
      if (d.over) practice.drill = d = new Drill('flame')
      play(d)
      practice.step(TICK, hero.state)
      input.guard = hero.state.blocking
      rig.graph.update(TICK, input, place)
    }
  }
  for (let i = 0; i < 40; i++) run()
  const kept: number[] = []
  for (let k = 0; k < 15; k++) {
    const heap = node.memoryUsage().heapUsed
    run()
    kept.push((node.memoryUsage().heapUsed - heap) / 480)
  }
  const bytes = kept.sort((a, b) => a - b)[7]
  assert.ok(bytes > 0 && bytes < 6000, `${bytes} bytes a tick`)
  assert.ok(chargeNow.wall.throws > 0, 'the charge is shown as every other')
  console.log(`training yard: motion graph with a drill ${bytes.toFixed(0)} bytes a tick (limit 6,000)`)
  captain.dispose()
  unmount()
})

// ---- the plugin

function mounted(): object {
  const w = globalThis as unknown as Record<string, unknown>
  w.addEventListener = (t: string) => void listening.set(t, (listening.get(t) ?? 0) + 1)
  w.removeEventListener = (t: string) => void listening.set(t, (listening.get(t) ?? 0) - 1)
  w.document = {
    createElement: () => ({ id: '', textContent: '', remove(this: { id: string }) { styles.splice(styles.indexOf(this.id), 1) } }),
    head: { append: (e: { id: string }) => void styles.push(e.id) },
    querySelector: () => null,
  }
  off = plugin.mount!({ mode: 'city', hook: () => null } as unknown as FeatureContext) as () => void
  return plugin.now!
}
function unmount(): void {
  off?.()
  off = null
}

test('the plugin takes everything away again', () => {
  assert.equal(plugin.id, 'training-yard-drills')
  mounted()
  const ctx = { mode: 'city', hook: () => null } as unknown as FeatureContext
  assert.deepEqual(styles, ['ebyd-css'])
  plugin.update!(ctx, TICK)
  for (const m of ['city', 'base', 'menu', 'duel']) plugin.onModeChange!(ctx, m)
  unmount()
  assert.deepEqual([styles.length, [...listening.values()].every((v) => v === 0), plugin.now], [0, true, null])
})

console.log(`training yard drills: ${n} checks passed`)
