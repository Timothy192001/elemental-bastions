// The Arena's feel (src/features/claude-ref-arena-combat-feel): its rules, the tables it turns and turns back, and the plugin
// beside the game's own runners and hold. `npm run test:features`
import { readFileSync, readdirSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MIND } from '../src/features/arena-combat-balance/rules.ts'
import { Dials } from '../src/features/claude-ref-arena-combat-feel/dials.ts'
import plugin, { type Body } from '../src/features/claude-ref-arena-combat-feel/register.ts'
import { FLIGHT, PAUSE, POISE, Poise, SHOVE, SHOWN, flight, heels, shove } from '../src/features/claude-ref-arena-combat-feel/rules.ts'
import { modesOf } from '../src/features/registry.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { HIT_STOP_MAX } from '../src/game/assist.ts'
import { BENDS as THROWS } from '../src/game/bend.ts'
import { FIRE_AIR } from '../src/game/bending-fireair-moves.ts'
import { SHAPE } from '../src/game/bending-world.ts'
import { CombatRunner, type CombatHost } from '../src/game/combat-run.ts'
import { DUEL_PACE } from '../src/game/duel-pace.ts'
import { GameFeel } from '../src/game/feel.ts'
import { chargeNow } from '../src/game/hold-charge.ts'
import { KIT } from '../src/game/kit.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import { ReactionWords } from '../src/game/reaction-words.ts'
import { TECH } from '../src/game/techniques.ts'

const DT = 1 / 60
const FOLDER = new URL('../src/features/claude-ref-arena-combat-feel/', import.meta.url)

describe('throws fly at once', () => {
  it('the slow ones make up part of what they lack, the quick ones stay, and their order is kept', () => {
    expect(flight(17)).toBeCloseTo(22.2)
    expect(flight(25)).toBeCloseTo(27)
    for (const v of [30, 34, 42, 99]) expect(flight(v)).toBe(v)
    for (let v = 10; v < 30; v++) {
      expect(flight(v)).toBeGreaterThan(v)
      expect(flight(v)).toBeLessThan(flight(v + 1))
      expect(flight(v)).toBeLessThanOrEqual(FLIGHT.brisk)
    }
  })

  it('turns the tables on and gives every one its own number back', () => {
    const tables = { THROWS, KIT, TECH, SHAPE, FIRE_AIR, tell: MIND.tell, least: DUEL_PACE.least }
    const before = JSON.stringify(tables)
    const d = new Dials()
    expect(JSON.stringify(tables)).toBe(before)
    d.turn(true)
    d.turn(true)
    expect(THROWS.fire.neutral.speed).toBeCloseTo(24)
    expect(THROWS.air.neutral.speed).toBeCloseTo(27.6)
    expect(KIT.jab.earth.speed).toBeCloseTo(28.2)
    expect(TECH.volley.speed).toBeCloseTo(28.2)
    // Stone's slab and the two stones beside it stay together
    expect(SHAPE.slab.speed).toBeCloseTo(27)
    expect(SHAPE.shard.speed).toBe(SHAPE.slab.speed)
    // how far ahead a throw is aimed goes with how fast it is
    const ball = FIRE_AIR['fire-ball']
    const bolt = Object.values(ball.acts).flat().find((a) => a.do === 'bolt')
    expect(bolt?.do === 'bolt' && bolt.speed).toBeCloseTo(27)
    expect(ball.use?.speed).toBeCloseTo(27)
    // weight and arcs keep their pace
    expect([THROWS.earth.forward.speed, THROWS.earth.neutral.speed, THROWS.fire.air.speed, TECH.quake.speed, TECH.wheel.speed, TECH.boulder.speed, SHAPE.tide.speed]).toEqual([12, 17, 18, 12, 13, 19, 15.5])
    d.turn(false)
    expect(JSON.stringify(tables)).toBe(before)
  })

  it('leaves alone what somebody else has set in the meantime', () => {
    const was = MIND.tell.master
    const d = new Dials()
    d.turn(true)
    ;(MIND.tell as Record<string, number>).master = 0.9
    d.turn(false)
    expect(MIND.tell.master).toBe(0.9)
    ;(MIND.tell as Record<string, number>).master = was
  })

  it('a move is always shown long enough, and nobody has less time to answer the quickest foes than before', () => {
    const d = new Dials()
    const slow = THROWS.fire.neutral.speed
    const own = { ...MIND.tell }
    d.turn(true)
    for (const [skill, s] of Object.entries(MIND.tell)) {
      expect(s, skill).toBeGreaterThanOrEqual(SHOWN)
      expect(s, skill).toBeLessThanOrEqual(0.65)
    }
    expect(DUEL_PACE.least.element).toBeGreaterThanOrEqual(SHOWN)
    // from the glint to the blow, 6 m away
    expect(MIND.tell.master + 6 / THROWS.fire.neutral.speed).toBeGreaterThanOrEqual(own.master + 6 / slow)
    d.turn(false)
  })
})

