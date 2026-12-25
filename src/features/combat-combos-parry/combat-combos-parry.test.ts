// The three-blow chain, the counter, the strokes and the wiring. Run with
//   node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-combos-parry/combat-combos-parry.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { COMBOS, COMBO_LAST, COMBO_TUNING, cancelCombo, makeCombo, stepCombo } from '../../game/combo.ts'
import { CLASSES, type ClassId } from '../../game/classes.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { lightsDone } from '../../game/heavy.ts'
import { Input } from '../../game/input.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { StrikeVisuals, type StrikeBlow } from '../../game/strike-visuals.ts'
import { TACTICAL } from '../../game/combat/tactical-combat.ts'
import type { FeatureContext } from '../types.ts'
import { CHAIN, COUNTER, ChainDirector, beatOf, type Striker } from './chain.ts'
import { BEATS, KIND, LOOKS, showBlow, showDeflect, type Strokes } from './looks.ts'
import plugin, { MODES } from './register.ts'
import { POOL, StrokeMesh } from './strokes.ts'

const { process } = globalThis as unknown as { process: { argv: string[]; memoryUsage(): { heapUsed: number } } }
const ELEMENTS: ElementId[] = ['fire', 'water', 'earth', 'air']
const make = (el: ElementId, cls: ClassId = 'samurai') => ({ id: 1, role: 'player', alive: true, faction: el, cls, parries: 0, combo: makeCombo(), x: 0, z: 0, yaw: 0, mv: { y: 0 } })
/** one tick as the game has it: ours, then its own */
const tick = (d: ChainDirector, f: Striker, press: boolean, dt: number, heavy = false): void => {
  d.before(f, heavy, dt)
  stepCombo(f.combo, COMBOS[f.faction], press, dt / CLASSES[f.cls].period)
}
/** `s` seconds with `press` telling when Punch is down: the blows that began and connected */
function fight(d: ChainDirector, f: Striker, s: number, dt: number, press: (t: number) => boolean): { began: number[]; hit: number[]; at: number[] } {
  const out = { began: [] as number[], hit: [] as number[], at: [] as number[] }
  for (let t = 0; t < s; t += dt) {
    tick(d, f, press(t), dt)
    if (f.combo.started >= 0) {
      out.began.push(f.combo.started)
      out.at.push(t)
    }
    if (f.combo.connected >= 0) out.hit.push(f.combo.connected)
  }
  return out
}

// ---- three blows, the third the finisher: held or tapped, each element, class and frame rate ----
for (const el of ELEMENTS) for (const cls of Object.keys(CLASSES) as ClassId[]) for (const hz of [30, 60, 120]) {
  const what = `${el} ${cls} ${hz} Hz`
  const held = fight(new ChainDirector(), make(el, cls), 5, 1 / hz, () => true)
  assert.deepEqual(held.began.slice(0, 6), [0, 1, COMBO_LAST, 0, 1, COMBO_LAST], what)
  assert.deepEqual(held.hit.slice(0, 6), [0, 1, COMBO_LAST, 0, 1, COMBO_LAST], `${what}: each lands once`)
  // no blow waits longer than the one before it lasts
  const hits = COMBOS[el]
  assert.ok(Math.abs(held.at[2] - held.at[1] - hits[1].dur * CLASSES[cls].period) < 1.6 / hz, `${what}: the finisher follows at once`)
  // tapped after each blow is over
  const f = make(el, cls)
  const d = new ChainDirector()
  const began: number[] = []
  for (let n = 0, idle = 0; n < 3; ) {
    idle = f.combo.step < 0 ? idle + 1 / hz : 0
    tick(d, f, n === 0 || idle > 0.15, 1 / hz)
    if (f.combo.started >= 0) began.push(f.combo.started), n++
  }
  assert.deepEqual(began, [0, 1, COMBO_LAST], `${what}, tapped`)
}
assert.deepEqual([0, 1, 2, 3, 4].map(beatOf), [1, 2, 2, 2, 3])

// a chain left alone starts again from the top
{
  const f = make('fire')
  const d = new ChainDirector()
  const wait = COMBOS.fire[0].dur + COMBOS.fire[1].dur + COMBO_TUNING.grace + 0.2
  const { began } = fight(d, f, wait + 0.2, 1 / 60, (t) => t < 0.45 || t > wait)
  assert.deepEqual(began, [0, 1, 0])
}

