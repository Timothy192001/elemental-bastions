// The army that comes in through the breach fights in the streets (src/features/siege-streets-fight): whole sieges with the
// plugin on and off, what must stay as it was, and what it costs.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { LargeArmy, TICK } from '../src/features/large-attack-armies/army.ts'
import { storm } from '../src/features/siege-streets-fight/register.ts'
import { STREETS, Way, beside, roundTo } from '../src/features/siege-streets-fight/rules.ts'
import type { Army } from '../src/features/siege-streets-fight/streets.ts'

const DT = 1 / 30
const FACTIONS = ['flame', 'stone', 'tide', 'gale'] as const
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 4 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (n: number): SiegeMatch => new SiegeMatch({
  seed: 7 + n, attacker: FACTIONS[n % 4], defender: FACTIONS[(n + 1) % 4], attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['f', 'g', 'h'].map(men),
  wallLevel: 3, turretLevel: 3, player: 'attacker', trophies: { attack: 800, defend: 800 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
let off = (): void => {}
afterEach(() => {
  off()
  off = () => {}
})

/** Straight into the streets: the gate falls as the siege begins. */
function stormed(n: number): { m: SiegeMatch; a: LargeArmy; go: (seconds: number, each?: () => void, held?: () => void) => void } {
  const m = siege(n)
  const a = new LargeArmy(m)
  m.begin()
  ;(m as unknown as { strikeWall(id: string, by: number): void }).strikeWall('gate', 1e6)
  const go = (seconds: number, each = (): void => {}, held = (): void => {}): void => {
    for (let t = 0; t < seconds && !m.result; t += DT) {
      m.step(DT)
      m.events.length = 0
      held()
      a.step(DT)
      each()
    }
  }
  return { m, a, go }
}
const inside = (a: LargeArmy) => a.figures.filter((f) => f.alive && f.z > FACE + 6)
const squads = (m: SiegeMatch) => m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)

/** The streets of one siege: share of the time they strike while the nearest squad fights, and how far they are from it (m). */
function streets(n: number, on: boolean) {
  if (on) off = storm()
  const { m, a, go } = stormed(n)
  let [busy, strikes, gap, all, fastest] = [0, 0, 0, 0, 0]
  const was = new Map<number, [number, number]>()
  go(120, () => {
    if (!m.inner) return
    for (const f of inside(a)) {
      const p = was.get(f.key)
      if (p) fastest = Math.max(fastest, Math.hypot(f.x - p[0], f.z - p[1]) / DT)
      was.set(f.key, [f.x, f.z])
      let near = Infinity
      let fights = false
      for (const u of squads(m)) {
        const d = Math.hypot(u.x + f.x, u.z + f.z)
        if (d < near) [near, fights] = [d, u.doing === 'fight']
      }
      if (near === Infinity) continue
      all++
      gap += near
      if (fights) {
        busy++
        if (f.swing >= 0) strikes++
      }
    }
  })
  off()
  return { share: strikes / Math.max(1, busy), gap: gap / Math.max(1, all), all, fastest, result: m.result, left: m.own('attacker').left, hp: m.inner!.units.map((u) => u.hp) }
}

describe('in the streets', () => {
  it.each([0, 1, 2, 3])('siege %i: they strike where they only stood, and keep up; the siege is the same', (n) => {
    const before = streets(n, false)
    const now = streets(n, true)
    expect(before.share).toBe(0)
    expect(before.all).toBeGreaterThan(200)
    expect(now.share).toBeGreaterThan(0.1)
    expect(now.gap).toBeLessThan(before.gap)
    expect(now.gap).toBeLessThan(7)
    expect(now.fastest).toBeLessThan(Math.max(12, before.fastest))
    expect([now.result, now.left, now.hp]).toEqual([before.result, before.left, before.hp])
  })

  /** Four squads and everybody behind them inside, the guards and their help gone. */
  const emptied = () => {
    off = storm()
    const s = stormed(0)
    s.go(30, () => {
      if (!s.m.inner) return
      s.m.inner.turretFire = false
      s.m.inner.relief = 0
      s.m.inner.units = s.m.inner.units.filter((u) => u.side === 'attacker')
    })
    return s
  }

  it('they hack at the tower, and at the core, that their squad fights', () => {
    const { m, a, go } = emptied()
    const inner = m.inner!
    for (const thing of [inner.turrets[0], inner.core]) {
      const t = 'id' in thing ? thing : null
      // (held there: only what the followers make of it is asked)
      go(14, undefined, () => squads(m).forEach((u, k) => Object.assign(u, { x: thing.x + (k - 1.5) * 1.5, z: thing.z + (t ? 5 : 4), doing: 'fight', target: t ? t.id : 'core', yaw: Math.PI })))
      const at = inside(a).filter((f) => Math.hypot(f.x + thing.x, f.z + thing.z) < (t ? 6 : 9))
      expect(at.length).toBeGreaterThanOrEqual(12)
      // (whoever closes a gap looks where they go)
      const still = at.filter((f) => f.pace < 0.5)
      expect(still.length).toBeGreaterThanOrEqual(8)
      const faces = still.filter((f) => Math.cos(f.yaw - Math.atan2(-thing.x - f.x, -thing.z - f.z)) > 0.8)
      expect(faces.length / still.length).toBeGreaterThan(0.8)
      const { foe, state } = a as unknown as Army
      let fight = 0
      for (let i = 0; i < TICK.storm; i++) if (state[i] === 1 && foe[i]) fight++
      expect(fight).toBeGreaterThanOrEqual(5)
      // (a tower inside is nothing the siege knows as solid: they keep out of its foot)
      if (t) expect(Math.min(...at.map((f) => Math.hypot(f.x + t.x, f.z + t.z)))).toBeGreaterThan(1.7)
    }
  })

  it('outside the walls, and once it is taken away, nothing is changed', () => {
    const run = (on: boolean, seconds: number) => {
      if (on) off = storm()
      const m = siege(2)
      const a = new LargeArmy(m)
      m.begin()
      m.command({ command: 'attack-wall' })
      for (let t = 0; t < seconds && m.stage !== 'inner'; t += DT) {
        m.step(DT)
        m.events.length = 0
        a.step(DT)
      }
      off()
      return a.figures.map((f) => [f.x, f.z, f.yaw, f.swing])
    }
    expect(run(true, 40)).toEqual(run(false, 40))
    const proto = LargeArmy.prototype as unknown as Record<string, unknown>
    const own = ['step', 'decide', 'info'].map((k) => proto[k])
    storm()()
    expect(['step', 'decide', 'info'].map((k) => proto[k])).toEqual(own)
  })

  it('leaves no garbage to speak of', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const cost = (on: boolean): number => {
      if (on) off = storm()
      const { m, a, go } = stormed(0)
      go(30)
      for (let i = 0; i < 6000; i++) a.step(DT)
      const all: number[] = []
      for (let k = 0; k < 7; k++) {
        gc()
        const was = process.memoryUsage().heapUsed
        for (let i = 0; i < 600; i++) a.step(DT)
        all.push((process.memoryUsage().heapUsed - was) / 600)
      }
      off()
      expect(m.stage).toBe('inner')
      return all.sort((x, y) => x - y)[3]
    }
    const [before, now] = [cost(false), cost(true)]
    console.log(`streets: ${before.toFixed(0)} bytes a tick before, ${now.toFixed(0)} now`)
    expect(now).toBeLessThan(2000)
  })
})

describe('the rules', () => {
  it('follows round the corners the squad took', () => {
    const w = new Way()
    for (let z = 0; z <= 6; z += 0.25) w.put({ x: 0, z })
    for (let x = 0; x <= 4; x += 0.25) w.put({ x, z: 6 })
    const at = { x: 0, z: 0 }
    expect(w.behind({ x: 4, z: 6 }, 7, 0, at)).toBe(true)
    expect(at.x).toBeCloseTo(0, 5)
    expect(at.z).toBeCloseTo(3, 5)
    // to the right of somebody who looks along +x is -z here (as `slotSpot` has it)
    w.behind({ x: 4, z: 6 }, 2, 1, at)
    expect([at.x, at.z].map((v) => +v.toFixed(3))).toEqual([2, 5])
    expect(w.behind({ x: 4, z: 6 }, 99, 0, at)).toBe(false)
    expect([at.x, at.z]).toEqual([0, 0])
  })

  it('shares out both sides, and keeps the distance', () => {
    const by = Array.from({ length: 5 }, (_, n) => roundTo(n, STREETS.cover, 5))
    expect(new Set(by).size).toBe(5)
    expect(Math.max(...by.map(Math.abs))).toBeLessThanOrEqual(STREETS.cover)
    expect(by.some((v) => v > 0) && by.some((v) => v < 0)).toBe(true)
    const p = beside(3, 4, 9, 4, 0.7, 1.2, { x: 0, z: 0 })
    expect(Math.hypot(p.x - 3, p.z - 4)).toBeCloseTo(1.2, 6)
  })
})
