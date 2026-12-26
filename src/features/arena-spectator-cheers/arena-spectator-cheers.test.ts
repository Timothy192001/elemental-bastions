// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/arena-spectator-cheers/arena-spectator-cheers.test.ts
// What is cheered and how loud, the petals' flight, the flags' places, the crowd's voice, the plugin wired to the game's own
// runners, and memory.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RATE } from '../../audio/dsp.ts'
import { AudioBus } from '../../game/audio.ts'
import { countHit, dropCount, newCount, stepCount } from '../../game/combo-count.ts'
import { ComboHud } from '../../game/combo-hud.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { useMap } from '../../game/maps.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { ruinAt } from '../../game/ruins.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { BOWL, UPPER, levels } from '../arena-coliseum-v2/plan.ts'
import { SIDES, layBays } from '../arena-crowd-atmosphere/rules.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { DOWN, FLAGS, Flags, flagPlaces, raise } from './flags.ts'
import { BURST, MOST, PIECE, Petals, pieceAt } from './petals.ts'
import plugin from './register.ts'
import { CHEER, Row, Swell, marksIn, powerOf, streakShare, type Cause } from './rules.ts'
import { CheerBake, CheerSound, LOOP } from './sound.ts'

const DT = 1 / 60

// ---- how loud: it grows with the row, for every cause, and never past 1 ---------------------------------------------------
for (const cause of Object.keys(CHEER.base) as Cause[]) for (let n = 0; n < 60; n++) {
  const [a, b] = [powerOf(cause, n), powerOf(cause, n + 1)]
  assert.ok(b >= a && b <= 1 && a >= CHEER.base[cause], `${cause} ${n}`)
}
assert.ok(powerOf('combo', 20) > powerOf('combo', 4) * 1.6, 'a long row is cheered much louder')
assert.ok(powerOf('perfect', 0) > powerOf('parry', 0) && powerOf('knockout', 0) > powerOf('finisher', 5))
assert.equal(streakShare(0) + streakShare(1), 0)
assert.deepEqual([0, 3, 4, 8, 20, 29, 30, 40].map(marksIn), [0, 0, 1, 2, 5, 5, 6, 7])

// ---- the row, on the game's own count --------------------------------------------------------------------------------------
{
  const c = newCount()
  const row = new Row()
  assert.equal(row.read(c), null)
  const hit = (finisher = false, n = 1): Cause | null => (countHit(c, 5, finisher, n), row.read(c))
  assert.deepEqual([hit(), hit(), hit(), hit()], [null, null, null, 'combo'])
  assert.equal(row.read(c), null, 'told once')
  assert.equal(hit(true), 'finisher')
  assert.equal(row.hits, 5)
  assert.equal(hit(false, 5), 'combo', 'several at once are one cheer')
  dropCount(c)
  assert.equal(row.read(c), null)
  assert.equal(row.hits, 0, 'struck down: the row is over')
  for (let i = 0; i < 3; i++) assert.equal(hit(), null)
  // the row ends and another begins between two looks
  stepCount(c, 5)
  countHit(c, 5)
  assert.equal(row.read(c), null)
  assert.equal(row.hits, 1)
  assert.deepEqual([hit(), hit(), hit()], [null, null, 'combo'], 'and is cheered for its own length')
}

// ---- the swell -------------------------------------------------------------------------------------------------------------
for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
  const s = new Swell()
  s.update(dt)
  assert.equal(s.level, 0)
  assert.ok(s.rise(0.5))
  assert.ok(!s.rise(0.5) && !s.rise(0.6), 'not twice at once')
  assert.ok(s.rise(0.9), 'but for something much bigger')
  let top = 0
  let t = 0
  for (; t < 12 && (s.level > 0 || t === 0); t += dt) {
    s.update(dt)
    top = Math.max(top, s.level)
  }
  assert.ok(top > 0.85 && top <= 0.9, `${top}`)
  assert.ok(t > 3 && t < 6.5, `it is over after ${t} s`)
}

