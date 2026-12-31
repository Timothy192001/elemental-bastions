// The hero's breath in cold Tide air, without a picture: when a puff sets out, where it starts and goes, how soon it is gone,
// what clears it, and what a frame of it leaves for the garbage collector.
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { BaseHero } from '../src/bases/hero/index.ts'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { BreathMist } from '../src/features/astra-tide-breath-mist/mist.ts'
import { FALLBACK, measureLips } from '../src/features/astra-tide-breath-mist/mouth.ts'
import plugin, { createTideBreathMist, type WeatherLike } from '../src/features/astra-tide-breath-mist/register.ts'
import { BREATH, PUFF, PuffClock, REST, SEEN, snowfall, wispsFor } from '../src/features/astra-tide-breath-mist/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { breathAt } from '../src/game/motion-follow.ts'
import { GRAPH } from '../src/game/motion-graph.ts'

const FOLDER = 'src/features/astra-tide-breath-mist'
const DT = 1 / 60
const BREATH_S = GRAPH.breath.time

/** A walkable Tide city with a resting hero in it, snow falling, and the plugin mounted over it. */
function city(o: { faction?: string; quality?: 'low' | 'medium' | 'high' } = {}) {
  const scene = new THREE.Scene()
  const yard = new THREE.Group()
  yard.name = 'city'
  scene.add(yard)
  const world = Object.create(CityWorld.prototype) as CityWorld
  Object.assign(world, { scene, plan: { faction: o.faction ?? 'tide', seed: 5 }, quality: o.quality ?? 'medium', current: 'city' })

  const hero = Object.create(BaseHero.prototype) as BaseHero
  const root = new THREE.Group()
  root.name = 'base-hero-tide'
  const head = new THREE.Bone()
  head.name = 'Head'
  head.position.set(0, 1.6, 0)
  root.add(head)
  scene.add(root)
  // (the library's own count of breaths starts just after a puff would set out)
  const graph = { breathT: (BREATH.onset + 0.2) * BREATH_S, state: 'idle' }
  Object.assign(hero, { root, state: { speed: 0 }, captain: { animator: { motion: { body: { graph } } } } })

  const sky = { phase: 'stay', mood: 0, level: 1 }
  const uTime = { value: 0 }
  const weather: WeatherLike = { clock: sky, flakes: { parent: scene, material: { uniforms: { uTime } } } }
  let tell: (covered: boolean) => void = () => {}
  const feature = createTideBreathMist({ weather: () => weather, rooms: (t) => ((tell = t), () => {}), phone: () => false })
  const ctx = { mode: 'city', phase: 'menu', paused: false } as { mode: string; phase: string; paused: boolean }
  const off = feature.mount!(ctx as unknown as FeatureContext) as () => void
  feature.onModeChange!(ctx as unknown as FeatureContext, 'city')
  const camera = new THREE.PerspectiveCamera()
  const renderer = {} as THREE.WebGLRenderer
  const player = { x: 0, z: 0 }
  const frame = (dt = DT): void => {
    graph.breathT += dt
    uTime.value += dt
    hero.update(dt, 0)
    world.update(dt, player, camera, renderer)
    feature.update!(ctx as unknown as FeatureContext, dt)
    // (as the picture does, and the hero's own next step)
    scene.updateMatrixWorld()
  }
  const run = (seconds: number, dt = DT): void => {
    for (let t = 0; t < seconds - 1e-9; t += dt) frame(dt)
  }
  return { scene, world, hero, root, head, graph, sky, weather, feature, ctx, frame, run, off, room: (on: boolean) => tell(on), mist: () => feature.now?.mist ?? null }
}

/** Steps until the next puff has set out (at most a few breaths); the seconds it took. */
function untilPuff(c: ReturnType<typeof city>, most = BREATH_S * 3): number {
  const was = c.mist()?.released ?? 0
  for (let t = 0; t < most; t += DT) {
    c.frame()
    if ((c.mist()?.released ?? 0) > was) return t
  }
  return -1
}

