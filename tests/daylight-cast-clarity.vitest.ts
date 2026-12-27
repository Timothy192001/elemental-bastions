// Daylight cast clarity (src/features/daylight-cast-clarity): its rules, what each moment of a move draws, that it leaves
// nothing behind, and memory. `npm run test:features`
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'
import { MoveRunner, type Field } from '../src/features/charged-techniques/seam.ts'
import { PLACES } from '../src/features/combat-trails-sparks/pool.ts'
import { LOOK, RING, SPRAY } from '../src/features/combat-trails-sparks/rules.ts'
import plugin from '../src/features/daylight-cast-clarity/register.ts'
import { LEAST, Lately, MARK, MOST, ONCE, SUN, beatOf, glare, landMark, launchMark, marksLanding, sparksOf } from '../src/features/daylight-cast-clarity/rules.ts'
import type { Happening } from '../src/features/daylight-cast-clarity/show.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { impacts, setImpacts, type ImpactVisuals } from '../src/game/impact-visuals.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import type { MotionInput } from '../src/game/motion-types.ts'
import { SeismicSlamVisuals } from '../src/game/seismic-slam-visuals.ts'
import { SKIES } from '../src/game/sky.ts'
import { TechniqueRunner } from '../src/game/techniques-run.ts'
import { surfaceAt } from '../src/game/terrain.ts'

type Thing = Field['things'][number]
const DT = 1 / 60
const FOLDER = new URL('../src/features/daylight-cast-clarity/', import.meta.url)
const only = <T extends object>(proto: T, has: object): T => Object.assign(Object.create(proto) as object, has) as T
const thing = (more: object): Thing => ({ kind: 'bolt', el: 'fire', phase: 'live', x: 0, z: 1, y: 1.2, yaw: 0, vx: 0, vz: 20, half: 0.5, high: 2, r: 0.35, len: 0, pt: 0.1, ...more }) as unknown as Thing

describe('rules', () => {
  it('the dark layer goes with the sun: none of it extra at night, all of it from late gold to noon', () => {
    expect(glare(SKIES.night.sunIntensity)).toBe(0)
    expect(glare(SKIES.dusk.sunIntensity)).toBe(0)
    expect(glare(SKIES.dawn.sunIntensity)).toBeGreaterThan(0.1)
    for (const day of ['gold', 'noon', 'canyon'] as const) expect(glare(SKIES[day].sunIntensity)).toBe(1)
    for (let s = SUN.dim; s < SUN.full; s += 0.1) expect(glare(s + 0.1)).toBeGreaterThan(glare(s))
  })

  it('a bigger throw leaves a bigger mark, up to a limit', () => {
    for (const of of [launchMark, landMark]) expect(of(1)).toBeGreaterThan(of(0.4))
    expect(launchMark(99)).toBe(MARK.launch[2])
    expect(landMark(99)).toBe(MARK.land[2])
    expect(sparksOf('land', 0.5)).toBe('light')
    expect(sparksOf('hit', 1.2)).toBe('heavy')
    expect(sparksOf('block', 2)).toBe('block')
    expect([beatOf('launch'), beatOf('splash'), beatOf('gather')]).toEqual(['launch', 'land', undefined])
  })

  it('leaves a landing to the feature that marks it already', () => {
    // one on one and in the open battles bursts have marks; Stone and Tide break without one
    for (const mode of ['duel', 'trial2', 'stand']) {
      expect(marksLanding(mode, LOOK.flame, false)).toBe(false)
      expect(marksLanding(mode, LOOK.gale, true)).toBe(false)
      expect(marksLanding(mode, LOOK.tide, true)).toBe(false)
      expect(marksLanding(mode, LOOK.stone, false)).toBe(true)
      expect(marksLanding(mode, LOOK.tide, false)).toBe(true)
    }
    expect(marksLanding('siege', LOOK.flame, true)).toBe(true)
  })

  it('counts one contact once', () => {
    const l = new Lately()
    expect(l.first(0, 0, 0)).toBe(true)
    expect(l.first(0.5, 0.5, 0.05)).toBe(false)
    expect(l.first(3, 0, 0.05)).toBe(true)
    expect(l.first(0, 0, ONCE.time + 0.01)).toBe(true)
    l.clear()
    expect(l.first(0, 0, 0)).toBe(true)
  })
})