// ---- petals and sparks -----------------------------------------------------------------------------------------------------
useMap('ruined-plain')
const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
const l = levels(bays)
{
  const pool = new Petals(MOST)
  assert.ok(!pool.live(0))
  const n = pool.throw(1, 0.5, UPPER.to - 0.6, l.last + 2.4, 1, BURST.high, 0.4)
  assert.equal(n, BURST.high)
  assert.deepEqual([pool.from, pool.count], [0, n])
  assert.ok(pool.live(1.1) && !pool.live(9))
  let sparks = 0
  for (let i = 0; i < n; i++) {
    const born = pool.data[i * PIECE + 3]
    const life = pool.data[i * PIECE + 7]
    const a = pieceAt(pool.data, i, born)!
    const b = pieceAt(pool.data, i, born + life * 0.99)!
    const [ra, rb] = [Math.sqrt(a.x * a.x + a.z * a.z), Math.sqrt(b.x * b.x + b.z * b.z)]
    assert.ok(ra < UPPER.to && ra > UPPER.from, 'from the upper ring')
    assert.ok(rb < ra + 3 && rb > 22, `over the seats, never among the fighters (${rb})`)
    if (pool.data[i * PIECE + 10]) sparks++
    else assert.ok(b.y < a.y, 'a petal comes down')
    assert.equal(pieceAt(pool.data, i, born + life), null)
  }
  assert.ok(sparks > n * 0.2 && sparks < n * 0.6)
  for (let i = 0; i < 9; i++) pool.throw(2, 0, 47, 14, 1, BURST.high, 0.2)
  assert.ok(pool.count === MOST && pool.data.length === MOST * PIECE, 'never more than there is room for')
  assert.equal(pool.throw(3, 0, 47, 14, 1, 0, 0), 0)
}

// ---- flags -----------------------------------------------------------------------------------------------------------------
{
  const places = flagPlaces(l)
  assert.equal(places.length, FLAGS.high)
  for (const many of Object.values(FLAGS)) for (let f = 0; f < 4; f++) assert.equal(places.slice(0, many).filter((p) => p.fan === f).length, many / 4, 'as many for every side')
  for (const p of places) {
    const d = Math.sqrt(p.x * p.x + p.z * p.z)
    assert.ok(d > BOWL.wall + 0.3 && d < UPPER.from - 0.3, 'on the walkway')
  }
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
  raise(shader)
  assert.ok(shader.vertexShader.includes(`transformed.y -= ${DOWN.toFixed(1)}`) && shader.vertexShader.includes('float eUp ='), 'the shader is the one we know')
  const flags = new Flags(places, 'flame', false)
  flags.theirs = SIDES.indexOf('tide')
  assert.equal(flags.mesh.count, 0, 'nobody cheers: nothing is drawn')
  flags.update(DT, 0.8, 0, 0, 0.5)
  assert.equal(flags.mesh.count, FLAGS.medium)
  flags.update(DT, 0, 0, 0, 0.5)
  assert.equal(flags.mesh.count, 0)
  flags.dispose()
}

// ---- the crowd's voice ----------------------------------------------------------------------------------------------------
const bake = new CheerBake()
let slices = 0
while (!bake.next()) assert.ok(++slices < 60)
{
  const d = bake.data!
  assert.equal(d.length, LOOP.seconds * RATE)
  let sum = 0
  let top = 0
  let step = 0
  for (let i = 0; i < d.length; i++) {
    assert.ok(Number.isFinite(d[i]))
    sum += d[i] * d[i]
    top = Math.max(top, Math.abs(d[i]))
    if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1]))
  }
  assert.ok(top <= 0.99 && Math.sqrt(sum / d.length) > 0.12, 'loud enough, and never over')
  assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, 'no click where it comes round')
}