// (the bodies and the city are made up here: only what this feature adds is run. Plain stubs, not spies: a spy keeps
// every call's arguments, which the allocation check would count as this feature's)
const own = { hero: BaseHero.prototype.update, city: CityWorld.prototype.update }
beforeEach(() => {
  BaseHero.prototype.update = function () {}
  CityWorld.prototype.update = function () {}
})
afterEach(() => {
  BaseHero.prototype.update = own.hero
  CityWorld.prototype.update = own.city
})

describe('astra-tide-breath-mist: the rules', () => {
  it('sets out as the chest begins to fall, on the library’s own breath curve', () => {
    const top = breathAt(BREATH.onset)
    expect(top).toBeGreaterThan(0.85)
    expect(breathAt(BREATH.onset + 0.01)).toBeLessThan(top)
    expect(breathAt(BREATH.onset - 0.06)).toBeGreaterThan(breathAt(BREATH.onset + 0.06))
  })

  it('a puff is seen less than a second, from its first wisp to its last', () => {
    expect(SEEN).toBeLessThan(1)
  })

  it('says once a breath; a long frame never says twice, nor late', () => {
    const clock = new PuffClock()
    let said = 0
    for (let t = 0; t < BREATH_S * 10; t += DT) if (clock.step(t / BREATH_S, true)) said++
    expect(said).toBe(10)
    // a frame that jumps over the moment by more than `late`, or over whole breaths, lets it go
    clock.reset()
    clock.step(1.2, true)
    expect(clock.step(2 + BREATH.onset + BREATH.late + 0.02, true)).toBe(false)
    clock.reset()
    clock.step(0.1, true)
    expect(clock.step(2.3, true)).toBe(false)
    expect(clock.step(2.31, true)).toBe(false)
    // every frame length from 1/60 s up to 0.5 s: never more than one puff for one breath
    for (const dt of [1 / 60, 1 / 30, 0.1, 0.25, 0.5]) {
      clock.reset()
      let n = 0
      for (let t = 0; t < BREATH_S * 6; t += dt) if (clock.step(t / BREATH_S, true)) n++
      expect(n).toBeLessThanOrEqual(6)
    }
  })

  it('only in Tide snowfall: not in sea mist, clear air or a passing switch-off', () => {
    expect(snowfall('tide', { phase: 'stay', mood: 0, level: 1 })).toBe(1)
    expect(snowfall('tide', { phase: 'pass', mood: 0, level: 0.4 })).toBe(0.4)
    expect(snowfall('tide', { phase: 'stay', mood: 1, level: 1 })).toBe(-1)
    expect(snowfall('tide', { phase: 'clear', mood: 0, level: 0 })).toBe(-1)
    expect(snowfall('tide', { phase: 'off', mood: 0, level: 0.8 })).toBe(-1)
    expect(snowfall('flame', { phase: 'stay', mood: 0, level: 1 })).toBe(-1)
    expect(snowfall('tide', null)).toBe(-1)
  })

  it('fewer wisps on a phone and with fewer particles, never a dot', () => {
    expect(wispsFor('high', 1)).toBe(PUFF.wisps.high)
    expect(wispsFor('low', 1)).toBe(PUFF.wisps.low)
    expect(wispsFor('high', 0.35)).toBeLessThan(PUFF.wisps.high)
    expect(wispsFor('low', 0.35)).toBe(3)
  })

  it('finds the lips in the valley between them on a face’s midline', () => {
    // a midline profile: eyes at 1.60 m, the upper lip at 62 mm below them, the seam at 70, the lower lip at 77
    const pos: number[] = []
    const part: string[] = []
    for (const y of [1.6, 1.605, 1.595]) pos.push(0.03, y, 0.06), part.push('Eyes')
    for (let d = 0.05; d <= 0.095; d += 0.001) {
      const seam = Math.abs(d - 0.07)
      const z = 0.1 - (seam < 0.004 ? 0.006 * (1 - seam / 0.004) : 0) - Math.max(0, d - 0.08) * 0.4
      pos.push(0, 1.6 - d, z)
      part.push('Skin')
    }
    // (the eyes are a mesh of their own, as on the fighters)
    const eyes = { position: pos.slice(0, 9), part: () => 'Eyes' }
    const face = { position: pos.slice(9), part: (i: number) => part[i + 3] }
    const m = measureLips([eyes, face])
    expect(m).not.toBeNull()
    expect(m!.lips[1]).toBeCloseTo(1.53, 2)
    expect(m!.lips[2]).toBeGreaterThan(0.095)
    expect(m!.eyes[1]).toBeCloseTo(1.6, 3)
  })
})

