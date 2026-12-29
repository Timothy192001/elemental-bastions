// The garrison's way up a besieged wall (src/features/siege-wall-stairs): nobody stands or runs in the empty air, nobody
// jumps from one place to another, the siege itself goes on exactly as it would without, and what a tick leaves for the
// garbage collector. How it looks is for the built game: src/features/siege-wall-stairs/lab/check.cjs.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { FACE, buildingBoxes, siegeGround } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { generateAiBase } from '../src/bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { BACK, PLACES, STAIR, STAIR_Z, TOP, TOWERS, WALK, flightFor, onward, placeAt, stairCircles, stretchOf } from '../src/features/siege-wall-stairs/rules.ts'
import { WallStairs } from '../src/features/siege-wall-stairs/siege.ts'

const DT = 1 / 30
function siege(attacker: FactionId, defender: FactionId, player: SiegeMatch['o']['player'], stance?: 'sally' | 'lockdown'): SiegeMatch {
  const base = generateAiBase(1200, 5, defender)
  const army = generateAiBase(1200, 82, attacker)
  const m = new SiegeMatch({
    seed: 5, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 1200, defend: 1200 }, stance, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  if (player === 'attacker') m.command({ command: 'attack-wall' })
  return m
}

/** Is there something under a man who is drawn at this height? */
function held(x: number, y: number, z: number): boolean {
  if (y < 0.05) return true
  const u = (Math.abs(x) - STAIR.foot) / (STAIR.head - STAIR.foot)
  if (u >= -0.01 && u <= 1.12 && z > BACK - 0.05 && z < BACK + STAIR.width) return Math.abs(y - TOP * Math.min(1, Math.max(0, u))) < 0.1
  return z > FACE + 0.3 && z <= BACK + 0.9 && Math.abs(y - TOP) < 0.3
}

interface Seen { air: number; men: number; jump: number; worst: string; where: string }
function watch(m: SiegeMatch, w: WallStairs | null, seconds: number): Seen {
  const out: Seen = { air: 0, men: 0, jump: 0, worst: '', where: '' }
  const last = new Map<number, [number, number, number]>()
  for (let t = 0; t < seconds && m.stage === 'outer'; t += DT) {
    m.step(DT)
    w?.step(DT)
    m.events.length = 0
    if (m.stage !== 'outer') break
    for (const f of m.figures()) {
      if (f.side !== 'defender' || f.key < 0 || !f.alive) continue
      out.men++
      if (!held(f.x, f.lift, f.z) && ++out.air && !out.where) out.where = `${t.toFixed(2)} s, ${f.key} at ${[f.x, f.lift, f.z].map((n) => n.toFixed(2))}`
      const p = last.get(f.key)
      const d = p ? Math.hypot(f.x - p[0], f.lift - p[1], f.z - p[2]) : 0
      if (d > out.jump) {
        out.jump = d
        out.worst = `${t.toFixed(2)} s, ${f.key}: ${p!.map((n) => n.toFixed(2))} to ${[f.x, f.lift, f.z].map((n) => n.toFixed(2))}`
      }
      last.set(f.key, [f.x, f.lift, f.z])
    }
  }
  return out
}

describe('the wall', () => {
  it('has its flights between two towers, clear of what stands in the yard', () => {
    for (const x of TOWERS) for (const at of [STAIR.foot, STAIR.landing]) expect(Math.hypot(at - x, STAIR_Z - (FACE + 2))).toBeGreaterThan(3.1)
    for (const f of FACTION_IDS) for (const b of buildingBoxes(siegeGround(f, 5).layout)) {
      const apart = b.minX > STAIR.landing || b.maxX < STAIR.before || b.minZ > BACK + STAIR.width
      expect(apart || b.minX < 0, `${f} ${b.id}`).toBe(true)
    }
  })
  it('gives everybody a place of his own on the walk, in no tower', () => {
    const all = WALK.stretches.flatMap((_, s) => Array.from({ length: PLACES }, (_, i) => placeAt(s, i, { x: 0, z: 0 })))
    for (const [i, a] of all.entries()) {
      expect(a.z > FACE + 0.8 && a.z < BACK).toBe(true)
      for (const t of TOWERS) expect(Math.hypot(Math.abs(a.x) - t, a.z - (FACE + 2))).toBeGreaterThan(2.9)
      for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.2)
    }
  })
  it('sends a squad to the stretch over its road, by the nearer flight', () => {
    expect([0, 13, -13, 34, -34].map(stretchOf)).toEqual([0, 1, 2, 3, 4])
    expect(flightFor(2, 30)).toBe(1)
    expect(flightFor(2, -30)).toBe(-1)
  })
  it('leads through the gate, never through the wall', () => {
    for (const [from, to] of [[{ x: 14, z: -30 }, { x: 9, z: -60 }], [{ x: -20, z: -60 }, { x: 12, z: -38 }]]) {
      const at = { ...from }
      let n = 0
      for (; n < 4000 && Math.hypot(at.x - to.x, at.z - to.z) > 0.06; n++) {
        const w = onward(at, to, { x: 0, z: 0 })
        const d = Math.hypot(w.x - at.x, w.z - at.z)
        const k = Math.min(1, 0.05 / Math.max(d, 1e-6))
        at.x += (w.x - at.x) * k
        at.z += (w.z - at.z) * k
        if (at.z > FACE && at.z < BACK) expect(Math.abs(at.x)).toBeLessThan(4.7)
      }
      expect(n).toBeLessThan(4000)
    }
  })
  it('is solid for the hero from the third step up, and leaves the yard free', () => {
    for (const c of stairCircles(1)) expect(c.z + c.r).toBeLessThan(BACK + STAIR.width + 0.01)
    expect(stairCircles(-1).every((c) => c.x < -STAIR.foot)).toBe(true)
  })
})

