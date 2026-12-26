// Blows, trails, guards and the timed dodge in Duel and Practice: they have to be seen on a phone, weigh something, and
// cost next to nothing. Holds the five features that draw them to one budget together, to no light and no button, and runs
// the three of their own node tests that no script named.
import { execFile } from 'node:child_process'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import type { MotionInput } from '../src/game/motion-types.ts'
import { CounterLooks } from '../src/features/combat-dodge-counter/looks.ts'
import { DuelFight } from '../src/features/combat-hit-sparks-debris/fights.ts'
import { SEEN_GLSL, pixelsPerMetre } from '../src/features/combat-hit-sparks-debris/legible.ts'
import { DebrisMesh } from '../src/features/combat-hit-sparks-debris/mesh.ts'
import { DebrisPool, F, ROW } from '../src/features/combat-hit-sparks-debris/pool.ts'
import { DUST, KINDS, LEAF, POOL, ROCK, SCRAPES, SEEN, SKID, SPARK, STREAK } from '../src/features/combat-hit-sparks-debris/rules.ts'
import { GuardLooks } from '../src/features/elemental-guard-parry/looks.ts'
import { MatchGuards } from '../src/features/elemental-guard-parry/match.ts'
import { IDLE, PERFECT, SPARK as GUARD_SPARK, SPARKS } from '../src/features/elemental-guard-parry/rules.ts'
import { Show } from '../src/features/elemental-guard-parry/show.ts'
import { Whirlpool } from '../src/features/elemental-surge-ult/whirlpool.ts'
import { STYLES, TRACKS } from '../src/features/faction-weapon-trails/rules.ts'
import { Trails, makeStrips } from '../src/features/faction-weapon-trails/trails.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 60
const flat = (): number => 0