// ---- as strong as before, near enough: the harm of the chain in the time it takes ----
// (Trial 2 counts every blow whole. Elsewhere the game marks down a third light in a row and all that follow, the finisher
// among them: tactical-combat.ts. So a first chain gives more than the first five blows did, and mashing on gives less.)
for (const el of ELEMENTS) {
  const rate = (steps: readonly number[], chains: number, marked: boolean): number => {
    let [harm, time, n] = [0, 0, 0]
    for (let c = 0; c < chains; c++) for (const s of steps) {
      const k = TACTICAL.flow.spamDamage[Math.max(0, Math.min(3, ++n - TACTICAL.flow.spamFrom + 1))]
      harm += COMBOS[el][s].damage * (marked ? k : 1)
      time += COMBOS[el][s].dur + (s === COMBO_LAST ? COMBO_TUNING.finisherRecover : 0)
    }
    return harm / time
  }
  const three = [0, 1, COMBO_LAST]
  const five = [0, 1, 2, 3, 4]
  const whole = rate(three, 1, false) / rate(five, 1, false)
  const first = rate(three, 1, true) / rate(five, 1, true)
  const on = rate(three, 10, true) / rate(five, 6, true)
  if (process.argv.includes('-v')) console.log(el, [whole, first, on].map((k) => k.toFixed(2)).join(' '))
  assert.ok(whole > 0.9 && whole < 1.02, `${el}: ${whole}`)
  assert.ok(first > 1 && first < 1.25, `${el}: ${first}`)
  assert.ok(on > 0.9 && on < 1.05, `${el}: ${on}`)
}

// ---- a heavy still counts the lights as the game does ----
for (const parried of [false, true]) {
  const f = make('earth')
  const d = new ChainDirector()
  tick(d, f, true, 1 / 60)
  while (f.combo.step === 0 || (f.combo.step < 0 && f.combo.last === 0)) tick(d, f, true, 1 / 60)
  while (f.combo.step >= 0) tick(d, f, false, 1 / 60)
  if (parried) f.parries++
  tick(d, f, false, 1 / 60)
  d.before(f, true, 1 / 60)
  assert.equal(lightsDone(f.combo.step, f.combo.t, 0, f.combo.graceT, f.combo.last), 2, 'two lights, then Heavy: the Breaker')
}
{
  const f = make('earth')
  const d = new ChainDirector()
  tick(d, f, false, 1 / 60)
  f.parries++
  tick(d, f, false, 1 / 60)
  assert.ok(f.combo.graceT > 0)
  d.before(f, true, 1 / 60)
  assert.equal(lightsDone(-1, 0, 0, f.combo.graceT, f.combo.last), 0, 'a parry, then Heavy: a plain one')
  assert.equal(f.combo.lead, 0)
}

// ---- the counter: sooner, and the finisher after it ----
for (const el of ELEMENTS) for (const hz of [30, 60, 120]) {
  const f = make(el)
  const d = new ChainDirector()
  tick(d, f, false, 1 / hz)
  f.parries++
  const { began, hit } = fight(d, f, 1.6, 1 / hz, (t) => t > 0.5)
  assert.deepEqual(began.slice(0, 2), [1, COMBO_LAST], `${el} ${hz} Hz`)
  assert.deepEqual(hit.slice(0, 2), [1, COMBO_LAST])
  assert.equal(d.made.counters, 1, 'one parry, one counter')
  for (const h of COMBOS[el]) assert.ok(h.hitAt > COUNTER.lead * 2, 'a counter is still seen coming')
}
{
  // it lands sooner by its lead
  const lands = (parry: boolean): number => {
    const f = make('water')
    const d = new ChainDirector()
    tick(d, f, false, 1 / 240)
    if (parry) f.parries++
    else Object.assign(f.combo, { last: 0, graceT: 0.3 })
    for (let t = 0; t < 1; t += 1 / 240) {
      tick(d, f, true, 1 / 240)
      if (f.combo.connected === 1) return t
    }
    return NaN
  }
  assert.ok(Math.abs(lands(false) - lands(true) - COUNTER.lead) < 0.01)
  // left unused it closes, and leaves nothing behind
  const f = make('fire')
  const d = new ChainDirector()
  tick(d, f, false, 1 / 60)
  f.parries++
  fight(d, f, COUNTER.window + 0.1, 1 / 60, () => false)
  assert.equal(d.open, 0)
  assert.deepEqual([f.combo.graceT, f.combo.lead], [0, 0])
  assert.deepEqual(fight(d, f, 0.1, 1 / 60, () => true).began, [0])
  // struck down in it: the game drops the chain, and so does it
  cancelCombo(f.combo)
  Object.assign(f, { alive: false })
  tick(d, f, false, 1 / 60)
  assert.equal(d.countering, false)
}
// a fighter who comes with parries of an earlier life opens no window
{
  const d = new ChainDirector()
  d.before({ ...make('air'), id: 7, parries: 5 }, false, 1 / 60)
  assert.equal(d.open, 0)
}