describe('nobody is held for good', () => {
  const io = new Float64Array(1)
  const step = (p: Poise, stun: number, down: boolean, struck: boolean, open = false): number => {
    io[0] = stun
    p.step(DT, io, down, struck, open)
    return io[0]
  }

  /** Struck every `every` seconds with a stun of `stun`: the longest run held, and how much of the time in all. */
  const hammer = (every: number, stun: number, seconds: number, o: { open?: boolean; rules?: boolean } = {}): { longest: number; share: number } => {
    const p = new Poise()
    let left = 0
    let next = 0
    let run = 0
    let longest = 0
    let held = 0
    for (let t = 0; t < seconds; t += DT) {
      left = Math.max(0, left - DT)
      const struck = t >= next
      if (struck) {
        next += every
        left = Math.max(left, stun)
      }
      if (o.rules !== false) left = step(p, left, false, struck, !!o.open)
      run = left > POISE.flinch ? run + DT : 0
      held += left > POISE.flinch ? DT : 0
      longest = Math.max(longest, run)
    }
    return { longest, share: held / seconds }
  }

  it('a hammered button holds a foe for a second, then only checks them for a while', () => {
    expect(hammer(0.3, 0.45, 12, { rules: false }).longest).toBeGreaterThan(11)
    const now = hammer(0.3, 0.45, 12)
    expect(now.longest).toBeLessThanOrEqual(POISE.most + 0.05)
    expect(now.share).toBeLessThan(0.55)
  })

  it('one great stun, two blows, and a broken guard are worth what they were', () => {
    const p = new Poise()
    let left = 1.6
    for (let t = 0; t < 1.5; t += DT) expect((left = step(p, left - DT, false, t === 0 || Math.abs(t - 0.5) < DT / 2))).toBeGreaterThan(0)
    expect(hammer(0.3, 0.45, 5, { open: true }).longest).toBeGreaterThan(4.8)
  })

  it('a knockdown runs its course, and whoever rises into the next blow of the same run is free', () => {
    const p = new Poise()
    for (let t = 0; t < 1.4; t += DT) expect(step(p, 1.5 - t, true, t < 3 * DT)).toBeCloseTo(1.5 - t)
    expect(step(p, 0.5, false, true)).toBe(0)
    expect(p.firm).toBeCloseTo(POISE.firm)
    expect(step(p, 0.8, false, true)).toBe(POISE.flinch)
  })

  it('a breath between two blows begins a new run', () => {
    const p = new Poise()
    for (let n = 0; n < 6; n++) {
      p.step(DT, 0.4, false, true, false)
      for (let t = 0; t < 0.4; t += DT) step(p, 0.4 - t, false, false)
      for (let t = 0; t < POISE.gap + 0.05; t += DT) step(p, 0, false, false)
      expect(p.blows).toBe(0)
    }
    expect(p.firm).toBe(0)
  })
})

