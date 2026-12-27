// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-impact-polish/combat-impact-polish.test.ts
// Which blow does what in which fight, that nothing piles up, trembles for long or is left behind, the sounds, and memory.
// (`npm test` runs it through tests/combat-impact-polish-plugin.vitest.ts.)
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RATE } from '../../audio/dsp.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { CityStand, RAID, RAIDERS } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeTurretVisuals } from '../../bases/siege/turrets-visuals/index.ts'
import { HIT_STOP_MAX } from '../../game/assist.ts'
import { AudioBus } from '../../game/audio.ts'
import type { Cue } from '../../game/element-sfx.ts'
import { GameFeel } from '../../game/feel.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { KICK, kickOnScreen } from '../../game/hit-feel.ts'
import { chargeNow, tellThrown } from '../../game/hold-charge.ts'
import { ImpactVisuals, setImpacts } from '../../game/impact-visuals.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { LAYER_IDS, STACKS, TAKES, bakeLayer, layerOf } from './layers.ts'
import { HitMesh } from './mesh.ts'
import { HitPool, MAJOR, PLACES, SPARKS, STRIDE } from './pool.ts'
import plugin, { impact } from './register.ts'
import {
  Breath, CAP, DOES, FACTION, HOLD, Held, LOOKS, MOST, NEAR, Pace, RANK, SHAKE, SHARE, THROWN, Tremor, Voices, WAIT,
  doesIn, fightOf, nearness, sizeOf, tierFrom, wayOf, type LookId, type Moment, type StackId,
} from './rules.ts'
import { LayerSound, type Bus } from './sound.ts'
import { around } from './wrap.ts'

