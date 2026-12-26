// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-vfx-polish/combat-vfx-polish.test.ts
// Which blow shows what in which fight, that nothing piles up or is left behind, and memory. (`npm test` runs it through
// tests/combat-vfx-polish.vitest.ts.)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { CAMERA } from '../../game/camera.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../../game/captain.ts'
import { GameFeel } from '../../game/feel.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { HIT_FEEL, KICK, kickOnScreen } from '../../game/hit-feel.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { around, follow } from './follow.ts'
import { MARKS, PLACES, Pool, SPARKS, STRIDE } from './pool.ts'
import plugin from './register.ts'
import { ChargeWatch, FELT, LOOK, MARK, SPRAY, doing, feltOf, fightOf, leavesMark, strengthOf, throwsSparks, wayOf, type Blow } from './rules.ts'
import { ROWS, TRACKS, TRAIL, Trails, makeStrip } from './trails.ts'

const node = globalThis as unknown as { process: { env: Record<string, string | undefined>; memoryUsage(): { heapUsed: number } } }
const DT = 1 / 60
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)

/** One of the game's own objects with only what the test needs in it. */
const only = <T extends object>(proto: T, has: object): T => Object.assign(Object.create(proto) as object, has) as T

// ---- which blow shows what ----
assert.deepEqual(['duel', 'trial', 'trial2', 'siege', 'assault', 'city', 'stand', 'menu'].map((m) => fightOf(m, 'play')), ['duel', 'duel', 'duel', 'siege', 'siege', null, null, null])
assert.equal(fightOf('duel', 'intro'), null)
const BLOWS: readonly Blow[] = ['light', 'heavy', 'charged', 'block', 'parry']
assert.deepEqual(BLOWS.filter((b) => throwsSparks('duel', b)), ['heavy', 'charged', 'block', 'parry'])
assert.deepEqual(BLOWS.filter((b) => throwsSparks('siege', b)), BLOWS)
assert.deepEqual(BLOWS.filter((b) => leavesMark('siege', b)), ['heavy', 'charged'])
assert.deepEqual(BLOWS.filter((b) => leavesMark('duel', b)), [], 'one on one the marks are there already')
assert.equal(new Set(FACTION_IDS.map((f) => LOOK[f])).size, 4)

// ---- how it is felt: only what the game does not do, short, and harder with the charge ----
assert.equal(feltOf('duel', 'heavy', 0).stop, 0)
assert.equal(feltOf('siege', 'light', 0).stop, 0)
assert.ok(feltOf('duel', 'charged', 0).stop > HIT_FEEL.heavy.stop && feltOf('duel', 'charged', 1).stop <= HIT_FEEL.finisher.stop)
assert.ok(feltOf('siege', 'charged', 1).push > feltOf('siege', 'charged', 0).push)
for (const b of ['heavy', 'charged'] as const) assert.ok(feltOf('siege', b, 1).trauma >= CAMERA.shakeMin && feltOf('siege', b, 1).trauma <= HIT_FEEL.finisher.trauma, 'subtle, but not nothing')

{
  const w = new ChargeWatch()
  const v = { throws: 3, thrown: 0.8 }
  assert.equal(w.now(v), 0, 'a throw from before is not ours')
  v.throws++
  assert.equal(w.now(v), 0.8)
  w.step(ChargeWatch.keep + 0.1, v)
  assert.equal(w.now(v), 0, 'and is forgotten')
}
// the way of a blow, back from the way it knocks the picture
for (const yaw of [0, 1, 2.5, -2]) for (const a of [0, 0.7, 2, 3, -1.2]) {
  const out = { x: 0, z: 0 }
  const [r, u] = kickOnScreen(yaw, Math.sin(a), Math.cos(a))
  wayOf(yaw, r, u, KICK.dip, out)
  near(out.x, Math.sin(a), 1e-6, 'x')
  near(out.z, Math.cos(a), 1e-6, 'z')
}

// ---- when limbs trail ----
const state = (more: Partial<CaptainState> = {}): CaptainState => ({ ...makeCaptainState(), alive: true, ...more })
assert.equal(doing(state({ comboStep: 0 }), 0), 2)
assert.equal(doing(state({ dodging: true }), 0), 1)
assert.equal(doing(state({ speed: 8 }), 0), 0)
for (const m of [{ alive: false }, { stunned: true }, { staggered: true }, { downT: 0 }]) assert.equal(doing(state({ comboStep: 1, ...m }), 0), -1)
assert.equal(strengthOf(0, 4.5, false), 0, "a runner's arms")
assert.equal(strengthOf(0, 12, true), 0, "a runner's feet")
assert.equal(strengthOf(-1, 12, false), 0)
assert.ok(strengthOf(2, 6, true) === 1 && strengthOf(0, 9, false) === 1)