// ---- what is thrown grows with the chain, and goes the way of the blow ----
class Seen implements Strokes {
  all: { kind: number; x: number; y: number; z: number; a: number; b: number; c: number; life: number; w: number; r: number }[] = []
  private n = 0
  put(kind: number, _el: ElementId, x: number, y: number, z: number, a: number, b: number, c: number, life: number, w: number, r: number): void {
    this.all.push({ kind, x, y, z, a, b, c, life, w, r })
  }
  roll(): number {
    return (this.n = (this.n * 137 + 71) % 1009) / 1009
  }
  of(kind: number) {
    return this.all.filter((s) => s.kind === kind)
  }
}
for (const el of ELEMENTS) {
  const thrown = ([1, 2, 3] as const).map((beat) => {
    const s = new Seen()
    showBlow(s, el, beat, false, true, 0, 1.2, 0, 0, Math.PI / 2, 1, false)
    return s
  })
  const n = thrown.map((s) => s.of(KIND.spark).length)
  assert.ok(n[0] < n[1] && n[1] < n[2], `${el}: ${n}`)
  assert.deepEqual(thrown.map((s) => s.of(KIND.crescent).length), [0, 0, LOOKS[el].arcs])
  assert.deepEqual(thrown.map((s) => s.of(KIND.ring).length), [0, 0, 1])
  // (yaw 90 degrees is +X)
  for (const s of thrown[2].of(KIND.spark)) assert.ok(s.a > 0, `${el}: a spark flies back at whoever struck`)
  for (const s of thrown[2].all) for (const v of Object.values(s)) assert.ok(Number.isFinite(v))
  const missed = new Seen()
  showBlow(missed, el, 3, false, false, 0, 1, 0, 0, 0, 1, false)
  assert.equal(missed.of(KIND.spark).length, 0, 'nothing struck, no sparks')
  const calm = new Seen()
  showBlow(calm, el, 3, false, true, 0, 1, 0, 0, 0, 0.5, true)
  assert.ok(calm.all.length < thrown[2].all.length / 1.7, 'Reduce motion: far less')
  const caught = new Seen()
  showDeflect(caught, el, 0, 1, 0, 0, 1, false)
  assert.ok(caught.of(KIND.spark).every((s) => s.c > 0), 'a parry throws it back where it came from')
}
assert.ok(BEATS[1].hold < BEATS[2].hold && BEATS[2].hold < BEATS[3].hold && BEATS[3].hold <= 0.12)

// ---- the pool: full, it takes the oldest; over, it draws nothing ----
{
  const scene = new THREE.Scene()
  const m = new StrokeMesh(scene)
  assert.equal(m.mesh.visible, false)
  m.setTier('low')
  for (let i = 0; i < 500; i++) m.put(KIND.spark, 'fire', i, 0, 0, 1, 0, 0, 0.3, 0.03, 0, 0, 0, 0)
  assert.equal(m.mesh.geometry.instanceCount, POOL.low)
  assert.ok(m.mesh.visible)
  m.update(0.2)
  assert.ok(m.mesh.visible)
  m.update(0.2)
  assert.equal(m.mesh.visible, false)
  m.dispose()
  assert.equal(scene.children.length, 0)
}