describe('the plugin', () => {
  const protos = [MoveRunner.prototype, TechniqueRunner.prototype, KitRunner.prototype, SeismicSlamVisuals.prototype]
  const names = [['draw'], ['update', 'start'], ['update', 'jab'], ['event']]
  const all = (): unknown[] => protos.flatMap((p, i) => names[i].map((n) => (p as unknown as Record<string, unknown>)[n]))
  const real = all()
  const idle = (): void => undefined
  const put = (what: (k: number) => unknown): void => {
    let k = 0
    protos.forEach((p, i) => names[i].forEach((n) => void ((p as unknown as Record<string, unknown>)[n] = what(k++))))
  }
  const bus = { blast: idle }
  const bodies = { part: (id: number, _p: string, out: THREE.Vector3) => id === 1 && !!out.set(0, 1, 0) }
  let undo = idle

  // (the real methods need a whole game: only what comes after them is looked at)
  beforeEach(() => {
    put(() => idle)
    bus.blast = idle
    setImpacts(bus as unknown as ImpactVisuals)
  })
  afterEach(() => {
    undo()
    undo = idle
    expect(all().every((f) => f === idle)).toBe(true)
    expect(bus.blast).toBe(idle)
    put((k) => real[k])
    setImpacts(null)
    vi.restoreAllMocks()
  })

  function arena(mode = 'duel') {
    const scene = new THREE.Scene()
    const sun = new THREE.DirectionalLight(0xffffff, SKIES.noon.sunIntensity)
    scene.add(sun)
    const game = { mode, phase: 'play', paused: false, tier: 'high' }
    const me = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
    const ctx = {
      scene, camera: new THREE.PerspectiveCamera(), element: 'fire',
      get mode() { return game.mode }, get phase() { return game.phase }, get paused() { return game.paused },
      player: () => me, hook: () => ({ tier: game.tier }),
    } as unknown as FeatureContext
    undo = plugin.mount!(ctx) as () => void
    const show = plugin.now!
    const things: Thing[] = []
    const runner = only(MoveRunner.prototype, { world: { things } })
    const look = only(SeismicSlamVisuals.prototype, {})
    const tick = (n = 1): void => {
      for (let i = 0; i < n; i++) {
        runner.draw()
        plugin.update!(ctx, DT)
      }
    }
    const tell = (type: string, more: Partial<Happening> = {}): void =>
      look.event({ type, el: 'fire', by: 1, x: 0, y: 1, z: 1, yaw: 0, size: 0.8, ...more } as Parameters<SeismicSlamVisuals['event']>[0], bodies as never)
    /** Sparks and marks that `go` adds. */
    const adds = (go: () => void): number[] => {
      tick(20)
      const { sparks, rings } = show.pool.made
      go()
      tick()
      return [show.pool.made.sparks - sparks, show.pool.made.rings - rings]
    }
    /** What the card is asked to draw. */
    const drawn = (): THREE.Object3D[] => scene.children.filter((o) => {
      const g = (o as THREE.Mesh).geometry
      return o.visible && g && g.drawRange.count > 0 && (g as THREE.InstancedBufferGeometry).instanceCount !== 0
    })
    tick()
    return { scene, sun, game, me, ctx, show, things, tick, tell, adds, drawn }
  }

  it('two draws under the glows, none while nothing shows, no light, and nothing on the page', () => {
    const a = arena()
    const meshes = a.scene.children.filter((o) => (o as THREE.Mesh).isMesh)
    expect(meshes.map((m) => m.renderOrder)).toEqual([2, 2])
    expect(a.scene.children).toHaveLength(3)
    // (there all the same: their programs are made behind the loading screen, not at the first throw)
    expect(meshes.map((m) => m.visible)).toEqual([true, true])
    expect(a.drawn()).toHaveLength(0)
    expect(a.show.pictures.day.value).toBe(1)
    a.sun.intensity = SKIES.night.sunIntensity
    a.tick(70)
    expect(a.show.pictures.day.value).toBe(0)
    a.tell('launch')
    a.things.push(thing({}))
    for (let i = 0; i < 10; i++) {
      a.things[0].z += 20 * DT
      a.tick()
    }
    expect(a.drawn()).toHaveLength(2)
    a.things.length = 0
    a.tick(Math.ceil(Math.max(...RING.life) / DT) + 5)
    expect(a.drawn()).toHaveLength(0)
    undo()
    undo = idle
    expect(a.scene.children).toEqual([a.sun])
    expect(plugin.now).toBeNull()
    for (const f of readdirSync(FOLDER).filter((f) => f.endsWith('.ts'))) expect(readFileSync(new URL(f, FOLDER), 'utf8'), f).not.toMatch(/document|createElement|<button|Light\(/)
  })

  it.each(['fire', 'water', 'earth', 'air'] as const)('a throw of %s marks the ground under the thrower and sparks at the hand', (el) => {
    const a = arena()
    expect(a.adds(() => a.tell('launch', { el, z: 1.4 }))).toEqual([SPRAY.light.n, 1])
    const { data } = a.show.pool
    expect([data[0], data[2]]).toEqual([0, 0])
    expect(data[1]).toBeCloseTo(surfaceAt(0, 0), 4)
    expect(data[9]).toBe({ fire: LOOK.flame, water: LOOK.tide, earth: LOOK.stone, air: LOOK.gale }[el])
    // short: gone in under three seconds
    expect(data[7]).toBeLessThan(3)
    // three lines of ice in one cast: one mark
    expect(a.adds(() => { a.tell('launch', { el }); a.tell('launch', { el }) })[1]).toBeLessThanOrEqual(1)
  })

  it('what comes down: Stone and Tide get the mark nobody gave them, and a contact told twice sparks once', () => {
    const a = arena()
    const both = 2 * Math.max(2, Math.round(SPRAY.light.n * 0.6))
    expect(a.adds(() => a.tell('break', { el: 'earth', z: 6 }))).toEqual([both, 1])
    expect(a.adds(() => a.tell('splash', { el: 'water', z: 9 }))).toEqual([both, 1])
    expect(a.adds(() => a.tell('break', { el: 'fire', z: 12 }))).toEqual([both, 0])
    expect(a.adds(() => a.tell('break', { el: 'earth', z: 15, y: MARK.high + 1 }))[1]).toBe(0)
    expect(a.adds(() => a.tell('break', { el: 'earth', z: 15, size: LEAST / 2 }))).toEqual([0, 0])
    expect(a.adds(() => {
      a.tell('hit', { z: 6 })
      a.tell('break', { z: 6 })
      impacts()!.blast('fire', 0, surfaceAt(0, 6) + 1, 6, 1)
    })).toEqual([SPRAY.light.n, 0])
    // a fist's own small flash is not a throw
    expect(a.adds(() => impacts()!.blast('fire', 0, surfaceAt(0, 9) + 1, 9, 1, 0.4))).toEqual([0, 0])
    expect(a.adds(() => a.tell('gather'))).toEqual([0, 0])
    a.game.mode = 'siege'
    a.tick()
    expect(a.adds(() => impacts()!.blast('fire', 0, surfaceAt(0, 6) + 1, 6, 0.8))[1]).toBe(1)
  })

  it("the computer's older throws too: a mark as they wind up, sparks as a shot leaves", () => {
    const a = arena()
    const unit = { id: 2, faction: 'water', x: 3, z: 5, yaw: 0, radius: 0.4, alive: true, mv: { y: 0 } }
    expect(a.adds(() => only(TechniqueRunner.prototype, {}).start(unit as never, 'daggers', 0))).toEqual([0, 1])
    expect(a.adds(() => only(KitRunner.prototype, {}).jab({ ...unit, x: -4 } as never, 'earth', 0))).toEqual([SPRAY.light.n, 1])
  })

  it('many at once are few, far ones none, and the pool never grows', () => {
    const a = arena()
    const { data } = a.show.pool
    expect(a.adds(() => { for (let i = 0; i < 40; i++) a.tell('hit', { x: i * 0.9 - 18, z: 4 }) })[0]).toBeLessThanOrEqual(MOST * SPRAY.light.n)
    expect(a.adds(() => a.tell('hit', { z: 60 }))).toEqual([0, 0])
    for (let i = 0; i < 200; i++) {
      a.tell('slam', { x: (i % 9) * 2 - 8, z: (i % 7) * 2, el: 'earth', size: 2 })
      a.tick()
    }
    expect(a.show.pool.data).toBe(data)
    expect(data).toHaveLength(PLACES * 12)
    expect(data.every(Number.isFinite)).toBe(true)
  })

  it('fewer on a slow phone and with Reduce Motion; stands still in a pause; gone with the match', () => {
    const a = arena()
    a.game.tier = 'low'
    a.tick(70)
    expect(a.adds(() => a.tell('hit', { size: 2, z: 3 }))[0]).toBe(SPRAY.heavy.n / 2)
    a.show.calm = true
    expect(a.show.pictures.calm.value).toBe(1)
    expect(a.adds(() => a.tell('hit', { size: 2, z: 6 }))[0]).toBeLessThan(SPRAY.heavy.n / 2)
    const { now } = a.show.pool
    a.game.paused = true
    a.tick(30)
    expect(a.show.pool.now).toBe(now)
    expect(a.drawn().length).toBeGreaterThan(0)
    a.game.paused = false
    a.game.phase = 'ended'
    a.tick()
    expect(a.drawn()).toHaveLength(0)
    expect(a.adds(() => a.tell('hit'))).toEqual([0, 0])
    for (const mode of ['menu', 'city', 'base']) {
      Object.assign(a.game, { mode, phase: 'play' })
      a.tick()
      expect(a.adds(() => a.tell('launch'))).toEqual([0, 0])
    }
  })

  it('a mistake of its own switches it off, told once, and never stops the fight', () => {
    const a = arena()
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.defineProperty(a.ctx, 'player', { value: () => { throw new Error('gone') } })
    expect(() => { a.tell('hit'); a.tell('hit'); a.tick(3) }).not.toThrow()
    expect(told).toHaveBeenCalledOnce()
    expect(a.show.broken).toBe(true)
    expect(a.drawn()).toHaveLength(0)
  })

  it('motion graph and plugin together stay under 6,000 bytes a tick, with throws, sparks and marks all the time', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const a = arena()
    const hero = new TestHero(fighter('water'), false)
    const { body, place } = hero.drive
    let input!: MotionInput
    body.update = (_dt, given) => void (input = given)
    hero.frame(1)
    delete (body as Partial<typeof body>).update
    for (let i = 0; i < 6; i++) a.things.push(thing({ x: i * 2 - 6, kind: i % 2 ? 'tide' : 'bolt' }))
    const { trails, pieces } = a.show.pictures
    let shown = 0
    const measure = (alone: boolean): number => {
      const run = (n: number): void => {
        for (let i = 0; i < n; i++) {
          body.update(DT, input, place)
          if (alone) continue
          for (const t of a.things) {
            t.z += t.vz * DT
            if (t.z > 14) t.z = 1
          }
          // (busier than any fight: a throw, a landing and a hit every fifth of a second)
          if (i % 12 === 0) a.tell('launch', { el: 'air' })
          if (i % 12 === 4) a.tell('break', { el: 'earth', x: (i % 7) - 3, z: 6 })
          if (i % 12 === 8) a.tell('hit', { x: (i % 5) - 2, z: 8 })
          a.tick()
          shown += trails.geometry.drawRange.count > 0 && (pieces.geometry as THREE.InstancedBufferGeometry).instanceCount > 0 ? 1 : 0
        }
      }
      run(3000)
      const kept: number[] = []
      for (let k = 0; k < 9; k++) {
        gc()
        const heap = process.memoryUsage().heapUsed
        run(600)
        kept.push((process.memoryUsage().heapUsed - heap) / 600)
      }
      return kept.sort((x, y) => x - y)[4]
    }
    const graph = measure(true)
    const both = measure(false)
    console.log(`daylight-cast-clarity: motion graph ${graph.toFixed(0)} bytes a tick alone, ${both.toFixed(0)} with the plugin beside it (${process.version})`)
    expect(shown).toBeGreaterThan(8000)
    expect(both).toBeLessThan(6000)
  }, 120_000)
})

it('original names only, in every file', () => {
  const files = readdirSync(FOLDER, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  expect(files.length).toBeGreaterThan(5)
  for (const f of files) {
    const text = readFileSync(`${f.parentPath}/${f.name}`, 'utf8')
    expect(text, f.name).not.toMatch(BANNED)
    expect(text, f.name).not.toMatch(/bend/i)
  }
})