describe('astra-tide-breath-mist: in the walkable Tide city', () => {
  it('a resting hero breathes out one faint puff each breath while it snows', () => {
    const c = city()
    c.run(REST.settle + 0.1)
    expect(c.mist()).not.toBeNull()
    expect(c.mist()!.mesh.parent).toBe(c.scene)
    const before = c.mist()!.released
    c.run(BREATH_S * 4)
    const n = c.mist()!.released - before
    expect(n).toBeGreaterThanOrEqual(3)
    expect(n).toBeLessThanOrEqual(5)
    // faint: no wisp hides as much as half of what is behind it
    c.run(0.08)
    for (let i = 0; i < c.mist()!.capacity; i++) expect(c.mist()!.wisp(i)?.a ?? 0).toBeLessThan(0.5)
    c.off()
  })

  it('it starts at the lips, stays below the eyes and is gone within a second', () => {
    const c = city()
    c.run(REST.settle + 0.1)
    expect(untilPuff(c)).toBeGreaterThanOrEqual(0)
    const lips = new THREE.Vector3(0, 1.6 + FALLBACK.lipsUp, FALLBACK.lipsAhead)
    const eyes = 1.6 + FALLBACK.eyesUp
    const mist = c.mist()!
    // the wisp that just left is at the lips
    let first: { x: number; y: number; z: number } | null = null
    for (let i = 0; i < mist.capacity && !first; i++) first = mist.wisp(i)
    expect(first).not.toBeNull()
    expect(lips.distanceTo(new THREE.Vector3(first!.x, first!.y, first!.z))).toBeLessThan(0.03)
    let gone = -1
    let highest = -Infinity
    for (let t = 0; t < 1.5; t += DT) {
      c.frame()
      for (let i = 0; i < mist.capacity; i++) {
        const w = mist.wisp(i)
        if (w && w.a > 0.01) highest = Math.max(highest, w.y + 0.6 * w.r)
      }
      if (gone < 0 && mist.live === 0) gone = t + 2 * DT
    }
    expect(highest).toBeLessThan(eyes)
    expect(gone).toBeGreaterThan(0)
    expect(gone).toBeLessThan(1)
    c.off()
  })

  it('what has left the lips stays in the air when the hero turns: it trails behind', () => {
    const turnAfter = (turn: boolean): THREE.Vector3[] => {
      const c = city()
      c.run(REST.settle + 0.1)
      untilPuff(c)
      // (every wisp of it has left the lips by then)
      c.run(PUFF.burst * 1.15 + 0.03)
      const mist = c.mist()!
      // the hero turns a quarter round, quickly
      for (let k = 0; k < 12; k++) {
        if (turn) c.root.rotation.y += Math.PI / 24
        c.frame()
      }
      const at: THREE.Vector3[] = []
      for (let i = 0; i < mist.capacity; i++) {
        const w = mist.wisp(i)
        if (w) at.push(new THREE.Vector3(w.x, w.y, w.z))
      }
      c.off()
      return at
    }
    const still = turnAfter(false)
    const turned = turnAfter(true)
    expect(still.length).toBeGreaterThan(0)
    expect(turned.length).toBe(still.length)
    // the same place in the world, whichever way the head goes after they left
    for (let i = 0; i < still.length; i++) expect(turned[i].distanceTo(still[i])).toBeLessThan(1e-6)
    // and ahead of where the hero faced, so behind the way they face now
    for (const p of turned) expect(p.z).toBeGreaterThan(0.1)
  })

  it('a long frame cannot double the puff', () => {
    for (const dt of [0.05, 0.1, 0.3, 0.6]) {
      const c = city()
      c.run(REST.settle + 0.1)
      // over the moment in one long frame each time, for six breaths
      const before = c.mist()!.released
      c.run(BREATH_S * 6, dt)
      const n = c.mist()!.released - before
      expect(n).toBeLessThanOrEqual(6)
      // and never more wisps in the air than the batch has
      expect(c.mist()!.live).toBeLessThanOrEqual(c.mist()!.capacity)
      c.off()
    }
    // one frame of many seconds right after a puff: it ends what is in the air and starts nothing
    const c = city()
    c.run(REST.settle + 0.1)
    untilPuff(c)
    const was = c.mist()!.released
    c.frame(5)
    c.frame(DT)
    expect(c.mist()!.released).toBe(was)
    expect(c.mist()!.live).toBe(0)
    expect(c.mist()!.mesh.visible).toBe(false)
    c.off()
  })

  it('opening the Wardrobe clears it, and nothing comes while it is open', () => {
    const c = city()
    c.run(REST.settle + 0.1)
    untilPuff(c)
    c.frame()
    expect(c.mist()!.live).toBeGreaterThan(0)
    c.room(true)
    expect(c.mist()!.live).toBe(0)
    expect(c.mist()!.mesh.visible).toBe(false)
    const was = c.mist()!.released
    c.run(BREATH_S * 2)
    expect(c.mist()!.released).toBe(was)
    expect(c.mist()!.mesh.visible).toBe(false)
    c.room(false)
    c.run(REST.settle + BREATH_S * 1.5)
    expect(c.mist()!.released).toBeGreaterThan(was)
    c.off()
  })

  it('leaving the city clears it and takes it out of the scene', () => {
    const c = city()
    c.run(REST.settle + 0.1)
    untilPuff(c)
    const mesh = c.mist()!.mesh
    c.ctx.mode = 'menu'
    c.feature.onModeChange!(c.ctx as unknown as FeatureContext, 'menu')
    expect(c.feature.now).toBeNull()
    expect(mesh.parent).toBeNull()
    // the city taken down (its scene emptied) while still in the mode: gone too
    const d = city()
    d.run(REST.settle + 0.1)
    const m = d.mist()!.mesh
    d.scene.remove(m)
    d.feature.update!(d.ctx as unknown as FeatureContext, DT)
    expect(d.feature.now).toBeNull()
    c.off()
    d.off()
  })

  it('the end of the snowfall clears it; sea mist, the walls and other factions have none', () => {
    const c = city()
    c.run(REST.settle + 0.1)
    untilPuff(c)
    c.frame()
    expect(c.mist()!.live).toBeGreaterThan(0)
    c.sky.phase = 'clear'
    c.sky.level = 0
    c.frame()
    expect(c.mist()!.live).toBe(0)
    expect(c.mist()!.mesh.visible).toBe(false)
    let was = c.mist()!.released
    c.run(BREATH_S * 2)
    expect(c.mist()!.released).toBe(was)
    // sea mist is the other Tide mood
    c.sky.phase = 'stay'
    c.sky.level = 1
    c.sky.mood = 1
    c.run(BREATH_S * 2)
    expect(c.mist()!.released).toBe(was)
    // the weather switched off in Settings: what is there goes at once
    c.sky.mood = 0
    untilPuff(c)
    c.frame()
    expect(c.mist()!.live).toBeGreaterThan(0)
    c.sky.phase = 'off'
    c.frame()
    expect(c.mist()!.live).toBe(0)
    // up on the walls in a raid
    c.sky.phase = 'stay'
    Object.assign(c.world, { current: 'defend' })
    was = c.mist()!.released
    c.run(BREATH_S * 2)
    expect(c.mist()!.released).toBe(was)
    c.off()
    const f = city({ faction: 'flame' })
    f.run(BREATH_S * 2)
    expect(f.feature.now).toBeNull()
    expect(f.scene.getObjectByName('tide-breath-mist')).toBeUndefined()
    f.off()
  })

  it('only at rest: a walking or a moving hero shows none', () => {
    const c = city()
    ;(c.hero.state as { speed: number }).speed = 1.6
    c.run(BREATH_S * 3)
    expect(c.mist()!.released).toBe(0)
    ;(c.hero.state as { speed: number }).speed = 0
    c.graph.state = 'loco'
    c.run(BREATH_S * 2)
    expect(c.mist()!.released).toBe(0)
    c.off()
  })

  it('with Reduce motion the breath goes slower and nearer', () => {
    const reach = (calm: boolean): number => {
      const mist = new BreathMist({ wisps: 5, seed: 3 })
      const out = { read: (o: Float32Array) => (o.set([0, 1.6, 0, 0, 0, 1, 0, 1.7, 0]), true) }
      mist.release({ strength: 1, wisps: 5, calm })
      let far = 0
      for (let t = 0; t < 1; t += DT) {
        mist.update(DT, out)
        for (let i = 0; i < mist.capacity; i++) far = Math.max(far, mist.wisp(i)?.z ?? 0)
      }
      mist.dispose()
      return far
    }
    expect(reach(true)).toBeLessThan(reach(false) * 0.7)
  })

  it('unmounting gives the classes back and leaves nothing in the scene', () => {
    const update = CityWorld.prototype.update
    const c = city()
    expect(CityWorld.prototype.update).not.toBe(update)
    c.run(REST.settle + 0.1)
    c.off()
    expect(CityWorld.prototype.update).toBe(update)
    expect(c.scene.getObjectByName('tide-breath-mist')).toBeUndefined()
  })

  it('leaves far less than 2,000 bytes a tick, puffing away', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const c = city({ quality: 'high' })
    const measure = (): number => {
      let least = Infinity
      for (let k = 0; k < 4; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        c.run(BREATH_S)
        least = Math.min(least, (process.memoryUsage().heapUsed - was) / Math.round(BREATH_S / DT))
      }
      return least
    }
    c.run(BREATH_S * 4)
    const least = measure()
    expect(c.mist()!.released).toBeGreaterThan(6)
    // the same frames of this made-up city in clear air, where the feature has nothing to do: what the frame itself costs
    c.sky.phase = 'clear'
    c.run(BREATH_S)
    const idle = measure()
    c.off()
    console.info(`${least.toFixed(0)} bytes a tick puffing, ${idle.toFixed(0)} in clear air`)
    expect(least).toBeLessThan(2000)
  })
})

describe('astra-tide-breath-mist: the plugin', () => {
  it('is named for its folder and has something to run', () => {
    expect(plugin.id).toBe('astra-tide-breath-mist')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(plugin.mount && plugin.update && plugin.onModeChange).toBeTruthy()
  })

  it('uses none of the banned words, nor Math.hypot or ** in its frame code', () => {
    const files = readdirSync(FOLDER).filter((f) => f.endsWith('.ts') || f.endsWith('.md'))
    for (const f of [...files.map((f) => `${FOLDER}/${f}`), 'tests/astra-tide-breath-mist.vitest.ts']) {
      const text = readFileSync(f, 'utf8')
      expect(BANNED.test(text), f).toBe(false)
      expect(BANNED.test(f), f).toBe(false)
    }
    for (const f of ['mist.ts', 'register.ts', 'rules.ts']) {
      const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
      expect(text.includes('Math.hypot'), f).toBe(false)
      expect(/[^*/]\*\*[^*/]/.test(text.replace(/\/\*\*[\s\S]*?\*\//g, '')), f).toBe(false)
    }
  })
})
