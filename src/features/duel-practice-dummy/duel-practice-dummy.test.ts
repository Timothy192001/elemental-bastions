// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/duel-practice-dummy/duel-practice-dummy.test.ts
// The bout's rules, the personal bests, the dummy's place in all four cities, its springs, and the city's walker with it in
// the way. The running game is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { distanceToPolygon, starterBaseLayout } from '../../bases/layout/index.ts'
import { BaseHero, heroLook } from '../../bases/hero/index.ts'
import { BaseWalker, Interactions, noInput } from '../../bases/walker/index.ts'
import type { FeatureContext } from '../types.ts'
import { CityDummy, viewOf } from './city.ts'
import { Dummy } from './dummy.ts'
import { FOOT, GAP, PROMPT, SOLID, SPOT, STAND, ZONE, boutShot } from './place.ts'
import { RECORDS_KEY, RecordBook, normalizeRecords, type Store } from './records.ts'
import plugin from './register.ts'
import { Bout, NOTE, POWER, ROUND, type Blow, type Result } from './rules.ts'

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
const shelf = (): Store & { all: Map<string, string> } => {
  const all = new Map<string, string>()
  return { all, getItem: (k) => all.get(k) ?? null, setItem: (k, v) => void all.set(k, v) }
}

const TICK = 1 / 60
/** Steps a bout and collects what lands. */
function go(b: Bout, seconds: number, each?: (b: Bout) => void): { blows: Blow[]; over: Result[] } {
  const out = { blows: [] as Blow[], over: [] as Result[] }
  for (let t = 0; t < seconds; t += TICK) {
    each?.(b)
    b.step(TICK)
    for (const e of b.events) {
      if (e.kind === 'blow') out.blows.push(e)
      else if (e.kind === 'over') out.over.push(e.result)
    }
  }
  return out
}

// ---- the bout

test('a round begins with the first blow, lasts its time, and says what it was worth', () => {
  for (const f of FACTION_IDS) {
    const b = new Bout(f)
    go(b, 3)
    assert.deepEqual([b.phase, b.left, b.live], ['ready', ROUND.seconds, 0])
    b.strike()
    const { blows, over } = go(b, ROUND.seconds + 0.1, (x) => { if (x.phase !== 'done') x.held = true })
    assert.equal(over.length, 1, f)
    const sum = blows.reduce((s, e) => s + e.damage, 0)
    assert.equal(over[0].dps, Math.round(sum / ROUND.seconds), f)
    assert.equal(over[0].hit, Math.max(...blows.map((e) => e.damage)))
    assert.ok(over[0].combo > 5 && over[0].combo <= blows.length, `${f} ${over[0].combo}`)
    assert.ok(over[0].dps > 10 && over[0].dps < 120, `${f} ${over[0].dps}`)
    assert.ok(blows.some((e) => e.finisher))
  }
})

test('the live number is that of the last seconds, and falls off when nothing lands', () => {
  const b = new Bout('stone')
  b.held = true
  go(b, 6)
  const busy = b.live
  assert.ok(busy > 10, String(busy))
  b.held = false
  go(b, ROUND.window + 1)
  assert.equal(b.live, 0)
  assert.equal(b.row, 0)
  assert.ok(b.count.best > 0 && b.total > 0)
})

test('a button that stays down begins no second round, a new press does and starts from nothing', () => {
  const b = new Bout('flame')
  b.held = true
  while (b.phase !== 'done') b.step(TICK)
  const { total } = b
  go(b, 3)
  assert.deepEqual([b.phase, b.total], ['done', total])
  b.strike()
  go(b, 0.05)
  assert.deepEqual([b.phase, b.total, b.top, b.reactions, b.count.best], ['run', 0, 0, 0, 0])
  assert.ok(b.left > ROUND.seconds - 0.1)
})

test('right after a round a press does nothing', () => {
  const b = new Bout('gale')
  b.held = true
  while (b.phase !== 'done') b.step(TICK)
  b.strike()
  b.burst()
  go(b, ROUND.rest)
  assert.equal(b.phase, 'done')
})

/** Lands one blow or Burst of an element. */
function land(b: Bout, f: FactionId, burst = false): Blow {
  b.wrap = f
  if (burst) b.burst()
  else b.strike()
  for (let t = 0; t < 6; t += TICK) {
    b.step(TICK)
    const e = b.events.find((x) => x.kind === 'blow')
    if (e) return e as Blow
  }
  throw new Error('nothing landed')
}

test('elements lie on the dummy and set each other off, as in a duel', () => {
  const pair = (first: FactionId, then: FactionId, burst = false): Blow => {
    const b = new Bout('stone')
    assert.equal(land(b, first).reaction, null)
    return land(b, then, burst)
  }
  assert.equal(pair('tide', 'tide', true).reaction, 'freeze')
  assert.equal(pair('flame', 'flame').reaction, null)
  const seen = new Set<string>()
  for (const a of FACTION_IDS) for (const z of FACTION_IDS) if (a !== z) {
    const { reaction } = pair(a, z)
    // (Gale leaves nothing, and fire does nothing to dust: the duel's rules)
    if (a !== 'gale' && `${a}${z}` !== 'stoneflame') assert.ok(reaction, `${a} then ${z}`)
    if (reaction) {
      seen.add(reaction)
      assert.ok(NOTE[reaction].length > 5)
    }
  }
  assert.ok(seen.size >= 6, [...seen].join())
})

