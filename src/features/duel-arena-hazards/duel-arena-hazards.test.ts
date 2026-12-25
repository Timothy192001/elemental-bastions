// The plugin without a picture: what a clash is, which spots wake, the pool, the buffers, the shaders' seams, and whole
// fights of one, two and three a side as the hooks tell of them. The real thing on the screen is lab/check.cjs.
// Run it with --experimental-transform-types: `src/game/ground-decals.ts` has a parameter property.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { ImpactVisuals, setImpacts } from '../../game/impact-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext } from '../types.ts'
import { ArenaFloor, type Ground } from './floor.ts'
import plugin from './register.ts'
import { CLASH, ClashEar, FLOOR, FloorPicker, KIND, MOST, MOTES, POOL, SpotPool, blowPower, burstPower, floorHash, reachOf, seenAt, spotX, spotZ, tierFrom, wakesOf, type Meeting, type Tier } from './rules.ts'
import { groundMaterial, moteMaterial, swap } from './shaders.ts'
import { hearBursts } from './watch.ts'

const test = (name: string, run: () => void): void => {
  run()
  console.log(`ok - ${name}`)
}
const FLAT: Ground = { heightAt: () => 0, clearAt: () => Infinity }
const TIERS: readonly Tier[] = ['low', 'medium', 'high']
const meeting = (power = 1, x = 0, z = 0, a: FactionId = 'flame', b: FactionId = 'stone'): Meeting => ({
  a: { side: 0, faction: a, x: x + 1, z, power, at: 0 }, b: { side: 1, faction: b, x: x - 1, z, power, at: 0 }, x, z, power,
})

test('two sides\' elements landing near each other in time and place are a clash', () => {
  const ear = new ClashEar()
  assert.equal(ear.hear(0, 0, 'flame', 0, 0, 1), null)
  const met = ear.hear(0.5, 1, 'tide', 2, 0, 0.5)!
  assert.ok(met)
  assert.deepEqual([met.x, met.z, met.power], [1, 0, 0.75])
  assert.deepEqual([met.a.faction, met.b.faction].sort(), ['flame', 'tide'])
})

test('one side alone, too late, too far or no power at all is none', () => {
  const none = (say: (e: ClashEar) => Meeting | null): void => assert.equal(say(new ClashEar()), null)
  none((e) => (e.hear(0, 0, 'flame', 0, 0, 1), e.hear(0.1, 0, 'gale', 0, 0, 1)))
  none((e) => (e.hear(0, 0, 'flame', 0, 0, 1), e.hear(0.1, 1, 'flame', 0, 0, 1)))
  none((e) => (e.hear(0, 0, 'flame', 0, 0, 1), e.hear(CLASH.window + 0.01, 1, 'tide', 0, 0, 1)))
  none((e) => (e.hear(0, 0, 'flame', 0, 0, 1), e.hear(0.1, 1, 'tide', CLASH.near + 0.1, 0, 1)))
  none((e) => (e.hear(0, 0, 'flame', 0, 0, 1), e.hear(0.1, 1, 'tide', 0, 0, 0)))
})

test('the floor rests between two clashes, however fast the blows fall', () => {
  const ear = new ClashEar()
  const at: number[] = []
  for (let i = 0; i < 600; i++) if (ear.hear(i / 30, i % 2 ? 1 : 0, i % 2 ? 'gale' : 'stone', 0, 0, 0.5)) at.push(i / 30)
  assert.ok(at.length >= 7 && at.length <= 9, String(at.length))
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= CLASH.rest)
})

test('in a melee the clash is with the nearest of the other side', () => {
  const ear = new ClashEar()
  ear.hear(0, 1, 'tide', 4, 0, 1)
  ear.hear(0.1, 1, 'tide', 1, 0, 1)
  assert.equal(ear.hear(0.2, 0, 'flame', 0, 0, 1)?.x, 0.5)
})

test('burns and small puffs are not heard; power grows and stops at 1', () => {
  assert.equal(blowPower(0.005), 0)
  assert.equal(burstPower(0.2, false), 0)
  assert.ok(burstPower(1, true) < burstPower(1, false))
  for (const f of [blowPower, (v: number) => burstPower(v * 4, false)]) {
    let was = 0
    for (let v = 0; v <= 1; v += 0.01) {
      assert.ok(f(v) >= was && f(v) <= 1)
      was = f(v)
    }
    assert.equal(f(1), 1)
  }
})