// ---- the plugin -----------------------------------------------------------------------------------------------------------
interface Param { value: number; sets: [number, number][]; setValueAtTime(): void; cancelScheduledValues(): void; setTargetAtTime(v: number, at: number): void }
const param = (): Param => {
  const p: Param = {
    value: 0,
    sets: [],
    setValueAtTime() {},
    cancelScheduledValues: () => void (p.sets.length = 0),
    setTargetAtTime: (v, at) => void p.sets.push([v, at]),
  }
  return p
}
const sources: { stops: number[]; loop: boolean }[] = []
let gain = param()
const page = {
  currentTime: 10,
  state: 'running',
  createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  createGain: () => ({ gain: (gain = param()), connect() {}, disconnect() {} }),
  createBiquadFilter: () => ({ type: '', frequency: param(), connect() {} }),
  createBufferSource: () => {
    const s = { stops: [] as number[], loop: false, connect() {}, start() {}, stop: (t: number) => void s.stops.push(t) }
    sources.push(s)
    return s
  },
}
const bus = { muted: false, getContext: () => page as unknown as AudioContext, output: () => ({}) as AudioNode }
{
  const s = new CheerSound(bus)
  assert.ok(!s.swell(0.5), 'not made yet: silent, never late')
  for (let i = 0; i < 60; i++) s.prepare()
  assert.ok(s.swell(0.4))
  const small = gain.sets[0][0]
  assert.ok(sources[0].loop && sources[0].stops[0] > 10, 'it ends by itself')
  assert.equal(gain.sets[gain.sets.length - 1][0], 0)
  s.swell(0.9)
  const big = gain.sets[0][0]
  assert.ok(big > small * 2 && sources.length === 1, 'the same crowd, louder')
  s.swell(0.4)
  assert.equal(gain.sets[0][0], big, 'a small cheer does not quieten a big one')
  bus.muted = true
  assert.ok(!s.swell(1))
  bus.muted = false
  s.hush()
  s.swell(0.4)
  assert.equal(sources.length, 2)
  assert.equal(gain.sets[0][0], small)
}

const own = { kit: KitRunner.prototype.update, draw: ComboHud.prototype.draw, event: CombatRunner.prototype.event }
KitRunner.prototype.update = () => undefined
ComboHud.prototype.draw = () => undefined
const stubs = [KitRunner.prototype.update, ComboHud.prototype.draw, CombatRunner.prototype.event]

const scene = new THREE.Scene()
scene.add(new THREE.DirectionalLight(0xffffff, 3), new THREE.HemisphereLight(0x8899aa, 0x443322, 1))
const camera = new THREE.PerspectiveCamera()
const me = { id: 1, role: 'player', faction: 'fire', parries: 0, alive: true }
const foe = { id: 2, role: 'raid', faction: 'water', parries: 0, alive: true }
const units = [foe, me]
const kit = Object.assign(Object.create(KitRunner.prototype), { host: { units: () => units, foe: (a: string, b: string) => a !== b } }) as KitRunner
const fight = Object.assign(Object.create(CombatRunner.prototype), { playerId: 1, mine: new Map(), events: [], time: 0 }) as CombatRunner
const hud = Object.create(ComboHud.prototype) as ComboHud
const count = newCount()
const duel = { active: true, wins: [0, 0] as [number, number], foe }
const game = { mode: 'menu', phase: 'menu', paused: false, tier: 'medium' }
const audio = Object.assign(Object.create(AudioBus.prototype), { mixer: null, ctx: page, muted: false, output: bus.output }) as AudioBus
const hooks: Record<string, () => unknown> = { duelInfo: () => duel, perfInfo: () => game, audioDebug: () => audio.getMixer() }
const ctx = {
  scene, camera, element: 'fire', hook: (n: string) => hooks[n](),
  get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
} as unknown as FeatureContext
const undo = plugin.mount!(ctx) as () => void
const tick = (): void => {
  kit.update(DT)
  stepCount(count, DT)
  hud.draw(count, 'fire', true, false)
  plugin.update!(ctx, DT)
}
const wait = (s: number): void => { for (let i = 0; i < Math.round(s / DT); i++) tick() }
const hit = (finisher = false): void => (countHit(count, 5, finisher), tick())

tick()
assert.ok(!plugin.now && scene.children.length === 2, 'nothing in the menu')
Object.assign(game, { mode: 'duel', phase: 'intro' })
wait(1)
const now = plugin.now!
assert.equal(scene.children.length, 4, 'two meshes, there from the intro on')
const drawn = (): number => (now.flags.mesh.count ? 1 : 0) + (now.bursts.mesh.geometry.instanceCount ? 1 : 0)
assert.equal(drawn(), 0)
game.phase = 'play'
for (let i = 0; i < 3; i++) hit()
assert.equal(drawn(), 0, 'three blows are no row yet')
hit()
assert.equal(now.made.combo, 1)
assert.equal(drawn(), 2)
wait(0.6)
hit(true)
assert.equal(now.made.finisher, 1)
assert.equal(now.flags.theirs, SIDES.indexOf('tide'))
wait(9)
assert.equal(drawn(), 0, 'quiet again')

