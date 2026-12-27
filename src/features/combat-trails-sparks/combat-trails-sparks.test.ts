// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-trails-sparks/combat-trails-sparks.test.ts
// What shows where, that nothing piles up or is left behind, Reduce Motion, and memory. (`npm test` runs it through
// tests/combat-trails-sparks.vitest.ts.)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CaptainAnimator, makeCaptainState, type CaptainState } from '../../game/captain.ts'
import { GameFeel } from '../../game/feel.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { HIT_FEEL, KICK, kickOnScreen } from '../../game/hit-feel.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import { impacts, setImpacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { KitRunner } from '../../game/kit-run.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { TechniqueRunner } from '../../game/techniques-run.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { MoveRunner, type Field } from '../charged-techniques/seam.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { Ground } from './ground.ts'
import { after } from './listen.ts'
import { PLACES, Pool, RINGS, SPARKS, STRIDE } from './pool.ts'
import plugin from './register.ts'
import { FLIERS, FLYING, ROWS, Ribbons, SWUNG, TRACKS, limbTrack, makeStrip } from './ribbons.ts'
import { CALM, ChargeWatch, FELT, FLIGHT, FLIGHTS, LOOK, LOOK_OF, MOST, RING, SPRAY, between, burstRing, doing, nudgeOf, partOf, ribbonWide, ringOf, wayOf, type Blow } from './rules.ts'
import { Fliers } from './sources.ts'

type Thing = Field['things'][number]
const node = globalThis as unknown as { process: { env: Record<string, string | undefined>; memoryUsage(): { heapUsed: number } } }
const DT = 1 / 60
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)

/** One of the game's own objects with only what the test needs in it. */
const only = <T extends object>(proto: T, has: object): T => Object.assign(Object.create(proto) as object, has) as T

// ---- what shows where ----
assert.deepEqual(['conquest', 'stand', 'depth'].map((m) => partOf(m, 'play')), [2, 2, 2])
assert.deepEqual(['duel', 'trial', 'trial2', 'siege', 'assault'].map((m) => partOf(m, 'ending')), [1, 1, 1, 1, 1], 'sparks and marks are there already')
assert.deepEqual([partOf('menu', 'menu'), partOf('city', 'play'), partOf('base', 'play'), partOf('stand', 'intro')], [0, 0, 0, 0])
assert.deepEqual(FACTION_IDS.map((f) => LOOK[f]).sort(), [0, 1, 2, 3])
assert.deepEqual([LOOK_OF.fire, LOOK_OF.water, LOOK_OF.earth, LOOK_OF.air], [LOOK.flame, LOOK.tide, LOOK.stone, LOOK.gale])
assert.ok(SPRAY.light.n < SPRAY.heavy.n && SPRAY.heavy.n < SPRAY.charged.n)
assert.deepEqual((['light', 'block', 'parry'] as Blow[]).map((b) => ringOf(b, 1)), [0, 0, 0])
assert.ok(ringOf('heavy', 0) < ringOf('charged', 0) && ringOf('charged', 0) < ringOf('charged', 1))
assert.ok(burstRing(0.2) === 0 && burstRing(1) > 0 && burstRing(50) === RING.burst[2])

// ---- how it is felt: small, and never more than the game's own heaviest ----
assert.ok(between(FELT.hold, 0) > HIT_FEEL.heavy.stop && between(FELT.hold, 1) <= HIT_FEEL.finisher.stop)
assert.ok(nudgeOf(1, 0) > nudgeOf(1, 5) && nudgeOf(1, FELT.reach) === 0 && nudgeOf(99, 0) === FELT.most)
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

// ---- when limbs draw ----
const state = (more: Partial<CaptainState> = {}): CaptainState => ({ ...makeCaptainState(), alive: true, ...more })
assert.deepEqual([doing(state({ comboStep: 0 }), 0), doing(state(), 0.2), doing(state({ speed: 8 }), 0)], [1, 1, 0])
assert.ok(doing(state({ dodging: true }), 0) > 0 && doing(state({ dodging: true }), 0) < 1)
for (const m of [{ alive: false }, { stunned: true }, { staggered: true }, { downT: 0 }]) assert.equal(doing(state({ comboStep: 1, ...m }), 1), 0)