test('a harder clash wakes more of the floor, each side as much as the other', () => {
  for (const tier of TIERS) for (let p = 0; p <= 1; p += 0.05) {
    const woke: Record<string, number> = { flame: 0, stone: 0 }
    const m = meeting(p, 3.3, -7.1)
    const n = new FloorPicker().pick(m, tier, (ix, iz, x, z, f, delay) => {
      assert.equal(x, Math.fround(spotX(ix, iz)))
      assert.equal(z, Math.fround(spotZ(ix, iz)))
      const d = Math.hypot(x - m.x, z - m.z)
      assert.ok(d <= reachOf(p) + 1e-4 && Math.abs(delay - d / FLOOR.pace) < 1e-6)
      woke[f]++
      return true
    })
    assert.equal(n, wakesOf(p, tier))
    assert.ok(n >= 2 && n <= MOST[tier])
    assert.equal(woke.flame, woke.stone)
  }
  assert.ok(wakesOf(1, 'high') > wakesOf(0, 'high') && reachOf(1) > reachOf(0))
})

test('a spot without room is passed over, and a floor with none ends the search', () => {
  let asked = 0
  assert.equal(new FloorPicker().pick(meeting(), 'high', () => ++asked > 3), MOST.high)
  assert.equal(new FloorPicker().pick(meeting(), 'high', () => false), 0)
})

test('the floor sleeps in the same places in every match, and no two lie on each other', () => {
  for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j++) {
    const h = floorHash(i, j, 0)
    assert.ok(h >= 0 && h < 1 && h === floorHash(i, j, 0))
    assert.equal(Math.floor(spotX(i, j) / FLOOR.cell), i)
    assert.equal(Math.floor(spotZ(i, j) / FLOOR.cell), j)
  }
})

test('a spot comes and goes without a step', () => {
  assert.equal(seenAt(0), 0)
  assert.equal(seenAt(1), 0)
  assert.equal(seenAt(0.3), 1)
  for (const life of FLOOR.life) for (let t = 0; t < life; t += 1 / 60) assert.ok(Math.abs(seenAt((t + 1 / 60) / life) - seenAt(t / life)) < 0.14)
})

test('the pool never takes a spot twice nor cuts one short', () => {
  const pool = new SpotPool(2)
  assert.equal(pool.take(0, 0, 0, 3), 0)
  assert.equal(pool.take(0, 0, 1, 4), -1)
  assert.equal(pool.take(1, 0, 1, 4), 1)
  assert.equal(pool.take(2, 0, 2, 5), -1)
  assert.equal(pool.awake(3.5), 1)
  assert.equal(pool.take(0, 0, 3.5, 6), 0)
})

test('two draws while the floor is awake, none while it sleeps', () => {
  for (const tier of TIERS) {
    const scene = new THREE.Scene()
    const f = new ArenaFloor(scene, FLAT, tier)
    assert.deepEqual(scene.children.map((o) => o.visible), [false, false])
    assert.equal(f.clash(meeting()), MOST[tier])
    assert.deepEqual(scene.children.map((o) => o.visible), [true, true])
    assert.equal(f.awake, MOST[tier])
    assert.equal(f.spots.count, MOST[tier])
    let slept = 0
    for (let i = 0; i < 60 * 6; i++) if (f.step(1 / 60)) slept++
    assert.equal(slept, 1)
    assert.deepEqual([f.awake, f.spots.count, f.now < 6], [0, 0, true])
    assert.deepEqual(scene.children.map((o) => o.visible), [false, false])
    f.dispose()
    f.dispose()
    assert.equal(scene.children.length, 0)
    assert.equal(f.clash(meeting()), 0)
  }
})

test('clash on clash stays inside the pool', () => {
  const f = new ArenaFloor(new THREE.Scene(), FLAT, 'low')
  for (let i = 0; i < 40; i++) {
    f.clash(meeting(1, i % 7, i % 5))
    assert.ok(f.awake <= POOL.low && f.spots.count <= POOL.low)
    f.step(0.2)
  }
  assert.ok(f.clashes > 5)
})