interface Fs { readFileSync(p: URL, how: 'utf8'): string; readdirSync(p: URL, how: { recursive: true }): string[] }
const node = (globalThis as unknown as { process: { env: Record<string, string | undefined>; memoryUsage(): { heapUsed: number }; getBuiltinModule(n: string): Fs } }).process
const fs = node.getBuiltinModule('node:fs')
const text = (path: string): string => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const DT = 1 / 60
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`)
const LOOK_IDS = Object.keys(LOOKS) as LookId[]
const only = <T extends object>(proto: T, has: object): T => Object.assign(Object.create(proto) as object, has) as T

// ---- what happens when: one table, and nothing in it that is there already ----
{
  const modes = ['duel', 'trial', 'trial2', 'siege', 'assault', 'stand', 'city', 'menu']
  assert.deepEqual(modes.map((m) => fightOf(m, 'play')), ['duel', 'duel', 'duel', 'siege', null, null, null, null])
  assert.equal(fightOf('duel', 'intro'), null, 'not while the camera swings in')
  assert.equal(fightOf('duel', 'ending'), 'duel', 'the last blow of a match too')
  for (const [fight, does] of Object.entries(DOES)) for (const [m, d] of Object.entries(does)) assert.ok(d.look || d.sound, `${fight} ${m}`)
  const all = (what: 'look' | 'sound' | 'shake' | 'hold'): string[] => Object.entries(DOES).flatMap(([f, does]) => Object.entries(does).filter(([, d]) => d[what]).map(([m]) => `${f} ${m}`))
  // the game holds the world itself in a match, and combat-feel-hitstop on the raid's hard blows
  assert.deepEqual(all('hold'), ['raid blow'])
  // a common blow never moves the picture, but for one on the hero out in the field
  assert.deepEqual(all('shake').filter((s) => / (blow|parry|taken|cast|bolt|burst)$/.test(s)), ['raid taken'])
  for (const f of ['duel', 'siege', 'raid'] as const) assert.ok(DOES[f].heavy?.shake && DOES[f].charged!.shake! > DOES[f].heavy!.shake!, `${f}: hard ones do`)
  // in a siege every blow has sparks (combat-vfx-polish); on the Duel's field a burst has its rings, and anywhere Flame's and Stone's
  assert.equal(DOES.siege.blow?.look, undefined)
  for (const f of FACTION_IDS) {
    assert.equal(doesIn('duel', 'duel', 'burst', f)?.look, undefined)
    for (const mode of ['trial', 'trial2']) assert.equal(doesIn('duel', mode, 'burst', f)?.look, f === 'tide' || f === 'gale' ? 'floor' : undefined)
    assert.ok(doesIn('duel', 'trial', 'burst', f)?.sound)
    assert.equal(doesIn('duel', 'duel', 'heavy', f), DOES.duel.heavy)
  }
  // cannon shells and turret shots are drawn by three others: only their weight is ours
  for (const f of ['siege', 'raid'] as const) assert.ok(!DOES[f].shot?.look && DOES[f].shot?.sound && DOES[f].shot?.shake)
}
for (const id of LOOK_IDS) {
  const l = LOOKS[id]
  assert.ok(l.life <= 0.42 && l.ring <= 1.7 && l.flash <= 0.6, `${id} is short and small`)
  assert.ok(l.sparks <= SPARKS)
}
assert.ok(SHARE.low < SHARE.medium && SHARE.medium < SHARE.high)
assert.deepEqual(['low', 'high', 'ultra', undefined].map(tierFrom), ['low', 'high', 'medium', 'medium'])
assert.ok(sizeOf(false, 0) === 1 && sizeOf(true, 0) > 1 && sizeOf(false, 1) > sizeOf(false, 0.2) && sizeOf(false, 1) < 1.7)
for (const [full, none] of Object.values(NEAR)) assert.deepEqual([nearness(0, full, none), nearness(full, full, none), nearness(none, full, none)], [1, 1, 0])

// ---- the list of hits ----
{
  const p = new HitPool()
  assert.ok(p.add('star', 'tide', 1, 2, 3, 0, 0, 1, 0.5, 2, 0.5))
  assert.deepEqual([...p.data.slice(0, 3)], [1, 2, 3])
  assert.deepEqual([p.data[8], p.data[11]], [FACTION.tide, 0.5])
  near(p.data[10], LOOKS.star.flash * 2, 1e-6, 'twice as large')
  near(p.data[12], (LOOKS.star.sparks / SPARKS) / 2, 1e-6, 'half the sparks')
  assert.deepEqual([p.top, p.from, p.to], [1, 0, 0], 'one row goes to the card')
  // a barrage takes no blow's place, and a blow always finds one
  for (let i = 0; i < 200; i++) p.add('splash', 'flame', 0, 0, 0, 0, 0, 1, 0)
  assert.equal(p.made.dropped, 200 - (PLACES - MAJOR))
  assert.equal(p.data[8], FACTION.tide)
  for (let i = 0; i < 50; i++) assert.ok(p.add('front', 'gale', i, 0, 0, 0, 0, 1, 0))
  assert.equal(p.data.length, PLACES * STRIDE)
  assert.ok(p.data.every(Number.isFinite))
  // chances differ from one to the next
  assert.equal(new Set(Array.from({ length: MAJOR }, (_, i) => p.data[i * STRIDE + 9])).size, MAJOR)
  for (let i = 0; i < 60; i++) p.step(DT)
  assert.equal(p.top, 0, 'all over within a second')
  // the clock starts anew one day, and nothing comes back to life then
  for (let i = 0; i < 90; i++) {
    p.add('spill', 'stone', 0, 0, 0, 0, 1, 0, 0)
    for (let k = 0; k < 100; k++) p.step(DT)
  }
  assert.ok(p.now < 130, `${p.now}`)
  p.clear()
  for (let i = 0; i < PLACES; i++) assert.equal(p.data[i * STRIDE + 7], 0)
}
{
  const p = new Pace()
  p.step(DT)
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(() => p.ask('star')), [true, true, true, true, false, false], `a sweep through a rank: ${MOST.major} of them`)
  assert.equal(p.ask('splash'), true, 'landings are counted apart')
  // a stream that strikes in every frame
  for (const id of ['star', 'front', 'floor'] as const) {
    const q = new Pace()
    let n = 0
    for (let i = 0; i < 60; i++) {
      q.step(DT)
      if (q.ask(id)) n++
    }
    assert.ok(n <= Math.ceil(1 / WAIT[id]) && n >= 5, `${id}: ${n} a second`)
  }
}

// ---- the tremble: small, short, and it never adds up ----
for (const hz of [30, 60, 120]) {
  const t = new Tremor()
  const most = SHAKE.px
  const run = (each?: () => void): number => {
    let [frames, out] = [0, 0]
    for (let i = 0; i < hz * 2; i++) {
      each?.()
      t.step(1 / hz)
      const a = Math.max(Math.abs(t.pitch), Math.abs(t.yaw), Math.abs(t.roll))
      assert.ok(a <= most + 1e-9, `${hz} Hz: ${a}`)
      out = Math.max(out, a)
      if (a > 0) frames = i + 1
    }
    assert.ok(out > most * 0.6, 'it is felt')
    return frames / hz
  }
  t.start(1)
  assert.ok(run() < 0.26, 'over in a quarter of a second')
  assert.deepEqual([t.pitch, t.yaw, t.roll, t.left], [0, 0, 0, 0])
  // the worst barrage: no more than so many a second
  const had = t.made.shaken
  run(() => { for (let k = 0; k < 9; k++) t.start(1) })
  assert.ok(t.made.shaken - had <= Math.ceil(2 / SHAKE.rest) + 1)
  // a much harder one does not wait
  const u = new Tremor()
  u.start(0.3)
  u.step(DT)
  u.start(0.31)
  u.start(0.9)
  assert.equal(u.made.shaken, 2)
}

// ---- the hold: a frame at 60 Hz, no longer at any other rate, and a chain of quick blows is no lag ----
for (const hz of [20, 30, 60, 120]) {
  const b = new Breath()
  const dt = 1 / hz
  b.ask()
  let lost = 0
  for (let i = 0; i < hz; i++) lost += dt - b.take(dt)
  near(lost, HOLD.time * (1 - HOLD.speed), 1e-9, `${hz} Hz`)
  // the fastest hands there are
  let given = 0
  for (let i = 0; i < hz * 4; i++) {
    b.ask()
    given += b.take(dt)
  }
  assert.ok(given > 4 * 0.9, `${hz} Hz: ${given} of 4 s`)
}
assert.ok(HOLD.time < HIT_STOP_MAX / 4)

// ---- how many sounds at once ----
{
  const v = new Voices()
  const play = (id: StackId, now: number): number => {
    const n = v.ask(id, STACKS[id].length, now)
    for (let i = 0; i < n; i++) v.hold(now, now + 0.3)
    return n
  }
  assert.equal(play('heavy', 1), 3)
  assert.equal(play('heavy', 1), 0, 'sixty soldiers struck in one frame are one blow')
  assert.equal(play('tick', 1.02), 0)
  assert.equal(play('cast', 1.02), 0, 'the throw whose blow just landed')
  assert.equal(play('tick', 1.1), 1)
  assert.equal(play('heavy', 1.12), 3, 'a harder one does not wait')
  // the worst there can be
  let most = 0
  for (let i = 0; i < 1200; i++) {
    const now = 2 + i / 60
    for (const id of Object.keys(RANK) as StackId[]) play(id, now)
    most = Math.max(most, v.live(now))
  }
  assert.ok(most <= CAP.voices && most >= CAP.voices - 2, `${most}`)
}

// ---- the sounds: every faction has its own, each starts at once, none clicks or is over full ----
/** Energy of the first `s` seconds between two pitches. */
function energy(d: Float32Array, s: number, lo: number, hi: number): number {
  const n = Math.floor(s * RATE)
  let sum = 0
  for (let k = Math.max(1, Math.ceil((lo * n) / RATE)); k < Math.min(n / 2, (hi * n) / RATE); k++) {
    const w = (2 * Math.PI * k) / n
    let [re, im] = [0, 0]
    for (let i = 0; i < n && i < d.length; i++) {
      re += d[i] * Math.cos(w * i)
      im -= d[i] * Math.sin(w * i)
    }
    sum += re * re + im * im
  }
  return sum
}
const share = (d: Float32Array, s: number, lo: number, hi: number): number => energy(d, s, lo, hi) / energy(d, s, 0, RATE)
for (const id of LAYER_IDS) {
  const takes = Array.from({ length: TAKES }, (_, n) => bakeLayer(id, n))
  for (const d of takes) {
    let peak = 0
    for (const v of d) peak = Math.max(peak, Math.abs(v))
    assert.ok(peak > 0.35 && peak <= 0.96, `${id} peaks at ${peak}`)
    assert.ok(d.length / RATE <= 0.4 && Math.abs(d[d.length - 1]) < 0.01, `${id} is short and ends without a click`)
    if (!id.startsWith('tail')) assert.ok(d.findIndex((v) => Math.abs(v) > peak * 0.6) / RATE < 0.006, `${id} starts at once`)
  }
  assert.ok(takes[0].some((v, i) => v !== takes[1][i]), `${id} has two takes`)
  assert.deepEqual(bakeLayer(id, 0), takes[0])
  // what the game's own blows lack: up high for the snap, where a phone still speaks for the knock
  if (id.startsWith('snap')) assert.ok(share(takes[0], 0.02, 2000, 16000) > 0.85, `${id} is bright`)
}
assert.ok(share(bakeLayer('knock', 0), 0.06, 200, 1600) > 0.8, 'a phone has a voice for the knock')
// no faction hits harder than another to the ear
for (const [part, s] of [['snap', 0.02], ['tail', 0.2]] as const) {
  const all = FACTION_IDS.map((f) => energy(bakeLayer(`${part}-${f}`, 0), s, 2000, 12000))
  assert.ok(Math.max(...all) / Math.min(...all) < 3, `${part}: ${all.map((e) => e.toFixed(0)).join(', ')}`)
}
for (const id of Object.keys(STACKS) as StackId[]) for (const f of FACTION_IDS) for (const l of STACKS[id]) assert.ok(LAYER_IDS.includes(layerOf(l, f)))
for (const f of FACTION_IDS) for (const g of FACTION_IDS) if (f !== g) assert.ok(bakeLayer(`snap-${f}`, 0).some((v, i) => Math.abs(v - (bakeLayer(`snap-${g}`, 0)[i] ?? 0)) > 0.3), `${f} is not ${g}`)
// (what lands or trickles is not a throw)
for (const cue of ['splash', 'crumble', 'boom', 'fireHit', 'flame', 'rustle', 'thump'] satisfies Cue[]) assert.equal(THROWN[cue], undefined, cue)

class NodeStub {
  gain = { value: 0 }
  pan = { value: 0 }
  playbackRate = { value: 1 }
  buffer: { duration: number } | null = null
  onended: (() => void) | null = null
  at = -1
  to: NodeStub | null = null
  connect(o: NodeStub): NodeStub { return (this.to = o) }
  disconnect(): void { this.to = null }
  start(at: number): void { this.at = at }
}
class ContextStub {
  state = 'running'
  currentTime = 1
  sources: NodeStub[] = []
  createBuffer(_c: number, n: number, rate: number) { const d = new Float32Array(n); return { duration: n / rate, getChannelData: () => d } }
  createBufferSource() { const s = new NodeStub(); this.sources.push(s); return s }
  createGain() { return new NodeStub() }
  createStereoPanner() { return new NodeStub() }
}
{
  const ctx = new ContextStub()
  const out = new NodeStub()
  const bus = { muted: false, getContext: () => ctx, output: () => out }
  const s = new LayerSound(bus as unknown as Bus)
  assert.equal(s.play('heavy', 'stone', 1), false, 'not made yet')
  for (let i = 0; i < 40; i++) s.prepare()
  assert.ok(s.ready)
  assert.ok(s.play('heavy', 'stone', 1))
  assert.equal(ctx.sources.length, 3, 'a snap, a knock and a tail')
  assert.ok(ctx.sources.every((n) => n.at >= 1 && n.at < 1.03 && n.to!.to === out), 'as one, into the effects bus')
  assert.ok(ctx.sources.reduce((n, o) => n + o.to!.gain.value, 0) < 0.4, 'beside the game, not over it')
  const amp = ctx.sources[0].to!
  ctx.sources[0].onended?.()
  assert.equal(amp.to, null, 'and cleared away')
  ctx.currentTime = 9
  bus.muted = true
  assert.equal(s.play('heavy', 'stone', 1), false)
  bus.muted = false
  for (const state of ['suspended', 'interrupted', 'closed']) {
    ctx.state = state
    assert.equal(s.play('heavy', 'stone', 1), false, `nothing is piled up while it is ${state}`)
  }
  ctx.state = 'running'
  ctx.sources.length = 0
  assert.ok(s.play('bolt', 'gale', 0.5, -9))
  assert.equal(ctx.sources[0].to!.to!.pan.value, -0.7, 'off to the left')
  assert.equal(s.play('tick', 'gale', 0.01), false, 'too far off to be heard')
}

// ---- the way of a blow, back from the way it knocks the picture; and the charge behind it ----
for (const yaw of [0, 1, 2.5, -2]) for (const a of [0, 0.7, 2, 3, -1.2]) {
  const out = { x: 0, z: 0 }
  const [r, u] = kickOnScreen(yaw, Math.sin(a), Math.cos(a))
  wayOf(yaw, r, u, KICK.dip, out)
  near(out.x, Math.sin(a), 1e-6, 'x')
  near(out.z, Math.cos(a), 1e-6, 'z')
}
{
  const h = new Held()
  const v = { throws: 3, thrown: 0.8 }
  assert.equal(h.now(v), 0, 'a throw from before is not ours')
  v.throws++
  assert.equal(h.now(v), 0.8)
  h.step(9, v)
  assert.equal(h.now(v), 0.8, 'one late frame is no long time')
  for (let t = 0; t < Held.keep; t += 1 / 60) h.step(1 / 60, v)
  assert.equal(h.now(v), 0, 'and is forgotten')
}

// ---- stepping in and out of a method ----
{
  const proto = { f: (n: number): number => n + 1 }
  const own = proto.f
  let seen = 0
  const a = around(proto, 'f', (was, on) => (n) => { if (on()) seen++; return was(n) * 2 })
  const mine = proto.f
  const b = around(proto, 'f', (was) => (n) => was(n) * 10)
  assert.equal(proto.f(1), 40)
  a()
  assert.notEqual(proto.f, own, 'what came after us stays')
  proto.f(1)
  assert.equal(seen, 1, 'and ours looks on no more')
  b()
  assert.equal(proto.f, mine)
  // on one object: its class is left alone, and so is the object after
  const one = Object.create(proto) as typeof proto
  const c = around(one, 'f', (was) => (n) => was(n) + 100)
  assert.ok(one.f(1) > 100 && proto.f === mine)
  c()
  assert.ok(!Object.prototype.hasOwnProperty.call(one, 'f'))
}

// ---- the picture: one mesh, one material, no light; empty until a blow, and made ready before it ----
const picture = (m: HitMesh, scene: THREE.Scene): void => {
  const renderer = { getRenderTarget: () => ({ height: 600 }) } as unknown as THREE.WebGLRenderer
  m.mesh.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera(), m.mesh.geometry, m.mesh.material, null as unknown as THREE.Group)
}
{
  const scene = new THREE.Scene()
  scene.add(new THREE.DirectionalLight(0xffffff, 3), new THREE.HemisphereLight(0xffffff, 0x888888, 1))
  const pool = new HitPool()
  const m = new HitMesh(scene, pool)
  m.look()
  assert.equal(m.mesh.material.uniforms.uLit.value, 1)
  m.sync()
  assert.ok(m.mesh.visible && m.mesh.geometry.instanceCount === 0, 'in the first picture, empty: its shader is made then')
  picture(m, scene)
  assert.equal(m.mesh.visible, false, 'and out of the way after that')
  pool.add('starfront', 'stone', 0, 1, 0, 0, 0, 1, 0)
  m.sync()
  assert.deepEqual([m.mesh.visible, m.mesh.geometry.instanceCount], [true, 1], 'in the picture of its own frame')
  const buffer = (m.mesh.geometry.getAttribute('aAt') as THREE.InterleavedBufferAttribute).data
  assert.deepEqual(buffer.updateRanges.map((r) => [r.start, r.count]), [[0, STRIDE]])
  for (let i = 0; i < 60; i++) {
    pool.step(DT)
    m.sync()
  }
  assert.equal(m.mesh.visible, false)
  const triangles = m.mesh.geometry.index!.count / 3
  assert.ok(triangles < 140, `${triangles} triangles a hit`)
  m.dispose()
  assert.equal(scene.children.length, 2)
}
// what we read of the siege is private to it: it still has these names
assert.match(text('../../bases/integration/stage3/siege-world.ts'), /flying: \{ ax: number; ay: number; az: number; bx: number; by: number; bz: number; t: number; time: number; f: FactionId \}\[\]/)
assert.match(text('../../bases/integration/stage3/stage3.ts'), /private world!: SiegeWorld/)

// ---- the rules of the house, read from the files: no light, nothing on the page, no sound machine of its own, no word of
// somebody else's; and it stands alone ----
{
  const { BANNED } = (await import(new URL('../../../docs/elemental-bases/ip-audit/safe.mjs', import.meta.url).href)) as { BANNED: RegExp }
  const files = fs.readdirSync(new URL('./', import.meta.url), { recursive: true }).filter((f) => /\.\w+$/.test(f))
  assert.ok(files.includes('README.md') && files.includes('register.ts'))
  for (const f of [...files, '../../../tests/combat-impact-polish-plugin.vitest.ts']) {
    const all = text(f)
    const word = BANNED.exec(`${f}\n${all}`)
    assert.ok(!word, `${f}: ${word?.[0]}`)
    if (!f.endsWith('.ts') || /test\.ts$|^lab|^\.\./.test(f)) continue
    const no = /new (?:THREE\.)?\w*Light\(|\bdocument\b|\bwindow\b|\.style\b|innerHTML|classList|new \w*AudioContext|Math\.random|addUpdateRange\(|\/game\.ts'|from '\.\.\/(?!types\.ts|\.\.\/)/.exec(all)
    assert.ok(!no, `${f}: ${no?.[0]}`)
  }
}

// ---- the plugin itself, in every fight there is ----
// (the game's own methods are stubs here: ours stand before those, as they do before the real ones)
const real: (() => void)[] = []
const stub = <T extends object, K extends keyof T>(proto: T, name: K, f: unknown): void => {
  const own = proto[name]
  proto[name] = f as T[K]
  real.push(() => (proto[name] = own))
}
let there = true
stub(Stage3.prototype, 'targets', () => (there ? [{ id: 7, x: 0, z: 2, r: 0.45, tall: 1.8, thing: false }, { id: 8, x: 0, z: 9, r: 1.6, tall: 6, thing: true }] : []))
stub(Stage3.prototype, 'strike', (t: number) => { const met = there && (t === 7 || t === 8); there = false; return met })
stub(Stage3.prototype, 'draw', () => undefined)
stub(SiegeTurretVisuals.prototype, 'impact', () => undefined)
stub(ImpactVisuals.prototype, 'blast', () => undefined)
// (as in the game: somebody else listens to it already, on the thing itself)
const bursts = only(ImpactVisuals.prototype, {})
let others = 0
{
  const own = bursts.blast
  bursts.blast = (...a) => { others++; own.apply(bursts, a) }
}
const theirs = bursts.blast
setImpacts(bursts)
real.push(() => setImpacts(null))
stub(AudioBus.prototype, 'element', () => undefined)
interface Man { id: number; kind: string; x: number; y: number; z: number; hp: number; since: number }
type Pot = { toX: number; toY: number; toZ: number; t: number }
const defense = { health: 100, group: new THREE.Group(), raid: { raiders: [] as Man[], pots: [] as Pot[] }, walls: { shots: { impacts: [] as object[] } } }
/** what the raid does in its next step, and how long that was */
let next: () => void = () => undefined
let given = 0
const eye = new THREE.PerspectiveCamera()
stub(CityStand.prototype, 'step', (dt: number) => {
  given = dt
  // (as the city does: the camera is placed anew)
  eye.position.set(0, 2, 45)
  eye.quaternion.identity()
  eye.updateMatrixWorld()
  next()
  next = () => undefined
})
const WRAPPED: readonly (readonly [object, string])[] = [
  [GameFeel.prototype, 'kick'], [GameFeel.prototype, 'onHit'], [GameFeel.prototype, 'onPlayerHurt'], [GameFeel.prototype, 'apply'], [GameFeel.prototype, 'remove'],
  [HitConfirm.prototype, 'show'], [ReactionWords.prototype, 'show'], [ImpactVisuals.prototype, 'blast'], [bursts, 'blast'], [AudioBus.prototype, 'element'], [AudioBus.prototype, 'getMixer'],
  [Stage3.prototype, 'strike'], [Stage3.prototype, 'draw'], [SiegeTurretVisuals.prototype, 'impact'], [CityStand.prototype, 'step'],
]
const methods = (): unknown[] => WRAPPED.map(([p, n]) => (p as Record<string, unknown>)[n])
const before = methods()

const scene = new THREE.Scene()
scene.add(new THREE.DirectionalLight(0xffffff, 3))
const camera = new THREE.PerspectiveCamera()
camera.position.set(0, 2, -4)
camera.lookAt(0, 1, 0)
camera.updateMatrixWorld()
const feel = new GameFeel(camera)
const sounds = new ContextStub()
const bus = only(AudioBus.prototype, { getContext: () => sounds, output: () => new NodeStub(), muted: false })
const game = { mode: 'menu', phase: 'menu', paused: false, step: 0, siege: null as unknown, tier: 'high' }
const hooks: Record<string, () => unknown> = {
  audioDebug: () => bus.getMixer(), perfInfo: () => ({ tier: game.tier }), punchInfo: () => ({ step: game.step }), siegeMatch: () => game.siege,
  duelInfo: () => ({ foe: { id: 2 } }), fighterSpots: () => [{ id: 2, f: 'water', x: 0, z: 2 }], cityInfo: () => ({ faction: 'tide', quality: 'medium' }),
}
const ctx = {
  scene, camera, element: 'fire', renderer: { getSize: (v: THREE.Vector2) => v.set(844, 390) }, get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
  player: () => ({ x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }), hook: (n: string) => hooks[n](),
} as unknown as FeatureContext
const lights = (s: THREE.Object3D): number => { let n = 0; s.traverse((o) => void ((o as THREE.Light).isLight && n++)); return n }
const undo = plugin.mount!(ctx) as () => void
const it = impact!
picture(it.field, scene)
const tick = (n = 1): void => { for (let i = 0; i < n; i++) { plugin.update!(ctx, DT); sounds.currentTime += DT } }
const go = (mode: string, phase: string): void => {
  if (mode !== game.mode) {
    game.mode = mode
    plugin.onModeChange!(ctx, mode)
  }
  game.phase = phase
  tick()
}
const marks = only(HitConfirm.prototype, { enabled: false })
const words = only(ReactionWords.prototype, { enabled: false })
/** What `what` leads to, in a quiet moment: what was told, looks drawn, layers of sound, how hard it trembles. */
const told = (what: () => void): [string, number, number, number] => {
  tick(40)
  it.tremor.step(9)
  const [t, hits] = [{ ...it.told }, it.pool.made.hits]
  sounds.sources.length = 0
  what()
  const more = (Object.keys(it.told) as Moment[]).flatMap((m) => Array<string>(it.told[m]! - (t[m] ?? 0)).fill(m))
  const out: [string, number, number, number] = [more.join(' '), it.pool.made.hits - hits, sounds.sources.length, +it.tremor.left.toFixed(2)]
  tick()
  return out
}
const hit = (tier: 'light' | 'heavy' | 'finisher'): void => {
  const [r, u] = kickOnScreen(0, 0, 1)
  feel.onHit(tier, r, u)
  marks.show('light', 0, 1.2, 2)
}
const row = (n: number): number[] => [...it.pool.data.slice(n * STRIDE, (n + 1) * STRIDE)]
tick(400)
assert.ok(it.sound?.ready, 'the sounds are made in the menu')
assert.deepEqual(told(() => hit('heavy')), ['', 0, 0, 0], 'nothing in the menu')

// Practice, the Duel and the Trials
for (const mode of ['duel', 'trial', 'trial2']) {
  go(mode, 'intro')
  assert.deepEqual(told(() => hit('heavy')), ['', 0, 0, 0], 'nor while the camera swings in')
  go(mode, 'play')
  assert.deepEqual(told(() => hit('light')), ['blow', 1, 1, 0])
  // on the chest, on the side it came from, going the way it went
  near(row(0)[2], 1.65, 1e-3, 'in front of the body')
  near(row(0)[6], 1, 1e-3, 'away from the player')
  assert.equal(row(0)[8], FACTION.flame)
  assert.deepEqual(told(() => hit('heavy')), ['heavy', 1, 3, 0.55])
  assert.deepEqual(told(() => { feel.onBlocked(0, 0); marks.show('block', 0, 1.2, 2) }), ['', 0, 0, 0], 'a guard has its own')
  assert.deepEqual(told(() => feel.onPlayerHurt('light', 0, -KICK.dip)), ['taken', 1, 1, 0])
  assert.equal(row(0)[8], FACTION.tide, "in the foe's colour")
  assert.deepEqual(told(() => feel.onPlayerHurt('heavy', 0, -KICK.dip)), ['crushed', 1, 3, 0.7])
  assert.deepEqual(told(() => words.show('PERFECT PARRY', 0, 0, 2.4, 0)), ['parry', 1, 1, 0])
  assert.deepEqual(told(() => words.show('STEAM', 0, 0, 2.4, 0)), ['', 0, 0, 0])
  const blast = (size: number, flash?: number, el: Parameters<typeof bursts.blast>[0] = 'air'): void => bursts.blast(el, 1, 1, 3, size, flash)
  assert.deepEqual(told(() => blast(1)), ['burst', mode === 'duel' ? 0 : 1, 3, 0])
  assert.deepEqual(told(() => blast(1, undefined, 'earth')), ['burst', 0, 3, 0])
  assert.deepEqual(told(() => blast(1, 0.4)), ['', 0, 0, 0], "a fist's own flash")
  assert.deepEqual(told(() => blast(0.2)), ['', 0, 0, 0], 'too small')
  assert.deepEqual(told(() => bus.element('fire-burst', 1)), ['cast', 0, 2, 0])
  assert.deepEqual(told(() => bus.element('fire-crescent', 0.5)), ['cast', 0, 2, 0], 'a jab')
  assert.deepEqual(told(() => bus.element('ignite', 0.45)), ['', 0, 0, 0], 'a kick that lands is a blow, and told as one')
  assert.deepEqual(told(() => bus.element('fire-burst', 1.2, { x: 0, y: 0, z: 3 })), ['cast', 0, 2, 0], 'a wall goes up a few steps ahead')
  assert.deepEqual(told(() => bus.element('blade', 1, { x: 0, y: 0, z: 3 })), ['', 0, 0, 0], 'whose is that?')
  assert.deepEqual(told(() => bus.element('fire-burst', 1, { x: 0, y: 0, z: 9 }))[2], 0, 'what goes off over there is not in the hands')
  // the fist's own flame, in the frame its blow has landed
  assert.deepEqual(told(() => { hit('heavy'); bus.element('ignite', 0.8) }).slice(0, 3), ['heavy cast', 1, 3], 'is not heard twice')
  assert.deepEqual(told(() => bus.element('fireHit', 1)), ['', 0, 0, 0], 'a landing')
  tick(90)
  tellThrown(chargeNow.match, 'flame', 1)
  assert.deepEqual(told(() => undefined)[0], '')
  tellThrown(chargeNow.match, 'flame', 1)
  assert.deepEqual(told(() => hit('heavy')), ['charged', 1, 3, 0.7])
  assert.ok(row(0)[14] > LOOKS.front.ring * 1.4, 'larger by the charge')
  tick(120)
  tellThrown(chargeNow.match, 'flame', 1)
  for (let i = 0; i < 16; i++) plugin.update!(ctx, 0.1)
  assert.equal(told(() => hit('heavy'))[0], 'charged', 'ten pictures a second: 0.8 s of the match')
  tick(120)
  assert.equal(told(() => hit('heavy'))[0], 'heavy', 'the next one is not')
}
// a sweep through ten in one frame: capped to the eye, and one sound
assert.deepEqual(told(() => { for (let i = 0; i < 10; i++) hit('light') }).slice(1), [MOST.major, 1, 0])

// the picture trembles between the game's own two calls, and is as it was after them
{
  // (the game's own shake of all that went before is let out first)
  for (let i = 0; i < 9; i++) feel.apply(0.25)
  feel.remove()
  const turned = camera.quaternion.clone()
  const place = camera.position.clone()
  hit('heavy')
  let most = 0
  for (let i = 0; i < 40; i++) {
    feel.apply(DT)
    const a = (camera.quaternion.angleTo(turned) * 180) / Math.PI
    most = Math.max(most, a)
    feel.remove()
    assert.ok(camera.quaternion.angleTo(turned) < 1e-6 && camera.position.distanceTo(place) < 1e-6, 'nothing is left of it')
    tick()
  }
  assert.ok(most > 0.1 && most < 0.5, `${most} degrees, the game's own roll with it`)
}
// a pause: nothing goes on
{
  hit('heavy')
  const { now } = it.pool
  game.paused = true
  tick(30)
  assert.equal(it.pool.now, now)
  game.paused = false
  tick(60)
  assert.ok(!it.pool.top && !it.field.mesh.visible)
}