me.parries++
tick()
me.parries++
fight.event('perfect-parry', 1, 2)
tick()
foe.parries++
fight.event('perfect-parry', 2, 1)
tick()
assert.deepEqual([now.made.parry, now.made.perfect], [1, 1], 'the player\'s own parries only')
fight.event('ending-blow', 1, 2)
tick()
assert.equal(now.made.finisher, 2)
assert.ok(now.sound.heard >= 4)

// the round won on time is no knockout; the round lost neither
duel.wins = [1, 0]
wait(0.3)
duel.wins = [1, 1]
foe.alive = false
wait(0.3)
assert.equal(now.made.knockout, 0)
duel.wins = [2, 1]
wait(0.3)
assert.equal(now.made.knockout, 1)
// a rematch: the score begins again
Object.assign(duel, { wins: [0, 0] })
Object.assign(me, { id: 7, parries: 0 })
wait(0.3)
assert.equal(now.made.knockout + now.made.parry, 2)

game.paused = true
const held = now.swell.level
tick()
assert.ok(held > 0 && now.swell.level === held, 'paused: it all stands still')
game.paused = false

// ---- memory: the motion graph as motion-graph.test.ts counts it, with the plugin at work in every tick
const hero = new TestHero(fighter('fire'), false)
const { body: rig, place } = hero.drive
let input!: MotionInput
rig.update = (_dt, given) => void (input = given)
hero.frame(1)
delete (rig as Partial<typeof rig>).update
const TICKS = 900
const run = (on: boolean): void => {
  for (let i = 0; i < TICKS; i++) {
    if (on) {
      // a blow every quarter of a second, every fifth a finisher, and a parry every two and a half
      if (i % 15 === 0) countHit(count, 5, i % 75 === 0)
      if (i % 150 === 70) me.parries++
      tick()
    }
    hero.state.speed = input.vz = 3.5 + 2 * Math.sin(i / 40)
    place.z += DT * hero.state.speed
    rig.graph.update(DT, input, place)
  }
}
const { process: node } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
const cost = (on: boolean): number => {
  for (let i = 0; i < 12; i++) run(on)
  const kept: number[] = []
  // (the garbage man may come round in any one stretch: the middle one of several counts)
  for (let k = 0; k < 15; k++) {
    const heap = node.memoryUsage().heapUsed
    run(on)
    kept.push((node.memoryUsage().heapUsed - heap) / TICKS)
  }
  return kept.sort((x, y) => x - y)[7]
}
const alone = cost(false)
const cheered = now.made.parry
const bytes = cost(true)
assert.equal(now.made.parry - cheered, 27 * 6, 'it was at work')
assert.ok(bytes > 0 && bytes < 6000, `${bytes} bytes a tick`)

// ---- all gone
let freed = 0
for (const { mesh } of [now.flags, now.bursts]) {
  mesh.geometry.addEventListener('dispose', () => freed++)
  mesh.material.addEventListener('dispose', () => freed++)
}
game.mode = 'menu'
plugin.onModeChange!(ctx, 'menu')
assert.ok(!plugin.now && scene.children.length === 2 && freed === 4)
Object.assign(game, { mode: 'stand' })
tick()
assert.ok(!plugin.now, 'Last Stand has no spectators')
undo()
game.mode = 'duel'
plugin.update!(ctx, DT)
assert.ok(!plugin.now)
assert.deepEqual([KitRunner.prototype.update, ComboHud.prototype.draw, CombatRunner.prototype.event], stubs, 'all is put back')
KitRunner.prototype.update = own.kit
ComboHud.prototype.draw = own.draw
console.log(`arena-spectator-cheers ok: motion graph ${alone.toFixed(0)}, with the plugin ${bytes.toFixed(0)} bytes a tick (limit 6,000)`)