test('ice holds it fast; a blow of Stone shatters it, for more than a blow is worth', () => {
  const b = new Bout('tide')
  land(b, 'tide')
  assert.equal(land(b, 'tide', true).reaction, 'freeze')
  assert.equal(b.frozen, true)
  const hit = land(b, 'stone')
  assert.equal(hit.reaction, 'shatter')
  assert.ok(hit.damage > POWER.blow)
  const all = go(b, 6).blows
  assert.equal(all.length, 0)
  assert.equal(b.frozen, false)
})

test('a Burst waits for its cool-down', () => {
  const b = new Bout('flame')
  const at: number[] = []
  let t = 0
  go(b, 12, (x) => {
    x.burst()
    t += TICK
    if (x.events.some((e) => e.kind === 'blow')) at.push(t)
  })
  assert.ok(at.length >= 3)
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= POWER.cooldown - 0.05, String(at[i] - at[i - 1]))
})

test('mixing elements beats hammering one: the point of the exercise', () => {
  for (const f of FACTION_IDS) {
    const plain = new Bout(f)
    const { over: [a] } = go(plain, ROUND.seconds + 0.5, (x) => { if (x.phase !== 'done') x.held = true })
    const mixed = new Bout(f)
    let i = 0
    const { over: [z] } = go(mixed, ROUND.seconds + 0.5, (x) => {
      if (x.phase === 'done') return
      x.held = true
      if (x.cool === 0) x.burst()
      if (x.events.some((e) => e.kind === 'blow')) x.wrap = FACTION_IDS[++i % 4]
    })
    assert.ok(z.dps > a.dps * 1.15, `${f}: ${z.dps} against ${a.dps}`)
    assert.ok(z.reactions > 3 && a.reactions === 0)
  }
})

test('no slow frame breaks it', () => {
  const b = new Bout('gale')
  for (const dt of [0, -1, NaN, 0.1, 2, 60]) {
    b.held = true
    b.step(dt)
  }
  assert.ok(Number.isFinite(b.total) && Number.isFinite(b.live))
})

// ---- the records

const RESULT: Result = { dps: 40, combo: 21, hit: 88, reactions: 3 }

test('each faction keeps its own bests, only better ones, across a reload', () => {
  const store = shelf()
  const book = new RecordBook(store)
  assert.deepEqual(book.settle('flame', RESULT), ['dps', 'combo', 'hit'])
  assert.deepEqual(book.settle('flame', RESULT), [])
  assert.deepEqual(book.settle('flame', { ...RESULT, dps: 39, combo: 22 }), ['combo'])
  assert.deepEqual(new RecordBook(store).best('flame'), { dps: 40, combo: 22, hit: 88 })
  assert.deepEqual(new RecordBook(store).best('tide'), { dps: 0, combo: 0, hit: 0 })
})

test('nothing stored is trusted, and private mode still keeps them for the visit', () => {
  assert.deepEqual(normalizeRecords({ best: { gale: { dps: -4, combo: '9', hit: Infinity }, moon: {} } }).gale, { dps: 0, combo: 0, hit: 0 })
  assert.deepEqual(normalizeRecords([1]).stone, { dps: 0, combo: 0, hit: 0 })
  const store = shelf()
  store.setItem(RECORDS_KEY, '{broken')
  assert.deepEqual(new RecordBook(store).settle('stone', RESULT).length, 3)
  const boom = (): never => { throw new Error('private') }
  for (const shut of [null, { getItem: boom, setItem: boom }]) {
    const book = new RecordBook(shut)
    book.settle('tide', RESULT)
    assert.equal(book.best('tide').hit, 88)
  }
})

// ---- the place

test('it stands on open ground in every faction\'s yard, clear of every other prompt', () => {
  for (const f of FACTION_IDS) {
    for (const seed of [1, 2, 3, 7, 19]) for (const s of starterBaseLayout(f, seed).solids) {
      const d = distanceToPolygon(s.area, SPOT.x, SPOT.z)
      assert.ok(d > FOOT + 1, `${f}: ${s.id} ${d}`)
    }
  }
})

test('the fighter stands before it, out of its foot, within reach of the prompt', () => {
  assert.ok(Math.abs(Math.hypot(STAND.x - SPOT.x, STAND.z - SPOT.z) - GAP) < 1e-9 && GAP > FOOT + 0.35)
  assert.ok(PROMPT.range! > GAP)
  // both face each other
  assert.ok(Math.abs(Math.sin(STAND.yaw) + Math.sin(SPOT.yaw)) < 1e-9)
  for (const up of [true, false]) assert.ok(boutShot(up).from[1] > 1.5)
})

// ---- the dummy