describe('the features\u2019 own tests', () => {
  // (combat-dodge-counter and elemental-surge-ult have a file here each)
  it.concurrent.each(['combat-hit-sparks-debris', 'elemental-guard-parry', 'faction-weapon-trails'])('%s', async (name) => {
    await new Promise<void>((done, fail) =>
      execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${name}/${name}.test.ts`], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
  }, 120_000)
})

describe('what they may not bring', () => {
  const sources = import.meta.glob<string>(
    ['../src/features/{combat-hit-sparks-debris,elemental-guard-parry,faction-weapon-trails,combat-dodge-counter,elemental-surge-ult}/*.ts', '!**/*.test.ts'],
    { query: '?raw', import: 'default', eager: true },
  )
  const having = (what: RegExp): string[] => Object.entries(sources).filter(([, code]) => what.test(code)).map(([p]) => p.replace('../src/features/', ''))

  it('no light, no button, no writing over of the picture\u2019s own lamps', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(25)
    expect(having(/new (THREE\.)?(Ambient|Directional|Hemisphere|Point|Spot|RectArea)Light\(/)).toEqual([])
    expect(having(/createElement\(\s*['"]button|<button|role['"]?,\s*['"]button/)).toEqual([])
    expect(having(/\.castShadow\s*=\s*true/)).toEqual([])
  })

  it('no range made anew for each upload', () => {
    expect(having(/addUpdateRange\(/)).toEqual([])
  })
})

describe('seen on a phone', () => {
  /** The shader's own line, worked out here. */
  const grow = new Function('w', 'least', `const { min, max, sqrt } = Math; ${/return[^;]+;/.exec(SEEN_GLSL)![0]}`) as (w: number, least: number) => number
  const camera = new THREE.PerspectiveCamera(58, 844 / 390, 0.1, 100)
  const px = (height: number, far = 5): number => pixelsPerMetre({ getSize: (v: THREE.Vector2) => v.set(height * 2, height) } as never, camera) / far
  const middle = ([a, b]: readonly [number, number]): number => (a + b) / 2

  it('counts the page\u2019s pixels', () => {
    const shown = new THREE.Vector3(0, 1, -5).applyMatrix4(camera.projectionMatrix)
    expect(px(390)).toBeCloseTo((shown.y * 390) / 2, 6)
  })

  it('a spark, a chip and a leaf are wide enough at 844x390, and not blown up on a large screen', () => {
    for (const [kind, least] of [[SPARK, SEEN.thread], [STREAK, SEEN.thread], [ROCK, SEEN.chip], [LEAF, SEEN.chip]]) {
      const small = middle(KINDS[kind].size) * px(390)
      expect(small * grow(small, least), `kind ${kind}`).toBeGreaterThan(least * 0.9)
      const large = middle(KINDS[kind].size) * px(1440)
      expect(grow(large, least), `kind ${kind}`).toBeLessThan(1.35)
    }
    for (const f of FACTION_IDS) {
      const w = SPARKS[f].width * px(390)
      expect(w * grow(w, GUARD_SPARK.seen), `guard, ${f}`).toBeGreaterThan(1.3)
    }
  })

  it('a big one stays bigger than a small one, and what shrinks away does go', () => {
    let was = 0
    for (let w = 0.1; w < 12; w += 0.1) {
      const now = w * grow(w, SEEN.chip)
      expect(now).toBeGreaterThan(was)
      was = now
    }
    expect(0.001 * grow(0.001, SEEN.chip)).toBeLessThan(0.01)
  })
})

/** A duel as the hooks tell of it. */
function duel() {
  const calls: Record<string, number> = {}
  const it = {
    me: { id: 1, x: 0, z: 0, hp: 200, alive: true },
    foe: { id: 2, x: 0, z: 2, hp: 200, maxHp: 200, alive: true },
    unit: { y: 0, stunT: 0, downT: -1, grounded: true },
    struck: 0, parried: 0, calls,
  }
  const hooks: Record<string, () => unknown> = {
    duelInfo: () => ({ active: true, phase: 'fight', player: { ...it.me }, foe: { ...it.foe } }),
    fighterSpots: () => [{ id: 2, f: 'earth' }],
    unit: () => it.unit,
    guardInfo: () => ({ made: { struck: it.struck } }),
    autoBlock: () => ({ blocked: 0 }),
    botSkill: () => ({ blocks: 0, parries: 0 }),
    mixInfo: () => ({ sounds: { 'hit:parried/me': it.parried } }),
    fightInfo: () => ({ last: [] }),
    stillFoes: () => void (it.unit.stunT = 0.55),
  }
  const ctx = {
    mode: 'duel', phase: 'play', paused: false, element: 'fire', scene: new THREE.Scene(), player: () => ({ maxHp: 200 }),
    hook: (name: string) => {
      calls[name] = (calls[name] ?? 0) + 1
      return hooks[name]()
    },
  } as unknown as FeatureContext
  return { ...it, it, ctx }
}

describe('driven back by a blow', () => {
  /** Half a second after a blow of `lost`, in which the foe slides at `speed` m/s along it. */
  const slide = (lost: number, speed: number, tune: (unit: ReturnType<typeof duel>['unit']) => void = () => undefined) => {
    const d = duel()
    tune(d.unit)
    const fight = DuelFight.find(d.ctx)!
    const scrapes: { by: FactionId; z: number; dz: number; speed: number }[] = []
    let blows = 0
    const step = (n: number): void => {
      for (let i = 0; i < n; i++) {
        d.foe.z += speed * DT
        fight.update(DT, () => void blows++, (by, _x, _y, z, _dx, dz, v) => void scrapes.push({ by, z, dz, speed: v }))
      }
    }
    fight.update(DT, () => undefined, () => undefined)
    d.foe.hp -= lost
    step(60)
    return { scrapes, blows }
  }

  it('they scrape over the ground, along the way they slide, in the striker\u2019s element', () => {
    const { scrapes, blows } = slide(30, 7, (u) => void (u.stunT = 0.6))
    expect(blows).toBe(1)
    expect(scrapes.length).toBeGreaterThan(4)
    expect(scrapes.length).toBeLessThanOrEqual(SKID.most)
    for (let i = 0; i < scrapes.length; i++) {
      expect(scrapes[i]).toMatchObject({ by: 'flame', dz: 1 })
      expect(scrapes[i].speed).toBeGreaterThan(5)
      if (i) expect(scrapes[i].z - scrapes[i - 1].z).toBeGreaterThanOrEqual(SKID.each - 1e-6)
    }
  })

  it('not after a tap, not standing, not off the ground, and not when they walk away by themselves', () => {
    expect(slide(4, 7).scrapes).toEqual([])
    expect(slide(30, 0).scrapes).toEqual([])
    expect(slide(30, -7, (u) => void (u.stunT = 1)).scrapes, 'toward whoever struck').toEqual([])
    expect(slide(30, 7, (u) => void (u.grounded = false)).scrapes).toEqual([])
    expect(slide(30, 200, (u) => void (u.stunT = 1)).scrapes, 'put somewhere else').toEqual([])
    expect(slide(30, 5).scrapes.length, 'no longer reeling').toBeLessThanOrEqual(4)
  })

  it('takes its dust from the same few hundred pieces and is gone soon after', () => {
    for (const f of FACTION_IDS) {
      const pool = new DebrisPool(POOL.low, flat)
      for (let i = 0; i < 200; i++) pool.scrape(f, 0, 0, i * 0.3, 0, 1, 6)
      expect(pool.live).toBe(POOL.low)
      const kinds = new Set(Array.from({ length: pool.live }, (_, i) => pool.data[i * ROW + F.KIND]))
      expect([...kinds].sort()).toEqual([DUST, SCRAPES[f]].sort())
      for (let i = 0; i < 60 * 4; i++) pool.update(DT)
      expect(pool.live).toBe(0)
      expect(pool.data.every(Number.isFinite)).toBe(true)
    }
  })

  it('a hard blow throws bigger pieces than a light one', () => {
    const size = (hard: number): number => {
      const pool = new DebrisPool(POOL.high, flat)
      for (let i = 0; i < 10; i++) pool.burst('stone', 0, 1, 0, 0, 1, hard)
      let sum = 0
      for (let i = 0; i < pool.live; i++) sum += pool.data[i * ROW + F.SIZE]
      return sum / pool.live
    }
    expect(size(1)).toBeGreaterThan(size(0) * 1.2)
  })
})

describe('a guard is shown at once and costs nothing in between', () => {
  it('looks at the match a few times a second until something is struck', () => {
    const d = duel()
    const show = new Show(d.ctx.scene, 'low')
    const fight = MatchGuards.find(d.ctx, () => show)!
    const frames = (n: number): void => { for (let i = 0; i < n; i++) expect(fight.update(DT)).toBe(true) }
    frames(30)
    d.calls.duelInfo = 0
    frames(120)
    expect(d.calls.duelInfo).toBeLessThanOrEqual(2 / IDLE + 1)

    // what the foe lost while nobody looked does not burst the window of the parry that follows
    d.foe.hp -= 40
    d.it.struck++
    d.it.parried++
    frames(1)
    expect([...show.caught], 'in the very frame of the parry').toEqual([0, 1, 0])
    expect(show.counters).toBe(0)
    frames(2)
    expect(show.counters).toBe(0)
    // ... and a blow inside it does
    d.foe.hp -= 15
    frames(1)
    expect(show.counters).toBe(1)
    show.dispose()
    expect(d.ctx.scene.children.length).toBe(0)
  })
})

describe('the budget', () => {
  it('motion graph, sparks, trails, guard, counter ring and finisher together: under 6,000 bytes a tick', () => {
    const scene = new THREE.Scene()
    const pool = new DebrisPool(POOL.medium, flat)
    const debris = new DebrisMesh(pool, scene)
    const guard = new GuardLooks(scene, 'element')
    const ring = new CounterLooks(scene, flat)
    const whirl = new Whirlpool()
    const trails = new Trails()
    const strips = makeStrips(3)
    const at = { x: 0, y: 0, z: 0 }
    const before = scene.children.length

    const hero = new TestHero(fighter('air'), false)
    const { body, place } = hero.drive
    let input!: MotionInput
    body.update = (_dt, given) => void (input = given)
    hero.frame(1)
    delete (body as Partial<typeof body>).update

    let n = 0
    let drawn = 0
    let rows = 0
    const run = (on: boolean): void => {
      for (let i = 0; i < 480; i++) {
        input.vz = 3.5 + 2 * Math.sin(i / 40)
        place.z += DT * input.vz
        body.graph.update(DT, input, place)
        if (!on) continue
        n++
        const f = FACTION_IDS[(i >> 5) % 4]
        // three blows a second, each of them driving somebody back
        if (i % 20 === 0) pool.burst(f, 0, 1.2, 0, 0, 1, 1, 0.75)
        if (i % 20 < 10 && i % 2) pool.scrape(f, 0, 0, i * 0.01, 0, 1, 6)
        pool.update(DT)
        debris.draw()
        drawn = Math.max(drawn, debris.mesh.count)
        // a limb of each kind at full swing
        for (let k = 0; k < TRACKS.length * 6; k++) trails.now[k] = Math.sin(n * 0.35 + k)
        trails.step(DT, STYLES[f], 1, 0, 0, 0, 0)
        rows = Math.max(rows, trails.write(strips, STYLES[f], 3))
        // a parry a second, with its window open all along
        guard.step(DT)
        if (i % 60 === 0) {
          guard.shield(f, PERFECT, at, 1)
          guard.throw(f, 34, 0, 1, 0, 0, 1)
        }
        guard.ring(f, at, 0.5)
        if (i % 120 === 0) ring.open(0xffaa33)
        ring.update(DT, 0.5, i * 0.05, 0, 0, i * 0.01, false)
        if (i === 0) whirl.start(0, 0, 9, 1, flat)
        whirl.update(DT, false)
      }
    }
    const cost = (on: boolean): number => {
      for (let i = 0; i < 12; i++) run(on)
      const kept: number[] = []
      // (the garbage man may come round in any one stretch: the middle one of several counts)
      for (let k = 0; k < 15; k++) {
        const heap = process.memoryUsage().heapUsed
        run(on)
        kept.push((process.memoryUsage().heapUsed - heap) / 480)
      }
      return kept.sort((x, y) => x - y)[7]
    }
    const alone = cost(false)
    const bytes = cost(true)
    console.log(`motion graph alone ${alone.toFixed(0)} bytes a tick, with all five beside it ${bytes.toFixed(0)}`)
    expect(drawn, 'they were at work').toBeGreaterThan(40)
    expect(rows).toBeGreaterThan(100)
    expect(bytes).toBeGreaterThan(0)
    expect(bytes).toBeLessThan(6000)

    // nothing came into the scene in all of that fighting, and all of it goes
    expect(scene.children.length).toBe(before)
    let lights = 0
    scene.traverse((o) => void ((o as THREE.Light).isLight && lights++))
    expect(lights).toBe(0)
    for (const o of [debris, guard, ring, whirl]) o.dispose()
    expect(scene.children.length).toBe(0)
  }, 60_000)
})