// a base siege
game.siege = { o: { attacker: 'flame', defender: 'gale', player: 'attacker' } }
go('siege', 'play')
{
  const flying: object[] = []
  const stage = only(Stage3.prototype, { world: { flying } })
  const strike = (id: number, stun = 0): void => { there = true; stage.strike(id, 10, 0, 0, 0, stun) }
  const draw = (): void => stage.draw(DT, camera, true, () => undefined)
  game.step = 1
  assert.deepEqual(told(() => strike(7)), ['blow', 0, 1, 0], 'also when it has felled them')
  assert.deepEqual(told(() => strike(99)), ['', 0, 0, 0], 'a miss is a miss')
  assert.deepEqual(told(() => strike(7, 0.45)), ['heavy', 1, 3, 0.55])
  assert.deepEqual(told(() => strike(8, 0.45)), ['heavy', 1, 3, 0.55])
  near(row(0)[2], 7.4, 1e-3, 'a turret is struck on its face')
  game.step = 4
  assert.deepEqual(told(() => strike(7)), ['heavy', 1, 3, 0.55], 'the last of a chain')
  assert.deepEqual(told(() => feel.onPlayerHurt('light', 0, 0)), ['taken', 0, 1, 0])
  assert.equal(it.info().mine, 'flame')
  // a bolt: in the frame in which it ends, once
  const bolt = (x: number, t: number): object => ({ ax: x, ay: 1, az: 9, bx: x, by: 1, bz: 2, t, time: 0.5, f: 'gale' })
  flying.push(bolt(0, 0.2))
  assert.deepEqual(told(draw), ['', 0, 0, 0], 'still in the air')
  flying[0] = bolt(0, 0.495)
  assert.deepEqual(told(draw), ['bolt', 1, 2, 0])
  assert.deepEqual([row(MAJOR)[8], row(MAJOR)[6]], [FACTION.gale, -1], 'where, whose and which way')
  for (let i = 0; i < 40; i++) flying[i] = bolt(i % 5, 0.499)
  assert.deepEqual(told(draw).slice(1), [MOST.minor, 2, 0], 'a volley: a few of them, one sound')
  flying.length = 0
  // a turret's shot: heard and felt near by, not far off
  const land = (z: number): void => SiegeTurretVisuals.prototype.impact.call({} as SiegeTurretVisuals, 'gale', 0, 0, z)
  assert.deepEqual(told(() => land(2)), ['shot', 0, 3, 1])
  assert.deepEqual(told(() => land(80)), ['shot', 0, 0, 0])
  assert.ok(told(() => land(10))[3] < 0.7)
  assert.deepEqual(told(() => bus.element('earth-slab', 1)), ['cast', 0, 2, 0], "the hero's own throw")
  assert.deepEqual(told(() => bus.element('air-cyclone', 0.9, { x: 0, y: 1, z: 0 })), ['', 0, 0, 0], 'the sound of a shot that came down is no throw')
}