describe('a shove ends where it should', () => {
  const k = new Float64Array(2)
  const after = (bx: number, bz: number, ax: number, az: number, share = 1): number => {
    k[0] = bx + ax
    k[1] = bz + az
    shove(k, Float64Array.of(bx, bz), share)
    return Math.sqrt(k[0] * k[0] + k[1] * k[1])
  }

  it('one blow shoves as ever; two at once do not add up; nobody leaves the ring', () => {
    expect(after(0, 0, 12, 0)).toBeCloseTo(12)
    expect(after(12, 0, 12, 0)).toBeCloseTo(12 * SHOVE.both)
    expect(after(18, 0, 18, 0)).toBeCloseTo(SHOVE.most)
    expect(after(0, 0, 0, 40)).toBeCloseTo(SHOVE.most)
    // from the other side: it stops them
    expect(after(10, 0, -10, 0)).toBeCloseTo(0)
    // standing firm
    expect(after(0, 0, 12, 0, POISE.shoved)).toBeCloseTo(6)
    // the way it goes is kept
    after(0, 0, 30, 30)
    expect(k[0]).toBeCloseTo(k[1])
  })

  it('a stunned body digs its heels in at the end of the slide, not at its start', () => {
    const slid = (v: number): number => {
      k[0] = v
      k[1] = 0
      heels(k, DT)
      return k[0]
    }
    expect(slid(12)).toBe(12)
    expect(slid(0)).toBe(0)
    expect(slid(3)).toBeLessThan(3)
    const slide = (own: boolean): number => {
      let v = 14
      let t = 0
      for (; v > 0.5; t += DT) v = (own ? slid(v) : v) * Math.exp(-3.2 * DT)
      return t
    }
    expect(slide(true)).toBeLessThan(slide(false) * 0.75)
  })
})

// ---- the plugin --------------------------------------------------------------------------------------------------------
const offs: (() => void)[] = []
afterEach(() => {
  for (const off of offs.splice(0).reverse()) off()
  vi.restoreAllMocks()
})

const body = (id: number, role = 'defend'): Body => ({ id, faction: id < 2 ? 'water' : 'fire', role, hp: 240, x: id * 2, z: 0, kx: 0, kz: 0, alive: true, stunT: 0, downT: -1, hitsN: 0, lastWeight: 0, mv: { y: 0, grounded: true } })

/** A fight of two against two, with the game's own runner and hold and the feature beside them. */
function arena(mode = 'duel') {
  const at = { mode, phase: 'play' }
  const units = [body(0, 'player'), body(1), body(2), body(3)]
  const own = vi.spyOn(KitRunner.prototype, 'update').mockImplementation(() => {})
  const say = vi.spyOn(ReactionWords.prototype, 'update').mockImplementation(() => {})
  const words: string[] = []
  const runner = new CombatRunner({ units: () => [], player: () => null } as unknown as CombatHost)
  const feel = new GameFeel(new THREE.PerspectiveCamera())
  const spot = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
  const ctx = { get mode() { return at.mode }, get phase() { return at.phase }, player: () => spot, hook: () => null } as unknown as FeatureContext
  const off = plugin.mount?.(ctx)
  if (off) offs.push(off)
  plugin.update?.(ctx, DT)
  ReactionWords.prototype.update.call({ show: (w: string) => words.push(w) } as unknown as ReactionWords, 0, null as never, 0, 0)
  const kit = { host: { units: () => units } } as unknown as KitRunner
  return {
    at, units, runner, feel, words, ctx, off, own, say,
    info: () => plugin.info() as { freed: number; cut: number; pauses: number; dials: number } | null,
    tick() {
      KitRunner.prototype.update.call(kit, DT)
      runner.update(DT)
    },
    /** as `hurtFighter` leaves a fighter */
    strike(b: Body, stun: number, kx: number, weight: number, damage = 5) {
      b.hitsN++
      b.lastWeight = weight
      b.hp -= damage
      b.stunT = Math.max(b.stunT, stun)
      b.kx += kx
    },
  }
}

