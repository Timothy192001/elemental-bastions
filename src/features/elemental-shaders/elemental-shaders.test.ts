// The plugin without a picture: a match as the hooks tell of it, a city's scene with the raid's lists, and a renderer that
// only counts. The real thing on the screen is lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CANNON_SHELLS, planRamparts, RampartSpace, WallCannons, SiegeShots, type Impact } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { FeatureRegistry } from '../registry.ts'
import type { FeatureContext } from '../types.ts'
import { CityShow } from './city.ts'
import { DuelShow } from './duel.ts'
import { CITY, DUEL, LOOKS } from './looks.ts'
import { PACE, QualityKeeper } from './quality.ts'
import plugin from './register.ts'
import { ShaderStage } from './stage.ts'

const test = (name: string, run: () => void): void => {
  run()
  console.log(`ok - ${name}`)
}
const DT = 1 / 60
const page = globalThis as unknown as { matchMedia?: (q: string) => { matches: boolean } }
const usePhone = (on: boolean): void => void (page.matchMedia = () => ({ matches: on }))
usePhone(false)

/** Counts what is asked to be compiled, and in which quality. */
function fakeRenderer(connected = { on: true }) {
  const compiled: string[] = []
  let target: THREE.WebGLRenderTarget | null = null
  const domElement = { closest: (q: string) => (q.includes('.ebct-root') ? {} : null), get isConnected() { return connected.on } }
  const r = {
    domElement, getRenderTarget: () => target, setRenderTarget: (t: typeof target) => void (target = t),
    compile: (m: THREE.Mesh) => void compiled.push(`${m.name}:${(m.material as THREE.ShaderMaterial).defines.ASTRA_HIGH}`),
  }
  return { r: r as unknown as THREE.WebGLRenderer, compiled }
}

const discs = (scene: THREE.Object3D): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] => {
  const out: ReturnType<typeof discs> = []
  scene.traverse((o) => { if (o.name.startsWith('astra-')) out.push(o as (typeof out)[number]) })
  return out
}
/** How often each material and shape is disposed of. */
function countDisposals(scene: THREE.Object3D): Map<object, number> {
  const n = new Map<object, number>()
  for (const d of discs(scene)) for (const what of [d.material, d.geometry]) {
    if (n.has(what)) continue
    n.set(what, 0)
    what.addEventListener('dispose', () => n.set(what, n.get(what)! + 1))
  }
  return n
}

function fakeMatch(mine: FactionId, theirs: FactionId) {
  const { r, compiled } = fakeRenderer()
  const scene = new THREE.Scene()
  const info = { active: true, player: { id: 1, x: 0, z: 0, hp: 200, alive: true }, foe: { id: 2, x: 0, z: 3, hp: 200, maxHp: 200, alive: true } }
  const g = { mode: 'duel', phase: 'play', paused: false, tier: 'high', asked: 0 }
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: r, hud: null, element: toElement(mine),
    get mode() { return g.mode }, get phase() { return g.phase }, get paused() { return g.paused },
    player: () => ({ x: info.player.x, y: 0, z: info.player.z, yaw: 0, hp: info.player.hp, maxHp: 200 }),
    hook(name: string) {
      if (name === 'duelInfo') return g.asked++, info
      if (name === 'fighterSpots') return [{ id: 2, f: toElement(theirs), x: 0, z: 3 }]
      if (name === 'perfInfo') return { tier: g.tier }
      throw new Error(`no hook ${name}`)
    },
  } as unknown as FeatureContext
  return { ctx, scene, info, g, compiled }
}
const run = (reg: FeatureRegistry, seconds: number, dt = DT): void => {
  for (let t = 0; t < seconds; t += dt) reg.update(dt)
}
const registry = (): FeatureRegistry => new FeatureRegistry({ './elemental-shaders/register.ts': { default: plugin } })