describe('whole sieges', () => {
  const cases: [FactionId, FactionId, 'attacker' | 'defender', 'sally' | 'lockdown'][] = [
    ['flame', 'stone', 'defender', 'lockdown'], ['gale', 'tide', 'defender', 'sally'], ['stone', 'gale', 'attacker', 'lockdown'], ['tide', 'flame', 'attacker', 'sally'],
  ]
  for (const [a, d, player, stance] of cases) {
    it(`${a} against ${d}, the player ${player}, ${stance}: nobody in the air, nobody jumps`, () => {
      const before = watch(siege(a, d, player, stance), null, 110)
      const m = siege(a, d, player, stance)
      const w = new WallStairs(m)
      const now = watch(m, w, 110)
      if (process.env.VERBOSE) console.log(a, d, player, stance, 'in the air', (before.air / before.men).toFixed(3), '->', (now.air / now.men).toFixed(4), 'jump', before.jump.toFixed(2), '->', now.jump.toFixed(2), now.worst, 'air:', now.where)
      expect(now.men).toBe(before.men)
      expect(before.air).toBeGreaterThan(before.men * 0.01)
      expect(now.air, now.where).toBe(0)
      // (a man in the yard is the siege's own, who may be thrown)
      expect(now.jump, now.worst).toBeLessThan(Math.max(0.45, before.jump + 0.01))
    }, 40000)
  }

  it('changes nothing of the siege itself', () => {
    const print = (w: boolean) => {
      const m = siege('flame', 'stone', 'defender')
      const s = w ? new WallStairs(m) : null
      let sum = 0
      for (let i = 0; i < 60 * 30; i++) {
        m.step(DT)
        s?.step(DT)
        m.figures()
        m.events.length = 0
      }
      for (const b of m.bands.values()) for (const q of b.q.members) sum += q.x * 3 + q.z * 7 + q.hp
      return [sum, m.own('attacker').left, m.own('defender').left, ...m.walls.parts.map((p) => p.hp)]
    }
    expect(print(true)).toEqual(print(false))
  }, 40000)

  it('lets shots fly from where a man is seen', () => {
    const m = siege('flame', 'stone', 'defender')
    const w = new WallStairs(m)
    let up = 0
    for (let i = 0; i < 100 * 30 && m.stage === 'outer'; i++) {
      m.step(DT)
      w.step(DT)
      for (const { e } of m.events as { e: { type: string; x?: number; y?: number; z?: number; faction?: string } }[]) {
        if (e.type !== 'thrown' || e.faction !== 'stone' || e.y! < 2) continue
        up++
        expect(held(e.x!, e.y! - 1.4, e.z!), `${e.x} ${e.y} ${e.z}`).toBe(true)
      }
      m.events.length = 0
    }
    expect(up).toBeGreaterThan(5)
  }, 40000)

  it('gives the siege back as it was, and lets go of everybody inside the walls', () => {
    const m = siege('flame', 'stone', 'defender')
    const { figures } = m
    const w = new WallStairs(m)
    for (let i = 0; i < 240; i++) {
      m.step(DT)
      w.step(DT)
    }
    expect(w.men.size).toBeGreaterThan(0)
    w.dispose()
    expect(m.figures).toBe(figures)
    expect(w.men.size).toBe(0)
  })

  it('leaves next to nothing behind a tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const m = siege('flame', 'stone', 'defender')
    const w = new WallStairs(m)
    for (let i = 0; i < 600; i++) {
      m.step(DT)
      w.step(DT)
      m.events.length = 0
    }
    // (the siege stands still: only what is measured makes anything)
    const rows: number[] = []
    for (let r = 0; r < 7; r++) {
      gc()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) w.step(DT)
      const bytes = (process.memoryUsage().heapUsed - from) / 400
      if (bytes >= 0) rows.push(bytes)
    }
    const median = rows.sort((x, y) => x - y)[rows.length >> 1]
    if (process.env.VERBOSE) console.log('bytes a tick', median)
    expect(median).toBeLessThan(1500)
  }, 40000)
})