test('what is written is the kind, the life and the motes asked for', () => {
  const living = (f: ArenaFloor): number => {
    const a = f.motes.geometry.getAttribute('aMote')
    let n = 0
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) n++
    return n
  }
  for (const faction of FACTION_IDS) {
    const f = new ArenaFloor(new THREE.Scene(), FLAT, 'high')
    const n = f.clash(meeting(0, 0, 0, faction, faction))
    const a = f.spots.geometry.getAttribute('aSpot')
    for (let i = 0; i < n; i++) assert.deepEqual([a.getY(i), a.getZ(i)], [Math.fround(FLOOR.life[KIND[faction]]), KIND[faction]])
    assert.equal(f.made[faction], n)
    assert.equal(living(f), n * MOTES.high)
  }
  const late = new ArenaFloor(new THREE.Scene(), FLAT, 'high')
  assert.equal(living(late), 0)
  const n = late.clash(meeting(0), 0.5)
  assert.equal(living(late), n * MOTES.high * 0.5)
  const calm = new ArenaFloor(new THREE.Scene(), FLAT, 'high', true)
  calm.clash(meeting())
  assert.deepEqual([living(calm), calm.motes.visible, calm.spots.visible], [0, false, true])
})

test('nothing wakes inside a wall, and a slope is followed', () => {
  const walled = new ArenaFloor(new THREE.Scene(), { heightAt: () => 0, clearAt: () => 0.1 }, 'high')
  assert.equal(walled.clash(meeting()), 0)
  assert.equal(walled.spots.visible, false)
  const hill = new ArenaFloor(new THREE.Scene(), { heightAt: (x) => x * 0.3, clearAt: () => Infinity }, 'high')
  assert.ok(hill.clash(meeting()) > 0)
  const m = new THREE.Matrix4()
  hill.spots.getMatrixAt(0, m)
  const up = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize()
  assert.ok(Math.abs(up.x + 0.3 * up.y) < 1e-5 && up.y > 0.9)
})

test('the shaders find every place in three.js\'s own that they go into', () => {
  const shared = { now: { value: 0 }, motion: { value: 1 } }
  const keys = new Set<string>()
  for (const [m, lib] of [[groundMaterial(shared), THREE.ShaderLib.standard], [moteMaterial(shared), THREE.ShaderLib.lambert]] as const) {
    const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms
    m.onBeforeCompile(s, null as unknown as THREE.WebGLRenderer)
    assert.equal((s.uniforms as Record<string, unknown>).uNow, shared.now)
    keys.add(m.customProgramCacheKey())
  }
  assert.equal(keys.size, 2)
  assert.throws(() => swap('void main() {}', '#include <gone>', ''))
})

test('a listener passes every burst on, and comes off again', () => {
  const told: string[] = []
  const on = { blast: () => void told.push('game') } as unknown as ImpactVisuals
  const own = on.blast
  const off = hearBursts(on, (el, _x, _y, _z, _s, fist) => told.push(`${el} ${fist}`))
  on.blast('fire', 0, 0, 0, 1)
  on.blast('air', 0, 0, 0, 1, 0.3)
  assert.deepEqual(told, ['game', 'fire false', 'game', 'air true'])
  off()
  assert.equal(on.blast, own)
  assert.equal(hearBursts(null, () => undefined)(), undefined)
})

// ---- a whole fight, as the hooks tell of it ---------------------------------------------------------------------------
interface Man { id: number; f: ElementId; x: number; z: number; hp: number }

function arena(size: number, mode = 'duel') {
  const men: Man[] = []
  for (let i = 0; i < size * 2; i++) men.push({ id: 10 + i, f: i < size ? 'fire' : 'water', x: (i % size) * 9, z: i < size ? 0 : 2, hp: 100 })
  const state = { mode, phase: 'play', paused: false, element: 'fire' as ElementId, active: true, men }
  const scene = new THREE.Scene()
  const hooks: Record<string, (...a: never[]) => unknown> = {
    duelInfo: () => ({ active: state.active, player: { ...men[0] } }),
    fighterSpots: () => men.slice(1).filter((m) => m.hp > 0).map(({ id, f, x, z }) => ({ id, f, x, z })),
    unit: (id: number) => men.find((m) => m.id === id) ?? null,
    perfInfo: () => ({ tier: 'high' }),
  }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(),
    renderer: { getRenderTarget: () => null, setRenderTarget: () => undefined, compile: () => undefined },
    get mode() { return state.mode }, get phase() { return state.phase }, get paused() { return state.paused }, get element() { return state.element },
    hook: (name: string, ...a: never[]) => {
      if (!hooks[name]) throw new Error(`no hook ${name}`)
      return hooks[name](...a)
    },
  } as unknown as FeatureContext
  const features = new FeatureRegistry({ './duel-arena-hazards/register.ts': { default: plugin } })
  const frames = (n: number): void => { for (let i = 0; i < n; i++) features.update(1 / 30) }
  return { state, men, scene, features, ctx, frames }
}