test('phones stay low; elsewhere slow frames take the high version away and a good spell brings it back, more slowly each time', () => {
  const onPhone = new QualityKeeper(true, 'high')
  for (let i = 0; i < 6000; i++) assert.ok(!onPhone.frame(DT))
  assert.equal(onPhone.quality, 'low')
  const q = new QualityKeeper(false, 'medium')
  const until = (dt: number, most: number): number => {
    let t = 0
    while (t < most) if ((t += dt), q.frame(dt)) return t
    return Infinity
  }
  assert.equal(q.quality, 'high')
  assert.ok(!q.frame(0.09), 'one slow frame is nothing')
  assert.equal(until(1 / 60, 30), Infinity)
  assert.ok(until(0.05, 5) < PACE.down + 0.1)
  assert.equal(q.quality, 'low')
  const first = until(DT, 400)
  assert.ok(Math.abs(first - PACE.up) < 0.1, `${first}`)
  until(0.05, 5)
  assert.ok(until(DT, 400) > PACE.up * 1.9, 'a try that failed doubles the wait')
  q.tier('low')
  assert.ok(q.frame(DT) && q.quality === 'low', "the game's Low is low at once")
  assert.equal(until(DT, 400), Infinity)
})

test('every look has a faction, and every faction its own', () => {
  const all = new Set(FACTION_IDS.flatMap((f) => [LOOKS[f].glow, LOOKS[f].burst]))
  assert.equal(all.size, 8)
})

test('a duel: a glow under each fighter, a burst of the striker\'s element where the blow lands, nothing left behind', () => {
  for (const [i, mine] of FACTION_IDS.entries()) {
    const theirs = FACTION_IDS[(i + 1) % 4]
    const { ctx, scene, info, g, compiled } = fakeMatch(mine, theirs)
    const reg = registry()
    reg.mount(ctx)
    run(reg, 0.2)
    const show = plugin.show as DuelShow
    assert.ok(show instanceof DuelShow)
    assert.equal(discs(scene).length, 2 + 2 * DUEL.bursts)
    assert.ok(compiled.some((c) => c.endsWith(':1')) && compiled.some((c) => c.endsWith(':0')), 'both versions are ready before they are needed')
    assert.equal(show.struck, 0)
    info.foe.hp -= 1
    run(reg, 0.2)
    assert.equal(show.struck, 0, 'a burn is no blow')
    info.foe.hp -= 25
    run(reg, 0.1)
    assert.equal(show.struck, 1)
    const seen = discs(scene).filter((d) => d.visible).map((d) => d.name)
    assert.ok(seen.includes(`astra-${LOOKS[mine].burst}`), seen.join())
    assert.ok(!seen.includes(`astra-${LOOKS[theirs].burst}`))
    info.player.x = 1.5
    run(reg, 0.5)
    const glow = discs(scene).find((d) => d.name === `astra-${LOOKS[mine].glow}`)!
    assert.ok(Math.abs(glow.position.x - 1.5) < 0.05, 'the glow goes with its fighter')
    run(reg, 2)
    assert.ok(discs(scene).filter((d) => d.visible).every((d) => d.name.endsWith(LOOKS[mine].glow) || d.name.endsWith(LOOKS[theirs].glow)), 'bursts end')
    // halted
    g.paused = true
    const t = glow.material.uniforms.uTime.value
    run(reg, 0.5)
    assert.equal(glow.material.uniforms.uTime.value, t)
    g.paused = false
    const gone = countDisposals(scene)
    g.mode = 'menu'
    g.phase = 'menu'
    reg.update(DT)
    assert.equal(plugin.show, null)
    assert.equal(scene.children.length, 0)
    assert.ok([...gone.values()].every((n) => n === 1), 'each once')
    reg.dispose()
  }
})

test('two of the same element have a material each', () => {
  const { ctx, scene } = fakeMatch('flame', 'flame')
  const reg = registry()
  reg.mount(ctx)
  run(reg, 0.1)
  const all = discs(scene)
  assert.equal(new Set(all.map((d) => d.material)).size, all.length)
  reg.dispose()
  assert.equal(scene.children.length, 0)
})