// ---- the strip ----
{
  const t = new Ribbons()
  const strip = makeStrip()
  const put = (k: number, x: number, y: number, z: number, strength: number, wide: number, look: number): void => {
    t.now.set([x, y, z, strength, wide])
    t.put(k, look)
  }
  for (let i = 0; i < 60; i++) put(0, 0, 0, i * 0.1, 0, 0.05, 1)
  assert.equal(t.write(strip), 0, 'nothing where nothing trails')
  // every ribbon at once, at any frame rate, stays inside the arrays
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    t.clear()
    let most = 0
    for (let i = 0; i < 300; i++) {
      t.step(dt)
      for (let k = 0; k < TRACKS; k++) put(k, Math.sin(i * dt * 9 + k), 1, Math.cos(i * dt * 9 + k), 1, 0.05, k % 4)
      most = Math.max(most, t.write(strip))
    }
    assert.ok(most > TRACKS * 3 && most <= ROWS, `${most} of ${ROWS} rows`)
    assert.ok(strip.place.every(Number.isFinite) && strip.way.every(Number.isFinite) && strip.look.every(Number.isFinite))
    for (let v = 0; v < most * 2; v++) {
      assert.ok(Math.abs(strip.way[v * 4 + 3]) <= 0.0501, 'no wider than it was told')
      assert.ok(Math.hypot(strip.place[v * 3], strip.place[v * 3 + 2]) < 1.1, 'no further off than its own way')
    }
    t.step(FLYING.life + 0.01)
    assert.equal(t.write(strip), 0, 'gone in time')
  }
  // one that was put somewhere else draws no line there
  put(limbTrack(0, 0), 0, 1, 0, 1, 0.05, 0)
  t.step(DT)
  put(limbTrack(0, 0), 0.1, 1, 0, 1, 0.05, 0)
  t.step(DT)
  put(limbTrack(0, 0), 9, 1, 0, 1, 0.05, 0)
  assert.equal(t.write(strip), 0)
  // Reduce Motion: half as long
  const long = (calm: boolean): number => {
    t.clear()
    t.calm = calm
    for (let i = 0; i < 60; i++) { t.step(DT); put(0, 0, 1, i * 0.4, 1, 0.1, 0) }
    const rows = t.write(strip)
    let [a, b] = [Infinity, -Infinity]
    for (let v = 0; v < rows * 2; v++) { a = Math.min(a, strip.place[v * 3 + 2]); b = Math.max(b, strip.place[v * 3 + 2]) }
    return b - a
  }
  const [usual, calm] = [long(false), long(true)]
  near(usual, 24 * FLYING.life, 1, 'as long as it lives')
  near(calm, usual / 2, 0.8, 'half as long')
  assert.ok(SWUNG.life < FLYING.life)
}

// ---- the ground: the game's own height, to the millimetre ----
{
  const g = new Ground()
  const at = new Float32Array(3)
  for (let i = 0; i < 4000; i++) {
    at.set([Math.sin(i * 0.013) * 110, 0.5, Math.cos(i * 0.0071) * 110])
    g.lift(at)
    near(at[1] - 0.5, surfaceAt(at[0], at[2]), 2e-3, `${at[0]} ${at[2]}`)
  }
}