// ---- wired: the game's own calls are listened to, and put back ----
const gc = (globalThis as unknown as { gc?: () => void }).gc
{
  const quiet = console.error
  const own = [KitRunner.prototype.update, GameFeel.prototype.hitStop, GameFeel.prototype.onHit, StrikeVisuals.prototype.blow, StrikeVisuals.prototype.trail, Input.prototype.sample] as const
  // (the game's side of each stands still: only ours is looked at)
  const stops: number[] = []
  KitRunner.prototype.update = () => {}
  GameFeel.prototype.hitStop = (s) => void stops.push(s)
  GameFeel.prototype.onHit = () => {}
  StrikeVisuals.prototype.blow = () => {}
  StrikeVisuals.prototype.trail = () => {}
  Input.prototype.sample = () => {}
  const stubs = [KitRunner.prototype.update, GameFeel.prototype.hitStop, StrikeVisuals.prototype.blow, Input.prototype.sample]

  const scene = new THREE.Scene()
  let mode = 'menu'
  const ctx = { scene, get mode() { return mode }, phase: 'play', paused: false, hook: () => ({ tier: 'high' }) } as unknown as FeatureContext
  const off = plugin.mount!(ctx) as () => void
  const me = make('fire')
  const foe = { ...make('water'), id: 2, role: 'captain' }
  const units = [foe, me]
  const kit = Object.create(KitRunner.prototype) as KitRunner
  Object.assign(kit, { host: { units: () => units } })
  const feel = Object.create(GameFeel.prototype) as GameFeel
  const eyes = Object.create(StrikeVisuals.prototype) as StrikeVisuals
  const input = Object.assign(Object.create(Input.prototype) as Input, { heavy: false })
  const tip = new THREE.Vector3()
  const blow: StrikeBlow = { el: 'fire', second: false, step: 0, kick: false, finisher: false, x: 0, y: 1.2, z: 0.8, ground: 0, yaw: 0, roll: 0, mine: true }
  let t = 0
  /** a frame of the game */
  const frame = (press: boolean, dt = 1 / 60): void => {
    t += dt
    plugin.update!(ctx, dt)
    input.sample()
    kit.update(dt)
    stepCombo(me.combo, COMBOS.fire, press, dt)
    const c = me.combo.connected
    if (c >= 0) {
      feel.hitStop(COMBOS.fire[c].stop)
      blow.step = c
      blow.finisher = c === COMBO_LAST
      eyes.blow(blow, true)
    }
    if (me.combo.step >= 0) eyes.trail(1, 'fire', false, tip, tip.set(Math.sin(t * 9) * 0.6, 1.2, Math.cos(t * 9) * 0.6))
  }
  const now = () => plugin.now!.info()

  // on a screen of no fight it leaves the chain alone
  let seen = new Set<number>()
  for (let i = 0; i < 200; i++) frame(true), seen.add(me.combo.step)
  assert.ok(seen.has(2) && seen.has(3), 'other modes keep the five blows')
  assert.equal(now().strokes, 0)
  for (const m of ['stand', 'conquest', 'city', 'base']) assert.ok(!MODES.has(m))

  for (const m of MODES) {
    mode = m
    plugin.onModeChange!(ctx, m)
    me.combo = makeCombo()
    seen = new Set()
    const was = now().strokes
    for (let i = 0; i < 200; i++) frame(true), seen.add(me.combo.step)
    assert.ok(!seen.has(2) && !seen.has(3) && seen.has(COMBO_LAST), `${m}: three blows`)
    assert.ok(now().strokes > was + 20 && now().showing)
  }
  assert.ok(stops.includes(BEATS[2].hold), 'the link holds the world a little longer')

  // a parry throws sparks, and its counter is one
  const before = now()
  for (let i = 0; i < 90; i++) frame(false)
  me.parries++
  frame(false)
  assert.ok(now().strokes > before.strokes && now().open === COUNTER.window)
  for (let i = 0; i < 20; i++) frame(true)
  assert.equal(now().counters, before.counters + 1)
  for (let i = 0; i < 120; i++) frame(false)
  assert.equal(now().showing, false, 'and nothing is left hanging')

  // ---- what is left for the garbage man: the motion graph (motion-graph.test.ts) and all of this stay under 6,000 bytes a
  // tick together; this is a tick with everything in it: blows, trails, parries, counters ----
  const cost = (run: (i: number) => void): number => {
    for (let i = 0; i < 6000; i++) run(i)
    const left: number[] = []
    for (let k = 0; k < 9; k++) {
      gc?.()
      const heap = process.memoryUsage().heapUsed
      for (let i = 0; i < 480; i++) run(i)
      left.push((process.memoryUsage().heapUsed - heap) / 480)
    }
    return left.sort((a, b) => a - b)[4]
  }
  const mine = cost((i) => {
    if (i % 100 === 0) me.parries++
    frame(i % 100 > 10)
  })
  assert.ok(mine < 600, `${mine.toFixed(0)} bytes a tick`)

  // ---- it breaks alone, and leaves everything as it was ----
  console.error = () => {}
  units.length = 0
  Object.assign(kit, { host: { units: () => { throw new Error('gone') } } })
  kit.update(1 / 60)
  console.error = quiet
  assert.ok(now().broken && !now().showing)
  frame(true)
  off()
  assert.deepEqual([KitRunner.prototype.update, GameFeel.prototype.hitStop, StrikeVisuals.prototype.blow, Input.prototype.sample], stubs)
  assert.equal(scene.children.length, 0)
  assert.equal(plugin.now, null)
  ;[KitRunner.prototype.update, GameFeel.prototype.hitStop, GameFeel.prototype.onHit, StrikeVisuals.prototype.blow, StrikeVisuals.prototype.trail, Input.prototype.sample] = own
  console.log(`combat-combos-parry ok: ${CHAIN.blows} blows, ${mine.toFixed(0)} bytes a tick`)
}