test('a change of quality reaches every material, and a phone never sees the high one', () => {
  const { ctx, scene } = fakeMatch('stone', 'gale')
  const reg = registry()
  reg.mount(ctx)
  run(reg, 0.1)
  const highs = (): Set<unknown> => new Set(discs(scene).map((d) => d.material.defines.ASTRA_HIGH))
  assert.deepEqual([...highs()], [1])
  run(reg, 2, 0.05)
  assert.deepEqual([...highs()], [0])
  run(reg, PACE.up + 1)
  assert.deepEqual([...highs()], [1])
  reg.dispose()
  usePhone(true)
  const p = fakeMatch('stone', 'gale')
  const again = registry()
  again.mount(p.ctx)
  run(again, 15)
  assert.ok(p.compiled.length > 0 && p.compiled.every((c) => c.endsWith(':0')))
  assert.ok(discs(p.scene).every((d) => d.material.defines.ASTRA_HIGH === 0))
  again.dispose()
  usePhone(false)
})

test('a long fight makes nothing new: the same discs, materials and uniforms, and the match is asked twenty times a second', () => {
  const { ctx, scene, info, g } = fakeMatch('tide', 'stone')
  const reg = registry()
  reg.mount(ctx)
  run(reg, 0.1)
  const before = discs(scene)
  const parts = before.map((d) => [d.geometry, d.material, d.material.uniforms, ...Object.values(d.material.uniforms), d.material.uniforms.uColor.value])
  g.asked = 0
  for (let i = 0; i < 1200; i++) {
    if (i % 15 === 0) (i % 30 ? info.foe : info.player).hp -= 2
    reg.update(DT)
  }
  assert.ok((plugin.show as DuelShow).struck > 70)
  assert.ok(g.asked <= 20 * 20 + 2, `${g.asked}`)
  const after = discs(scene)
  assert.equal(after.length, before.length)
  after.forEach((d, i) => {
    assert.equal(d, before[i])
    const now = [d.geometry, d.material, d.material.uniforms, ...Object.values(d.material.uniforms), d.material.uniforms.uColor.value]
    now.forEach((v, k) => assert.equal(v, parts[i][k]))
  })
  reg.dispose()
})

function fakeCity(faction: FactionId) {
  const connected = { on: true }
  const { r, compiled } = fakeRenderer(connected)
  const scene = new THREE.Scene()
  for (const name of ['outpost', 'city']) {
    const part = new THREE.Group()
    part.name = name
    scene.add(part)
  }
  const plan = planRamparts(starterBaseLayout(faction, 1))
  const space = new RampartSpace(plan, { ground: () => 0, colliders: [] })
  const shots = new SiegeShots({ foes: () => [], hit: () => undefined }, () => 0)
  const cannons = new WallCannons(faction, plan.bastions, shots, () => 0)
  const g = { mode: 'city', raid: null as unknown }
  const ctx = {
    scene: new THREE.Scene(), phase: 'menu', paused: false, element: 'earth', player: () => null,
    get mode() { return g.mode },
    hook(name: string) {
      if (name === 'cityRaid') return g.raid
      if (name === 'cityInfo') return { faction }
      if (name === 'visitInfo') return { tour: { base: { faction, seed: 3 } } }
      if (name === 'perfInfo') return { tier: 'medium' }
      throw new Error(`no hook ${name}`)
    },
  } as unknown as FeatureContext
  /** What three.js does first with every picture. */
  const draw = (s = scene, by = r): void => (s.onBeforeRender as (...a: unknown[]) => void)(by, s, new THREE.PerspectiveCamera(), null)
  return { ctx, scene, g, draw, compiled, shots, cannons, connected, raid: { walls: { space, shots, cannons } } }
}