// ---- thrown moves ----
const THING = { id: 1, kind: 'bolt', el: 'fire', by: 0, side: 0, on: -1, x: 0, y: 1.2, z: 0, yaw: 0, vx: 0, vz: 20, half: 1, deep: 0.2, high: 1.6, r: 0.4, phase: 'live', pt: 0.1, t: 0.1, len: 0, n: 0, seed: 1, power: 1 }
const thing = (more: object): Thing => ({ ...THING, ...more }) as unknown as Thing
{
  const camera = new THREE.PerspectiveCamera()
  const r = new Ribbons()
  const f = new Fliers(r)
  const strip = makeStrip()
  /** `t` flies for a quarter of a second; rows, and the reach of all drawn across and along. */
  const fly = (t: Thing, step = (_t: Thing): void => undefined): { rows: number; wide: number; far: number; low: number; high: number } => {
    r.clear()
    f.clear()
    for (let i = 0; i < 15; i++) {
      t.x += t.vx * DT
      t.z += t.vz * DT
      step(t)
      r.step(DT)
      f.begin(camera)
      f.field([t])
      f.end()
    }
    const rows = r.write(strip)
    const at = [0, 0, Infinity, -Infinity]
    for (let v = 0; v < rows * 2; v++) {
      at[0] = Math.max(at[0], Math.abs(strip.place[v * 3]))
      at[1] = Math.max(at[1], strip.place[v * 3 + 2])
      const y = strip.place[v * 3 + 1] - surfaceAt(strip.place[v * 3], strip.place[v * 3 + 2])
      at[2] = Math.min(at[2], y)
      at[3] = Math.max(at[3], y)
    }
    return { rows, wide: at[0], far: at[1], low: at[2], high: at[3] }
  }
  const bolt = fly(thing({}))
  assert.ok(bolt.rows > 10 && bolt.wide < 0.01, 'one ribbon behind its middle')
  near(bolt.far, 5, 0.1, 'up to where it is')
  // as high over hill and dale
  for (const [x, z] of [[0, 0], [40, 10], [-55, 30], [20, -60], [-30, -70], [70, 0]]) for (const vz of [20, -14, 8]) {
    camera.position.set(x, 0, z)
    camera.updateMatrixWorld()
    const { low, high } = fly(thing({ x, z, vz }))
    assert.ok(low > 0.95 && high < 1.45, `${x} ${z}: ${low} to ${high} m`)
  }
  camera.position.set(0, 0, 0)
  camera.updateMatrixWorld()
  const wave = fly(thing({ kind: 'tide', half: 2, r: 0 }))
  assert.ok(wave.rows > bolt.rows * 1.7 && Math.abs(wave.wide - 1.92) < 0.05, 'a wave: one behind each end')
  near(fly(thing({ kind: 'iceline', vz: 0, r: 0, phase: 'rise' }), (t) => void (t.len += 0.3)).far, 4.5, 0.1, 'a line of ice: from its front')
  assert.ok(fly(thing({ kind: 'whip', vz: 0, r: 0, len: 5 }), (t) => void (t.yaw += 0.08)).wide > 3, 'a whip: from its tip')
  assert.deepEqual([thing({ kind: 'wall', vz: 0 }), thing({ kind: 'jet' }), thing({ phase: 'end' }), thing({ pt: -1 }), thing({ z: FLIGHT.far + 9 })].map((t) => fly(t).rows), [0, 0, 0, 0, 0], 'what stands, streams, has ended, waits or is far off: none')
  assert.ok(Object.keys(FLIGHTS).length > 6 && ribbonWide(1, 99) === FLIGHT.wide[1] && ribbonWide(1, 0) === FLIGHT.wide[0])
  // more than there are places for, thrown over and over: places come free again
  r.clear()
  f.clear()
  for (let k = 0; k < 8; k++) {
    const many = Array.from({ length: FLIERS + 5 }, (_, i) => thing({ x: i }))
    for (let i = 0; i < 8; i++) {
      for (const t of many) t.z += t.vz * DT
      r.step(DT)
      f.begin(camera)
      f.field(many)
      f.end()
    }
    let shown = 0
    for (let i = 0; i < FLIERS; i++) if (r.shows(i * 2)) shown++
    assert.equal(shown, FLIERS)
  }
}