// ---- strips ----
{
  const t = new Trails()
  const strip = makeStrip()
  const put = (k: number, x: number, y: number, z: number, strength: number, wide: number, look: number): void => {
    t.now.set([x, y, z, strength, wide])
    t.put(k, look)
  }
  for (let i = 0; i < 60; i++) put(0, 0, 0, i * 0.1, 0, 0.05, 1)
  assert.equal(t.write(strip), 0, 'nothing where nothing trails')
  // every track at once, at any frame rate, stays inside the arrays
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    t.clear()
    let most = 0
    for (let i = 0; i < 200; i++) {
      t.step(dt)
      for (let k = 0; k < TRACKS; k++) put(k, Math.sin(i * dt * 9 + k), 1, Math.cos(i * dt * 9 + k), 1, 0.05, k % 4)
      most = Math.max(most, t.write(strip))
    }
    assert.ok(most > TRACKS * 3 && most <= ROWS, `${most} of ${ROWS} rows`)
    assert.ok(strip.place.every(Number.isFinite) && strip.way.every(Number.isFinite) && strip.look.every(Number.isFinite))
    // as wide as it was told, at the limb; nothing further off than the limb's own way
    for (let v = 0; v < most * 2; v++) {
      assert.ok(Math.abs(strip.way[v * 4 + 3]) <= 0.0501)
      assert.ok(Math.hypot(strip.place[v * 3], strip.place[v * 3 + 2]) < 1.1)
    }
    t.step(TRAIL.life + 0.01)
    assert.equal(t.write(strip), 0, 'gone in time')
  }
  // one that was put somewhere else draws no line there
  put(0, 0, 1, 0, 1, 0.05, 0)
  t.step(DT)
  put(0, 0.1, 1, 0, 1, 0.05, 0)
  t.step(DT)
  put(0, 9, 1, 0, 1, 0.05, 0)
  assert.equal(t.write(strip), 0)
}

// ---- sparks and marks ----
{
  const p = new Pool()
  p.burst('tide', 'charged', 1, 2, 3, 0, 1, 1)
  assert.equal(p.made.sparks, SPRAY.charged.n)
  let ahead = 0
  for (let i = 0; i < SPRAY.charged.n; i++) {
    const o = (MARKS + i) * STRIDE
    assert.deepEqual([...p.data.slice(o, o + 3)], [1, 2, 3])
    assert.equal(p.data[o + 9], LOOK.tide)
    if (p.data[o + 6] > 0) ahead++
  }
  assert.equal(ahead, SPRAY.charged.n, 'all fly the way the blow went')
  assert.ok(p.from === MARKS && p.to === MARKS + SPRAY.charged.n - 1, 'only those are uploaded')
  // the marks have places of their own
  p.lay('flame', 0, 0, 0, 0, 1, 0, 1)
  assert.ok(p.covered('flame', 0.3, 0) && !p.covered('flame', 3, 0) && !p.covered('tide', 0.3, 0))
  for (let i = 0; i < 99; i++) p.burst('gale', 'heavy', 0, 1, 0, 1, 0, 1)
  assert.equal(p.data[8], 1)
  assert.ok(p.made.sparks > SPARKS && p.data.length === PLACES * STRIDE)
  // it ends by itself, and the clock starts over
  for (let i = 0; i < (MARK.life.flame + 0.1) * 60; i++) p.step(DT)
  assert.ok(!p.live && p.now === 0)
}

// ---- wrapping ----
{
  const proto = { f: (n: number): number => n + 1 }
  const own = proto.f
  let sum = 0
  const a = follow(proto, 'f', (_s, [n], r) => void (sum += n * 100 + r))
  const mine = proto.f
  const b = around(proto, 'f', (_s, [n]) => n * 2, (_s, _a, _r, was) => void (sum += was * 1000))
  assert.equal(proto.f(1), 2)
  assert.equal(sum, 102 + 2000)
  a()
  assert.notEqual(proto.f, own, 'what came after us stays')
  assert.equal(proto.f(1), 2)
  assert.equal(sum, 2102 + 2000)
  b()
  assert.equal(proto.f, mine)
  assert.equal(proto.f(1), 2)
  assert.equal(sum, 4102, 'and ours only passes on')
}