// the raid on the city's walls
go('city', 'menu')
{
  const city = new THREE.Scene()
  city.add(defense.group)
  const stand = only(CityStand.prototype, { defense, walker: { state: { x: 0, y: 0, z: 50 } } })
  const frame = (what: () => void = () => undefined): void => { next = what; stand.step(DT, null as never, null, eye, false) }
  const man = (id: number, z: number, kind = 'blade'): Man => ({ id, kind, x: 0, y: 0, z, hp: 180, since: 9 })
  // (the picture of the same frame trembles already)
  const shown = (k: number): number => +(k * Math.exp(-DT / SHAKE.fade)).toFixed(2)
  const men = (defense.raid.raiders = [man(1, 60), man(2, 52), man(3, 70), man(4, 47.2, 'ram')])
  frame()
  const own = it.city!
  frame()
  assert.equal(it.city, own, 'a raid begins once')
  assert.deepEqual([it.fight, it.mine], ['raid', 'tide'])
  assert.deepEqual([own.mesh.parent, own.mesh.visible, own.mesh.geometry.instanceCount], [city, true, 0], 'its shader is made in its first picture')
  assert.deepEqual(told(() => frame()), ['', 0, 0, 0])
  assert.deepEqual(told(() => frame(() => (men[1].hp -= 40))), ['blow', 1, 1, 0])
  frame()
  assert.ok(given < DT * 0.2, 'the raid holds its breath')
  frame()
  frame()
  assert.equal(given, DT)
  assert.deepEqual(told(() => frame(() => (men[1].hp -= 64))), ['heavy', 1, 3, shown(0.7)])
  frame()
  assert.equal(given, DT, 'combat-feel-hitstop holds the hard ones')
  men[1].hp = 180
  frame()
  assert.deepEqual(told(() => frame(() => men.forEach((m) => (m.hp -= 24)))), ['', 0, 0, 0], "the garrison's arrows")
  assert.deepEqual(told(() => frame(() => { men[0].hp -= 40; men[2].hp -= 70 })).slice(0, 3), ['blow heavy', 2, 3], 'two struck at once: both seen, the hard one heard')
  assert.deepEqual(told(() => frame(() => (defense.health -= 14))), ['taken', 1, 1, shown(0.5)])
  assert.equal(row(0)[8], FACTION[RAIDERS.tide])
  near(row(0)[6], -1, 1e-3, 'from the nearest blade')
  assert.deepEqual(told(() => frame(() => (defense.health += 20)))[0], '', 'getting well is no blow')
  assert.deepEqual(told(() => frame(() => (men[3].since = 0)))[0], 'ram')
  assert.ok(told(() => frame(() => (men[3].since = 0.01)))[0] === '', 'once')
  const pot = { toX: 2, toY: 4.5, toZ: 45, t: RAID.torch.flight - DT / 2 }
  defense.raid.pots.push(pot, { ...pot, t: 0 })
  assert.deepEqual(told(() => frame(() => defense.raid.pots.splice(0, 1))).slice(0, 3), ['pot', 1, 3])
  assert.equal(row(0)[5], 1, 'it spreads where it lands')
  assert.deepEqual(told(() => frame())[0], '')
  const shell = (radius: number, source = 'cannon'): object => ({ x: 0, y: 0, z: 58, hits: 1, spec: { source, radius, faction: 'tide', look: 'frost' } })
  assert.deepEqual(told(() => frame(() => void (defense.walls.shots.impacts = [shell(5.4), shell(1), shell(9, 'player')])))[0], 'shot')
  assert.deepEqual(told(() => frame())[0], '', 'a list that stays as it is tells nothing new')
  men[0] = man(300, 51)
  men[0].hp = 50
  assert.deepEqual(told(() => frame())[0], '', 'somebody new is not somebody struck')
  assert.deepEqual(told(() => bus.element('blade', 0.8)), ['cast', 0, 2, 0], 'a throw from the wall')
  // the city's camera trembles, but not a pinned one
  it.tremor.step(9)
  it.tremor.start(1)
  stand.step(DT, null as never, null, eye, true)
  assert.ok(eye.quaternion.angleTo(new THREE.Quaternion()) < 1e-6)
  frame()
  assert.ok(eye.quaternion.angleTo(new THREE.Quaternion()) > 1e-4)
  // the base's screens lie over it and it goes on; the player leaves, and all of it is gone
  go('base', 'menu')
  assert.equal(it.fight, 'raid')
  go('city', 'menu')
  assert.equal(it.city, own)
  defense.group.removeFromParent()
  tick()
  assert.deepEqual([it.fight, it.city, city.children.length], [null, null, 0])
}