// ---- sparks and rings ----
{
  const p = new Pool()
  p.burst(LOOK.tide, 'charged', 1, 2, 3, 0, 1, 1)
  assert.equal(p.made.sparks, SPRAY.charged.n)
  for (let i = 0; i < SPRAY.charged.n; i++) {
    const o = (RINGS + i) * STRIDE
    assert.deepEqual([...p.data.slice(o, o + 3)], [1, 2, 3])
    assert.equal(p.data[o + 9], LOOK.tide)
    assert.ok(p.data[o + 6] > 0, 'all fly the way the blow went')
  }
  assert.ok(p.from === RINGS && p.to === RINGS + SPRAY.charged.n - 1, 'only those are uploaded')
  p.lay(LOOK.flame, 0, 0, 0, 0, 1, 0, 1)
  assert.ok(p.covered(LOOK.flame, 0.3, 0, 1) && !p.covered(LOOK.flame, 3, 0, 1) && !p.covered(LOOK.tide, 0.3, 0, 1))
  const { data } = p
  for (let i = 0; i < 99; i++) p.burst(LOOK.gale, 'heavy', 0, 1, 0, 1, 0, 1)
  assert.equal(p.data[8], 1, 'the rings have places of their own')
  assert.ok(p.made.sparks > SPARKS && p.data === data && data.length === PLACES * STRIDE, 'nothing grows')
  for (let i = 0; i < (Math.max(...RING.life) + 0.1) * 60; i++) p.step(DT)
  assert.ok(!p.live && p.now === 0, 'it ends by itself, and the clock starts over')
}

// ---- listening ----
{
  const proto = { f: (n: number): number => n + 1 }
  const own = proto.f
  let sum = 0
  const a = after(proto, 'f', (_s, n) => void (sum += n))
  const mine = proto.f
  const b = after(proto, 'f', () => void (sum += 100))
  assert.ok(proto.f(1) === 2 && sum === 101)
  a()
  assert.ok(proto.f !== own && proto.f(1) === 2 && sum === 201, 'what came after us stays, and ours only passes on')
  b()
  assert.ok(proto.f === mine && proto.f(1) === 2 && sum === 201)
  // on one object: its prototype's own is there again after
  const one = Object.create({ g: () => 5 }) as { g(): number }
  after(one, 'g', () => undefined)()
  assert.ok(!Object.prototype.hasOwnProperty.call(one, 'g') && one.g() === 5)
}