for (const size of [1, 2, 3]) test(`${size}v${size}: blows traded wake the floor in both elements, wherever in the arena`, () => {
  for (let pair = 0; pair < size; pair++) {
    const a = arena(size)
    a.features.mount(a.ctx)
    a.frames(8)
    assert.equal(a.scene.children.length, 2)
    a.men[pair].hp -= 12
    a.frames(6)
    assert.equal(plugin.floor?.clashes, 0, 'one side alone')
    a.men[size + pair].hp -= 12
    a.frames(6)
    assert.equal(plugin.floor?.clashes, 1)
    const { flame, tide, stone, gale } = plugin.floor!.made
    assert.ok(flame > 0 && flame === tide && stone + gale === 0)
    const m = new THREE.Matrix4()
    plugin.floor!.spots.getMatrixAt(0, m)
    assert.ok(Math.hypot(m.elements[12] - a.men[pair].x, m.elements[14] - 1) < FLOOR.reach[1])
    a.features.dispose()
    assert.equal(a.scene.children.length, 0)
  }
})

test('a move that misses counts by its burst; one high in the air does not', () => {
  const scene = new THREE.Scene()
  const game = new ImpactVisuals(scene)
  setImpacts(game)
  const own = game.blast
  const a = arena(1)
  a.features.mount(a.ctx)
  a.frames(8)
  game.blast('fire', 0, 60, 0, 1.5)
  game.blast('water', 1, 60, 0, 1.5)
  assert.equal(plugin.floor?.clashes, 0)
  game.blast('fire', 0, surfaceAt(0, 0) + 1, 0, 1.5)
  game.blast('water', 1, surfaceAt(1, 0) + 1, 0, 1.5)
  assert.equal(plugin.floor?.clashes, 1)
  // three matches on: still one listener, and it comes off whole
  for (let i = 0; i < 3; i++) {
    a.state.phase = 'menu'
    a.frames(1)
    assert.equal(plugin.floor, null)
    a.state.phase = 'play'
    a.frames(8)
  }
  a.features.dispose()
  assert.equal(game.blast, own)
  setImpacts(null)
})

test('a pause holds it still; a new round\'s full health is no blow; other modes have none of it', () => {
  const a = arena(1)
  a.features.mount(a.ctx)
  a.frames(8)
  a.men[0].hp = 60
  a.men[1].hp = 60
  a.frames(6)
  const { floor } = plugin
  assert.equal(floor?.clashes, 1)
  a.state.paused = true
  const was = floor!.now
  a.frames(30)
  assert.equal(floor!.now, was)
  a.state.paused = false
  a.frames(100)
  a.men[0].hp = a.men[1].hp = 100
  a.frames(30)
  assert.equal(floor!.clashes, 1)
  // a rematch has fighters of its own
  a.men[0].id = 77
  a.frames(12)
  assert.ok(plugin.floor && plugin.floor !== floor && a.scene.children.length === 2)
  for (const mode of ['menu', 'city', 'visit', 'base', 'siege', 'stand']) {
    a.state.mode = mode
    a.frames(3)
    assert.equal(a.scene.children.length, 0, mode)
  }
  a.features.dispose()
})

test('the names the game and the page know', () => {
  assert.equal(plugin.id, 'duel-arena-hazards')
  assert.deepEqual((['fire', 'water', 'earth', 'air'] as const).map((e) => KIND[toFaction(e)]), [0, 1, 2, 3])
  assert.equal(tierFrom('low'), 'low')
  assert.equal(tierFrom(undefined), 'medium')
})