// ---- the plugin on a match, and on a siege ----
{
  const wrapped = (): unknown[] => [CaptainAnimator.prototype.update, GameFeel.prototype.onHit, GameFeel.prototype.onBlocked, GameFeel.prototype.onPlayerHurt, GameFeel.prototype.info, HitConfirm.prototype.show, ReactionWords.prototype.show, Stage3.prototype.strike, Stage3.prototype.draw]
  const before = wrapped()
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera()
  const feel = new GameFeel(camera)
  const game = { mode: 'menu', phase: 'menu', paused: false, step: 0, siege: null as unknown, spots: [{ id: 2, f: 'water', x: 0, z: 2 }] }
  const hooks: Record<string, () => unknown> = {
    punchInfo: () => ({ step: game.step, feel: feel.info() }), perfInfo: () => ({ tier: 'high' }), fighterSpots: () => game.spots, siegeMatch: () => game.siege,
  }
  const ctx = {
    scene, camera, element: 'fire', get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
    player: () => ({ x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }), hook: (n: string) => hooks[n](),
  } as unknown as FeatureContext
  const undo = plugin.mount!(ctx) as () => void
  const it = plugin.now!
  const tick = (n = 1): void => { for (let i = 0; i < n; i++) plugin.update!(ctx, DT) }
  const marks = only(HitConfirm.prototype, { enabled: false })
  const words = only(ReactionWords.prototype, { enabled: false })
  const made = (): [number, number] => [it.pool.made.sparks, it.pool.made.marks]
  /** What `go` adds: sparks, marks. */
  const adds = (go: () => void): [number, number] => {
    tick()
    const [s, m] = made()
    go()
    tick()
    return [made()[0] - s, made()[1] - m]
  }
  const hit = (tier: 'light' | 'heavy'): void => {
    feel.onHit(tier, 0, 0)
    marks.show(tier, 0, 1.2, 2)
  }
  assert.deepEqual(adds(() => hit('heavy')), [0, 0], 'nothing in the menu')
  assert.equal(scene.children.filter((o) => (o as THREE.Mesh).isMesh && o.visible).length, 0, 'and nothing drawn')

  game.mode = 'duel'
  game.phase = 'play'
  // (also with Damage numbers off, as here)
  assert.deepEqual(adds(() => hit('light')), [0, 0], 'a jab is shown already')
  assert.deepEqual(adds(() => hit('heavy')), [SPRAY.heavy.n, 0])
  assert.deepEqual(adds(() => { feel.onBlocked(0, 0); marks.show('block', 0, 1.2, 2) }), [SPRAY.block.n, 0], 'caught by the foe: once')
  assert.deepEqual(adds(() => feel.onBlocked(0, 0)), [SPRAY.block.n, 0], 'caught by the player')
  assert.deepEqual(adds(() => words.show('PERFECT PARRY', 0, 0, 2.4, 0)), [SPRAY.parry.n, 0])
  assert.deepEqual(adds(() => words.show('STEAM', 0, 0, 2.4, 0)), [0, 0])
  assert.deepEqual(adds(() => feel.onPlayerHurt('heavy', 0, 0)), [SPRAY.heavy.n, 0])
  assert.equal(it.made.felt, 0, 'and the game keeps its own feel')
  tick(30)
  feel.apply(1)
  tellThrown(chargeNow.match, 'flame', 1)
  assert.deepEqual(adds(() => hit('heavy')), [SPRAY.charged.n, 0])
  assert.equal(it.made.felt, 1)
  near(feel.info().stop, FELT.stop[1], 1e-6, 'a charged blow holds longer')
  // a pause: nothing goes on
  const now = it.pool.now
  game.paused = true
  tick(30)
  assert.equal(it.pool.now, now)
  game.paused = false
  tick(120)
  assert.ok(!it.pool.live && !it.pictures.bursts.visible)

  // a base siege: every blow, and the ground under the hard ones
  game.mode = 'siege'
  tick(130)
  let there = true
  const stage = only(Stage3.prototype, {
    h: { popup: () => undefined, heightAt: () => 0 }, side: 'attacker', kills: 0,
    match: { phase: 'stage1_outer_siege', heroTargets: () => (there ? [{ id: 7, x: 0, z: 1.6, r: 0.4, tall: 1.8, thing: false }] : []), own: () => ({ left: 3 }), strikeAt: () => { there = false; return true } },
  })
  const strike = (stun: number): void => { there = true; stage.strike(7, 10, 0, 0, 0, stun) }
  game.step = 1
  assert.deepEqual(adds(() => strike(0)), [SPRAY.light.n, 0], 'also when the blow has felled them')
  assert.deepEqual(adds(() => { there = false; stage.strike(7, 10, 0, 0, 0, 0) }), [0, 0], 'a miss is a miss')
  assert.deepEqual(adds(() => strike(0.45)), [SPRAY.heavy.n, 1])
  assert.deepEqual(adds(() => strike(0.45)), [SPRAY.heavy.n, 0], 'two in one place are one mark')
  game.step = 4
  tick(60)
  assert.deepEqual(adds(() => strike(0)), [SPRAY.heavy.n, 1], 'the last of a chain')
  assert.ok(feel.info().trauma > 0)
  // a sweep through a rank: capped
  assert.ok(adds(() => { for (let i = 0; i < 40; i++) strike(0) })[0] <= SPRAY.heavy.n * 5)
  assert.equal(it.pictures.bursts.visible, true)

  // ---- an opponent's body: it trails, the player's does not ----
  game.mode = 'trial2'
  tick()
  const lib = fighter('water')
  const foe = new TestHero(lib, false)
  foe.holder.position.set(0, 0, 2)
  scene.add(foe.holder)
  const root = foe.holder.children[0]
  const body = { root } as unknown as CaptainAnimator
  // (the real animator needs a whole captain: only what comes after it is looked at)
  const pose = CaptainAnimator.prototype.update
  const arm = root.getObjectByName('upperarm_r')!
  const s = state({ comboStep: 1, foeDist: 2 })
  const swing = (n: number, at: CaptainState): number => {
    let rows = 0
    for (let i = 0; i < n; i++) {
      arm.rotation.x = Math.sin(i * 0.35) * 1.6
      try { pose.call(body, DT, at) } catch { /* no mixer */ }
      it['posed'](root, DT, at)
      tick()
      rows = Math.max(rows, it.pictures.ribbons.visible ? it.pictures.ribbons.geometry.drawRange.count : 0)
    }
    return rows
  }
  assert.ok(swing(20, s) > 60, 'a striking arm trails')
  assert.equal((swing(40, state({ downT: 0.1 })), it.pictures.ribbons.visible), false, 'one who is down does not')
  foe.holder.position.set(0, 0, 0)
  tick()
  assert.equal(swing(20, s), 0, "the player's own is somebody else's work")
  foe.holder.position.set(0, 0, 2)

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with blows, sparks and a trailing body in every tick
  const { drive } = foe
  const { body: rig, place } = drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  foe.frame(1)
  delete (rig as Partial<typeof rig>).update
  foe.holder.position.set(0, 0, 2)
  const run = (alone: boolean): void => {
    for (let i = 0; i < 480; i++) {
      input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * input.vz
      rig.graph.update(DT, input, place)
      if (alone) continue
      arm.rotation.x = Math.sin(i * 0.35) * 1.6
      it['posed'](root, DT, s)
      if (i % 20 === 0) hit('heavy')
      plugin.update!(ctx, DT)
    }
  }
  const measure = (alone: boolean): number => {
    for (let i = 0; i < 12; i++) run(alone)
    const kept: number[] = []
    for (let k = 0; k < 15; k++) {
      const heap = node.process.memoryUsage().heapUsed
      run(alone)
      kept.push((node.process.memoryUsage().heapUsed - heap) / 480)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const alone = measure(true)
  const bytes = measure(false)
  if (node.process.env.VERBOSE) console.log(alone, bytes)
  assert.ok(bytes < 6000, `${bytes} bytes a tick`)

  // ---- it goes as it came ----
  plugin.update!(ctx, DT)
  game.mode = 'menu'
  game.phase = 'menu'
  tick()
  assert.ok(!it.pictures.ribbons.visible && !it.pictures.bursts.visible)
  undo()
  assert.deepEqual(wrapped(), before, 'all is put back')
  assert.equal(scene.getObjectByName('combat-vfx-bursts') ?? scene.getObjectByName('combat-vfx-trails'), undefined)
  assert.equal(plugin.now, null)
  assert.equal(it.broken, false)
  console.log(`combat-vfx-polish ok: motion graph ${alone.toFixed(0)} bytes a tick alone, ${bytes.toFixed(0)} with the plugin beside it (limit 6,000)`)
}