// ---- the plugin in each kind of match ----
{
  // (the real ones need a whole game: only what comes after them is looked at)
  const real = [CaptainAnimator.prototype.update, MoveRunner.prototype.draw, TechniqueRunner.prototype.update, KitRunner.prototype.update] as const
  CaptainAnimator.prototype.update = MoveRunner.prototype.draw = TechniqueRunner.prototype.update = KitRunner.prototype.update = () => undefined
  const bus = { blast: (): void => undefined }
  const { blast } = bus
  setImpacts(bus as unknown as ImpactVisuals)
  const wrapped = (): unknown[] => [
    CaptainAnimator.prototype.update, MoveRunner.prototype.draw, TechniqueRunner.prototype.update, KitRunner.prototype.update, bus.blast,
    GameFeel.prototype.onHit, GameFeel.prototype.onBlocked, GameFeel.prototype.onPlayerHurt, GameFeel.prototype.info, HitConfirm.prototype.show, ReactionWords.prototype.show,
  ]
  const before = wrapped()
  const scene = new THREE.Scene()
  scene.add(new THREE.DirectionalLight(0xffffff, 3))
  const lights = scene.children.length
  const camera = new THREE.PerspectiveCamera()
  const feel = new GameFeel(camera)
  const game = { mode: 'menu', phase: 'menu', paused: false }
  const spots = [{ id: 2, f: 'water', x: 0, z: 2 }]
  const hooks: Record<string, () => unknown> = { punchInfo: () => ({ feel: feel.info() }), perfInfo: () => ({ tier: 'high' }), fighterSpots: () => spots }
  const player = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
  const ctx = {
    scene, camera, element: 'fire', get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
    player: () => player, hook: (n: string) => hooks[n](),
  } as unknown as FeatureContext
  const undo = plugin.mount!(ctx) as () => void
  const it = plugin.now!
  assert.equal(it.feel, feel, 'the game\'s own feel is found')
  assert.equal(it.calm, false)
  const things: Thing[] = []
  const runner = only(MoveRunner.prototype, { world: { things } })
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) {
      runner.draw()
      feel.apply(DT)
      plugin.update!(ctx, DT)
    }
  }
  const marks = only(HitConfirm.prototype, { enabled: false })
  const words = only(ReactionWords.prototype, { enabled: false })
  const made = (): [number, number] => [it.pool.made.sparks, it.pool.made.rings]
  /** What `go` adds: sparks, rings. */
  const adds = (go: () => void): [number, number] => {
    tick()
    const [s, m] = made()
    go()
    tick()
    return [made()[0] - s, made()[1] - m]
  }
  const G = surfaceAt(0, 2)
  const hit = (tier: 'light' | 'heavy'): void => {
    feel.onHit(tier, 0, 0)
    marks.show(tier, 0, G + 1.2, 2)
  }
  const burst = (size: number, flash?: number): void => impacts()!.blast('earth', 0, surfaceAt(0, 5) + 0.3, 5, size, flash)
  const everything = (): void => {
    hit('heavy')
    feel.onBlocked(0, 0)
    feel.onPlayerHurt('heavy', 0, 0)
    words.show('PARRY', 0, 0, G + 2.4, 0)
    burst(1)
  }
  assert.deepEqual(adds(everything), [0, 0], 'nothing in the menu')
  const drawn = (): number => scene.children.filter((o) => (o as THREE.Mesh).isMesh && o.visible).length
  assert.equal(drawn(), 0)

  // where sparks and marks are there already: only ribbons behind what is thrown
  game.phase = 'play'
  const throwOne = (): number => {
    const t = thing({ y: 1 })
    things.push(t)
    let rows = 0
    for (let i = 0; i < 15; i++) {
      t.z += t.vz * DT
      tick()
      rows = Math.max(rows, it.pictures.ribbons.visible ? it.pictures.ribbons.geometry.drawRange.count : 0)
    }
    things.length = 0
    tick(40)
    return rows
  }
  for (const mode of ['duel', 'trial', 'trial2', 'siege', 'assault']) {
    game.mode = mode
    assert.deepEqual(adds(everything), [0, 0], mode)
    assert.ok(throwOne() > 60, `${mode}: a thrown move draws`)
    assert.equal(drawn(), 0, 'and is gone after')
  }

  for (const mode of ['conquest', 'depth', 'stand']) {
    game.mode = mode
    tick(200)
    assert.deepEqual(adds(() => hit('light')), [SPRAY.light.n, 0])
    // (also with Damage numbers off, as here)
    assert.deepEqual(adds(() => hit('heavy')), [SPRAY.heavy.n, 1])
    assert.deepEqual(adds(() => hit('heavy')), [SPRAY.heavy.n, 0], 'two in one place are one ring')
    assert.ok(throwOne() > 60)
  }
  assert.deepEqual(adds(() => { feel.onBlocked(0, 0); marks.show('block', 0, G + 1.2, 2) }), [SPRAY.block.n, 0], 'caught by the foe: once')
  assert.deepEqual(adds(() => feel.onBlocked(0, 0)), [SPRAY.block.n, 0], 'caught by the player')
  assert.deepEqual(adds(() => words.show('PERFECT PARRY', 0, 0, G + 2.4, 0)), [SPRAY.parry.n, 0])
  assert.deepEqual(adds(() => words.show('STEAM', 0, 0, G + 2.4, 0)), [0, 0])
  assert.deepEqual(adds(() => feel.onPlayerHurt('light', 0, 0)), [SPRAY.light.n, 0])
  // a sweep through a rank: capped
  tick(200)
  assert.deepEqual(adds(() => { for (let i = 0; i < 40; i++) hit('light') }), [SPRAY.light.n * MOST, 0])

  // an element bursts: its ring, and a nudge; a fist's own small one is told with its blow
  tick(200)
  const nudged = it.made.nudged
  assert.deepEqual(adds(() => burst(1, 0.4)), [0, 0])
  assert.deepEqual(adds(() => burst(1)), [0, 1])
  assert.equal(it.made.nudged, nudged + 1)
  assert.deepEqual(adds(() => { burst(1); burst(1) }), [0, 0])
  assert.equal(it.made.nudged, nudged + 1, 'one at a time')

  // a charged blow has weight
  tick(200)
  assert.equal(it.made.held, 0, 'the game keeps its own feel')
  tellThrown(chargeNow.match, 'flame', 1)
  assert.deepEqual(adds(() => { hit('heavy'); hit('heavy') }), [SPRAY.charged.n * 2, 1])
  assert.equal(it.made.held, 1)
  near(feel.info().stop, FELT.hold[1] - DT, 1e-3, 'it holds longer')
  tick(400)
  assert.ok(!it.pool.live && drawn() === 0, 'nothing is left')

  // Reduce Motion: no hold, no nudge, half the sparks
  it.calm = true
  assert.equal(it.pictures.calm.value, 1)
  tellThrown(chargeNow.match, 'flame', 1)
  const was = { ...it.made }
  assert.deepEqual(adds(() => { hit('heavy'); burst(1) }), [SPRAY.charged.n * CALM, 2])
  assert.deepEqual(it.made, was)
  it.calm = false

  // a pause: nothing goes on
  const { now } = it.pool
  game.paused = true
  tick(30)
  assert.equal(it.pool.now, now)
  game.paused = false

  // ---- another fighter's body: it trails, the player's does not ----
  game.mode = 'depth'
  const foe = new TestHero(fighter('water'), false)
  foe.holder.position.set(0, 0, 2)
  scene.add(foe.holder)
  const root = foe.holder.children[0]
  const body = only(CaptainAnimator.prototype, { root })
  const arm = root.getObjectByName('upperarm_r')!
  const s = state({ comboStep: 1, foeDist: 2 })
  const swing = (n: number, at: CaptainState): number => {
    let rows = 0
    for (let i = 0; i < n; i++) {
      arm.rotation.x = Math.sin(i * 0.35) * 1.6
      body.update(DT, at)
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
  game.mode = 'duel'
  tick()
  assert.equal(swing(20, s), 0, 'and so are all of them in a duel')
  game.mode = 'depth'
  tick()

  // ---- memory: the motion graph as motion-graph.test.ts counts it, with blows, sparks, thrown moves and a trailing body
  const { drive } = foe
  const { body: rig, place } = drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  foe.frame(1)
  delete (rig as Partial<typeof rig>).update
  foe.holder.position.set(0, 0, 2)
  for (let i = 0; i < 6; i++) things.push(thing({ x: i, kind: i % 2 ? 'tide' : 'bolt' }))
  let ours = 0
  const run = (alone: boolean): void => {
    for (let i = 0; i < 480; i++) {
      input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * input.vz
      rig.graph.update(DT, input, place)
      if (alone) continue
      arm.rotation.x = Math.sin(i * 0.35) * 1.6
      for (let k = 0; k < things.length; k++) things[k].z = (i % 60) * 0.3
      body.update(DT, s)
      if (i % 20 === 0) hit('heavy')
      runner.draw()
      plugin.update!(ctx, DT)
      if (it.pictures.ribbons.visible) ours++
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
  assert.ok(ours > 1000)
  if (node.process.env.VERBOSE) console.log(alone, bytes)
  assert.ok(bytes < 6000, `${bytes} bytes a tick`)

  // ---- something of ours goes wrong: it is told once, switched off, and the match goes on ----
  const told: unknown[] = []
  const say = console.error
  console.error = (...a: unknown[]) => void told.push(a)
  hooks.fighterSpots = () => { throw new Error('gone') }
  feel.onPlayerHurt('heavy', 0, 0)
  feel.onPlayerHurt('heavy', 0, 0)
  console.error = say
  assert.ok(told.length === 1 && it.broken && drawn() === 0)
  tick()

  // ---- it goes as it came ----
  undo()
  assert.deepEqual(wrapped(), before, 'all is put back')
  assert.equal(bus.blast, blast)
  assert.equal(scene.getObjectByName('combat-trails-bursts') ?? scene.getObjectByName('combat-trails-ribbons'), undefined)
  assert.equal(scene.children.filter((o) => o !== foe.holder).length, lights)
  assert.equal(plugin.now, null)
  setImpacts(null)
  ;[CaptainAnimator.prototype.update, MoveRunner.prototype.draw, TechniqueRunner.prototype.update, KitRunner.prototype.update] = real
  console.log(`combat-trails-sparks ok: motion graph ${alone.toFixed(0)} bytes a tick alone, ${bytes.toFixed(0)} with the plugin beside it (limit 6,000)`)
}