describe('the plugin', () => {
  it('is found by its folder, runs in the Arena alone and gives everything back', () => {
    const before = JSON.stringify([THROWS, KIT.jab, SHAPE.slab, MIND.tell])
    const { update } = CombatRunner.prototype
    const { onHit, onPlayerHurt } = GameFeel.prototype
    expect(plugin.id).toBe('claude-ref-arena-combat-feel')
    expect(modesOf(plugin)).toEqual(['duel'])
    const a = arena('siege')
    expect(a.info()?.dials).toBe(0)
    expect(JSON.stringify([THROWS, KIT.jab, SHAPE.slab, MIND.tell])).toBe(before)
    a.at.mode = 'duel'
    plugin.update?.(a.ctx, DT)
    expect(a.info()?.dials).toBeGreaterThan(15)
    // the fight is left: at once, before anything else reads a table
    a.at.mode = 'menu'
    plugin.onModeChange?.(a.ctx, 'menu')
    expect(JSON.stringify([THROWS, KIT.jab, SHAPE.slab, MIND.tell])).toBe(before)
    a.at.mode = 'duel'
    plugin.update?.(a.ctx, DT)
    a.off?.()
    expect(plugin.info()).toBeNull()
    expect(JSON.stringify([THROWS, KIT.jab, SHAPE.slab, MIND.tell])).toBe(before)
    expect(CombatRunner.prototype.update).toBe(update)
    expect(GameFeel.prototype.onHit).toBe(onHit)
    expect(GameFeel.prototype.onPlayerHurt).toBe(onPlayerHurt)
  })

  it('frees a foe from a hammered button, says so once, and leaves the others alone', () => {
    const a = arena()
    const [, foe, other] = a.units
    let run = 0
    let longest = 0
    for (let i = 0; i < 60 * 2; i++) {
      foe.stunT = Math.max(0, foe.stunT - DT)
      if (i % 18 === 0) a.strike(foe, 0.45, 2, 0.3)
      a.tick()
      run = foe.stunT > POISE.flinch ? run + DT : 0
      longest = Math.max(longest, run)
    }
    expect(longest).toBeLessThanOrEqual(POISE.most + 0.05)
    expect(a.words).toEqual(['STEADY'])
    expect(a.info()?.freed).toBe(1)
    expect(other).toEqual(body(2))
  })

  it('cuts two shoves of one moment, and brakes only who is stunned', () => {
    const a = arena()
    const [, foe, ally] = a.units
    a.tick()
    a.strike(foe, 0.4, 12, 0.5)
    a.tick()
    a.strike(foe, 0.4, 12, 0.5)
    a.tick()
    expect(foe.kx).toBeCloseTo(12 * SHOVE.both)
    // (a lunge goes over the same numbers)
    foe.kx = ally.kx = 3
    ally.stunT = 0
    a.tick()
    expect(foe.kx).toBeLessThan(3)
    expect(ally.kx).toBe(3)
  })

  it('a gust that is no blow carries nobody faster either, but a charge of their own does', () => {
    const a = arena()
    const [, foe, ally] = a.units
    a.tick()
    foe.stunT = 0.4
    foe.kx = ally.kx = 30
    a.tick()
    expect(foe.kx).toBeCloseTo(SHOVE.most)
    expect(ally.kx).toBe(30)
    expect(a.info()?.pauses).toBe(0)
  })

  it('holds a breath for heavy blows of the player and on the player, never for others or light ones, never for long', () => {
    const a = arena()
    const [me, foe, ally] = a.units
    const stop = vi.spyOn(a.feel, 'hitStop')
    a.tick()
    a.feel.onHit('light', 0, 0)
    a.strike(foe, 0, 0, 0.3)
    a.tick()
    a.strike(ally, 0.5, 5, 1.4) // (somebody else's)
    a.tick()
    expect(a.info()?.pauses).toBe(0)
    a.feel.onHit('medium', 0, 0)
    a.strike(foe, 0.3, 5, PAUSE.heavy)
    a.tick()
    expect(stop).toHaveBeenLastCalledWith(PAUSE.dealt)
    // (with a team fighter's 240 health the game calls a blow of 30 light)
    a.feel.onHit('light', 0, 0)
    a.strike(foe, 0, 5, 0.05, 30)
    a.tick()
    expect(a.info()?.pauses).toBe(2)
    a.feel.onPlayerHurt('heavy', 0, 0)
    a.strike(me, 0.5, 5, 1.2)
    a.tick()
    expect(stop).toHaveBeenLastCalledWith(PAUSE.taken)
    expect(Math.max(PAUSE.dealt, PAUSE.taken)).toBeLessThan(HIT_STOP_MAX / 2)
    // the longer of two counts: they never add up
    expect(a.feel.info().stop).toBeLessThanOrEqual(0.07)
  })

  it('a mistake of its own switches it off and never stops the fight', () => {
    const a = arena()
    const told = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.defineProperty(a.units[1], 'hitsN', { get() { throw new Error('gone') } })
    expect(() => a.tick()).not.toThrow()
    expect(told).toHaveBeenCalledOnce()
    a.tick()
    expect(told).toHaveBeenCalledOnce()
    expect(KIT.jab.earth.speed).toBe(27)
  })

  it('leaves next to nothing behind in a tick: under 6,000 bytes while a move charges, under 3,000 while it is held', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const cost = (charging: boolean, on = true): number => {
      const a = arena(on ? 'duel' : 'siege')
      const was = { ...chargeNow.match }
      Object.assign(chargeNow.match, { on: charging, level: charging ? 0.5 : 1 })
      const run = (n: number): void => {
        for (let i = 0; i < n; i++) {
          // everybody is struck again and again; who charges is struck by heavy ones too
          for (let u = 0; u < 4; u++) {
            const b = a.units[u]
            b.stunT = b.stunT > DT ? b.stunT - DT : 0
            b.kx *= 0.95
            if ((i + u * 5) % 20 === 0) {
              b.hitsN++
              b.lastWeight = charging ? 1.2 : 0.3
              b.stunT = 0.4
              b.kx += 6
            }
          }
          a.tick()
        }
      }
      run(3000)
      const kept: number[] = []
      for (let n = 0; n < 9; n++) {
        gc()
        const heap = process.memoryUsage().heapUsed
        run(600)
        kept.push((process.memoryUsage().heapUsed - heap) / 600)
      }
      Object.assign(chargeNow.match, was)
      a.off?.()
      vi.restoreAllMocks()
      return kept.sort((x, y) => x - y)[4]
    }
    const charge = cost(true)
    const hold = cost(false)
    const without = cost(false, false)
    console.log(`claude-ref-arena-combat-feel: ${charge.toFixed(0)} bytes a tick charging, ${hold.toFixed(0)} held, ${without.toFixed(0)} with the feature asleep`)
    expect(charge).toBeLessThan(6000)
    expect(hold).toBeLessThan(3000)
  })

  it('puts nothing on the page, and every word in it is our own', () => {
    for (const f of readdirSync(FOLDER, { recursive: true }) as string[]) {
      if (!/\.(ts|md|cjs)$/.test(f)) continue
      const text = readFileSync(new URL(f, FOLDER), 'utf8')
      if (f.endsWith('.ts')) expect(text, f).not.toMatch(/createElement|innerHTML|document\.|addEventListener/)
      // (older modules of the game are imported under the names they have)
      const ours = text.split('\n').filter((l) => !/\bimport\b/.test(l)).join('\n')
      expect(ours, f).not.toMatch(/avatar|bend/i)
    }
  })
})