// ---- memory: the motion graph as motion-graph.test.ts counts it, with a hard blow three times a second beside it ----
{
  go('trial2', 'play')
  const hero = new TestHero(fighter('air'), false)
  const { drive } = hero
  const { body: rig, place } = drive
  let input!: MotionInput
  rig.update = (_dt, now) => void (input = now)
  hero.frame(1)
  delete (rig as Partial<typeof rig>).update
  const flying = Array.from({ length: 24 }, (_, i) => ({ ax: 0, ay: 1, az: 9, bx: 0, by: 1, bz: 2, t: 0, time: 9, f: 'gale', i }))
  const stage = only(Stage3.prototype, { world: { flying } })
  const shadow = (): void => undefined
  const run = (alone: boolean): void => {
    for (let i = 0; i < 480; i++) {
      input.vz = 3.5 + 2 * Math.sin(i / 40)
      place.z += DT * input.vz
      rig.graph.update(DT, input, place)
      if (alone) continue
      plugin.update!(ctx, DT)
      feel.remove()
      if (i % 20 === 0) hit('heavy')
      stage.draw(DT, camera, true, shadow)
      feel.apply(DT)
    }
  }
  const measure = (alone: boolean): number => {
    for (let i = 0; i < 12; i++) run(alone)
    const kept: number[] = []
    for (let k = 0; k < 15; k++) {
      const heap = node.memoryUsage().heapUsed
      run(alone)
      kept.push((node.memoryUsage().heapUsed - heap) / 480)
    }
    return kept.sort((x, y) => x - y)[7]
  }
  const alone = measure(true)
  const bytes = measure(false)
  assert.ok(bytes < 6000, `${bytes} bytes a tick`)

  // ---- it goes as it came ----
  assert.equal(lights(scene), 1, 'not one light was made')
  assert.equal(scene.children.filter((o) => (o as THREE.Mesh).isMesh).length, 1, 'one mesh, one draw')
  undo()
  assert.deepEqual(methods(), before, 'all is put back')
  assert.ok(bursts.blast === theirs && others > 0)
  assert.equal(scene.children.length, 1)
  assert.equal(impact, null)
  assert.equal(it.info().broken, false)
  for (const put of real) put()
  console.log(`combat-impact-polish ok: motion graph ${alone.toFixed(0)} bytes a tick alone, ${bytes.toFixed(0)} with the plugin beside it (limit 6,000)`)
}