test('the city: found with its first picture, landmarks of its own faction, and three.js is left as it was', () => {
  for (const mode of ['city', 'visit']) for (const f of FACTION_IDS) {
    const c = fakeCity(f)
    c.g.mode = mode
    const reg = registry()
    reg.mount(c.ctx)
    reg.update(DT)
    assert.ok(plugin.watching && !plugin.show)
    c.draw(new THREE.Scene())
    c.draw(c.scene, { domElement: { closest: () => null } } as unknown as THREE.WebGLRenderer)
    assert.ok(plugin.watching, 'another scene, another renderer')
    c.draw()
    assert.ok(!plugin.watching)
    assert.ok(!Object.prototype.hasOwnProperty.call(THREE.Scene.prototype, 'onBeforeRender'))
    run(reg, 0.2)
    assert.ok(plugin.show instanceof CityShow)
    const centre = c.scene.children.find((o) => o.name === 'city')!.children
    assert.deepEqual(centre.map((o) => o.name), [`astra-${LOOKS[f].centre}`])
    assert.equal(discs(c.scene).filter((d) => d.visible).length, 3)
    const gone = countDisposals(c.scene)
    reg.dispose()
    assert.equal(discs(c.scene).length, 0)
    assert.ok([...gone.values()].every((n) => n === 1))
  }
})

test('the raid: a flash when a cannon fires, a burst as wide as its shell where it lands, once each; arrows and splinters none', () => {
  for (const f of FACTION_IDS) {
    const c = fakeCity(f)
    const reg = registry()
    reg.mount(c.ctx)
    reg.update(DT)
    c.draw()
    reg.update(DT)
    const show = plugin.show as CityShow
    c.g.raid = c.raid
    run(reg, 0.1)
    // (a wave that is out runs to its end)
    run(reg, 4)
    assert.equal(discs(c.scene).filter((d) => d.visible && d.parent!.name !== 'city').length, 0, 'no landmarks on a battlefield')
    const gun = c.cannons.list[0]
    assert.ok(c.cannons.fire(gun))
    c.cannons.step(DT, [])
    reg.update(DT)
    assert.equal(show.made.shots, 1)
    const flash = discs(c.scene).find((d) => d.visible && d.name === `astra-${LOOKS[f].muzzle}` && d.parent!.name !== 'city')!
    assert.ok(Math.hypot(flash.position.x - gun.x, flash.position.z - gun.z) < 2.2)
    const spec = CANNON_SHELLS[f]
    const hit = (look = spec.look): Impact => ({ x: 4, y: 0.4, z: 60, hits: 1, spec: { ...spec, look } })
    c.shots.impacts.splice(0, Infinity, hit(), hit('arrow'), hit('shard'))
    run(reg, 0.2)
    assert.equal(show.made.shells, 1, 'a raid that stands still tells the same again')
    const burst = discs(c.scene).find((d) => d.visible && d.name === `astra-${LOOKS[f].burst}` && d.position.z > 55)!
    assert.ok(burst.scale.x <= spec.radius + 1e-6 && burst.scale.x > spec.radius * 0.4)
    assert.ok(burst.position.y < 0.2, 'on the ground')
    c.shots.impacts.length = 0
    run(reg, CITY.shell.lasts + 0.2)
    assert.ok(!burst.visible)
    // down from the walls: the gate and the Citadel are back at once (the centre is the Giant City's, and in its own time); and the city is closed under us
    c.g.raid = null
    run(reg, 0.1)
    assert.equal(discs(c.scene).filter((d) => d.visible && d.parent!.name !== 'city').length, 2)
    c.connected.on = false
    reg.update(DT)
    assert.equal(discs(c.scene).length, 0)
    reg.dispose()
    assert.ok(!plugin.watching)
  }
})

test('a stage is disposed of once, and does nothing after', () => {
  const s = new ShaderStage(new THREE.Scene(), 'low')
  const g = s.glow('emberVortex', 1)
  g.level = 1
  s.update(DT)
  assert.ok(g.mesh.visible)
  s.dispose()
  s.dispose()
  s.setQuality('high')
  s.update(DT)
  assert.equal(s.quality, 'low')
})

console.log('elemental shaders passed')