test('it rocks when struck, comes to rest, never tips over, and drops its marks', () => {
  for (const f of FACTION_IDS) {
    const d = new Dummy(f, { calm: false, light: false })
    const b: Blow = { kind: 'blow', damage: 50, of: f, burst: true, finisher: false, foot: false, reaction: 'steam', stop: 0 }
    for (let i = 0; i < 30; i++) {
      d.struck(b)
      d.update(0.05, 'soaked', false)
      assert.ok(Math.abs(d.info().lean) <= 0.7 && Number.isFinite(d.info().turn))
    }
    assert.ok(d.info().bits > 0)
    d.update(0.05, 'chilled', true)
    assert.equal(d.info().shell, true)
    for (let i = 0; i < 200; i++) d.update(0.05, null, false)
    const at = d.info()
    assert.ok(Math.abs(at.lean) < 0.01 && Math.abs(at.turn) < 0.01 && at.bits === 0 && !at.shell, JSON.stringify(at))
    let lights = 0
    let meshes = 0
    d.group.traverse((o) => {
      if ((o as THREE.Light).isLight) lights++
      if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) meshes++
    })
    assert.deepEqual([lights, meshes], [0, 6])
    d.dispose()
  }
})

// ---- the city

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

test('a city is told from a wardrobe', () => {
  assert.deepEqual([viewOf(null), viewOf(new THREE.Scene()), viewOf(scene()), viewOf(scene('city')), viewOf(scene('defend'))], [null, null, 'outpost', 'city', 'defend'])
})

test('the city\'s walker finds it, stands to it in a bout, and forgets it afterwards', () => {
  const before = [BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, BaseHero.prototype.update, BaseHero.prototype.dispose]
  // (a hero's body needs its files: this one has none)
  const was = BaseHero.prototype.update
  BaseHero.prototype.update = () => {}
  let asked = 0
  let here = true
  let fought = 0
  const city = new CityDummy({ here: () => here, reduceMotion: () => false, phone: () => false, shadows: () => true, ask: () => void asked++, fight: (dt) => (fought += dt, dt) })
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
  assert.equal(city.faction, 'gale')
  assert.ok(city.dummy && city.dummy.group.parent === stage)
  // it is solid
  walker.setColliders([])
  run(3, { ...noInput(), moveY: 1, sprint: true })
  const far = Math.hypot(walker.state.x - SPOT.x, walker.state.z - SPOT.z)
  assert.ok(far > FOOT && far < 1.6, `stopped at ${far}`)
  // it is offered, with the city's own prompts still there
  assert.equal(walker.prompt?.zoneId, ZONE)
  assert.equal(walker.interactions['points'].length, 2)
  assert.equal(walker.interactions.tap(), true)
  assert.equal(asked, 1)
  // in a bout nothing the hands do moves them
  city.fight(true)
  run(TICK)
  assert.ok(walker.state.speed > 0.6, 'the step that ends an emote')
  run(2, { ...noInput(), moveX: 1, moveY: -1 })
  assert.ok(Math.hypot(walker.state.x - STAND.x, walker.state.z - STAND.z) < 0.05)
  assert.equal(walker.state.speed, 0)
  assert.ok(fought > 1.9)
  city.fight(false)
  // away in the defended yard, back after it
  stage.getObjectByName('defend')!.visible = true
  run(0.05)
  assert.equal(city.dummy!.group.visible, false)
  here = false
  city.leave()
  assert.equal(city.dummy, null)
  assert.deepEqual(walker.interactions['points'].map((p) => p.zoneId), ['other'])
  assert.equal(walker['shapes'].length, 0)
  city.dispose()
  BaseHero.prototype.update = was
  assert.deepEqual([BaseWalker.prototype.update, BaseWalker.prototype.setColliders, Interactions.prototype.setPoints, Interactions.prototype.tap, BaseHero.prototype.update, BaseHero.prototype.dispose].map((f, i) => f === before[i]), Array(6).fill(true))
  assert.equal(SOLID.points.length, 8)
})

test('the plugin takes everything away again', () => {
  const calls: string[] = []
  const w = globalThis as unknown as Record<string, unknown>
  const listening = new Map<string, number>()
  const styles: string[] = []
  w.addEventListener = (t: string) => void listening.set(t, (listening.get(t) ?? 0) + 1)
  w.removeEventListener = (t: string) => void listening.set(t, (listening.get(t) ?? 0) - 1)
  w.document = {
    createElement: () => ({ id: '', textContent: '', remove(this: { id: string }) { styles.splice(styles.indexOf(this.id), 1) } }),
    head: { append: (e: { id: string }) => void styles.push(e.id) },
    querySelector: () => null,
  }
  const ctx = { mode: 'city', hook: (name: string) => void calls.push(name) } as unknown as FeatureContext
  assert.equal(plugin.id, 'duel-practice-dummy')
  const off = plugin.mount!(ctx) as () => void
  assert.deepEqual(styles, ['ebpd-css'])
  plugin.update!(ctx, TICK)
  for (const m of ['city', 'base', 'menu', 'duel']) plugin.onModeChange!(ctx, m)
  off()
  assert.deepEqual([styles.length, [...listening.values()].every((v) => v === 0), calls.length, plugin.running], [0, true, 0, null])
})

console.log(`practice dummy: ${n} checks passed`)
