import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as YUKA from 'yuka'
import type { FactionId } from '../src/bases/core/index.ts'
import { FACE } from '../src/bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { generateAiBase } from '../src/bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../src/bases/siege/squads/index.ts'
import { WallStairs, YARD } from '../src/features/siege-wall-stairs/siege.ts'
import plugin from '../src/features/siege-wall-stairs-alloc-budget/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DT = 1 / 30

// What a figure shows, without the soldier behind it (his steering reaches the whole match, too much to compare).
function shown(m: SiegeMatch): unknown[] {
  return m.figures().map(f => [f.key, f.side, f.squad, f.role, f.tier, f.x, f.z, f.lift, f.yaw, f.scale, f.pace, f.swing, f.hitT, f.alive, f.deadT])
}

function siege(
  attacker: FactionId = 'flame', defender: FactionId = 'stone', player: 'attacker' | 'defender' = 'defender',
  stance?: 'sally' | 'lockdown',
): SiegeMatch {
  const base = generateAiBase(1200, 5, defender)
  const army = generateAiBase(1200, 82, attacker)
  const match = new SiegeMatch({
    seed: 5, attacker, defender, attackers: army.garrison, defenders: base.garrison,
    wallLevel: base.wallLevel, turretLevel: base.turretLevel, player, stance,
    trophies: { attack: 1200, defend: 1200 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  match.begin()
  if (player === 'attacker') match.command({ command: 'attack-wall' })
  return match
}

describe('wall stairs with the allocation repair mounted', () => {
  it('keeps the garrison on the wall within 1,500 bytes per tick', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const off = plugin.mount!({} as FeatureContext) as () => void
    const m = siege()
    const w = new WallStairs(m)
    try {
      for (let i = 0; i < 600; i++) {
        m.step(DT)
        w.step(DT)
        m.events.length = 0
      }
      expect([...w.men.values()].some(q => q.there && !q.dead)).toBe(true)
      // Freeze orders and casualties. Only the stairs advance during a sample.
      const samples: number[] = []
      for (let r = 0; r < 7; r++) {
        gc()
        const start = process.memoryUsage().heapUsed
        for (let i = 0; i < 400; i++) w.step(DT)
        const bytes = (process.memoryUsage().heapUsed - start) / 400
        if (bytes >= 0) samples.push(bytes)
      }
      expect(samples.length).toBeGreaterThanOrEqual(4)
      const median = samples.sort((a, b) => a - b)[samples.length >> 1]
      console.info('Mounted stairs, bytes per tick', median)
      expect(median).toBeLessThan(1500)
    } finally {
      w.dispose()
      off()
    }
  }, 40000)

  // Exactly the same siege, man for man and shot for shot, against the stairs' own tick, through arrival, combat and the
  // squads' own goals (and the player on either side).
  const cases: [FactionId, FactionId, 'attacker' | 'defender', 'sally' | 'lockdown' | undefined][] = [
    ['flame', 'stone', 'defender', undefined], ['gale', 'tide', 'defender', 'sally'], ['tide', 'flame', 'attacker', 'lockdown'],
  ]
  for (const [a, d, player, stance] of cases) {
    it(`moves ${a} against ${d} (the player ${player}) exactly as the stairs' own tick does`, () => {
      const raw = WallStairs.prototype.step
      const reference = new WallStairs(siege(a, d, player, stance))
      reference.step = raw
      const off = plugin.mount!({} as FeatureContext) as () => void
      const live = new WallStairs(siege(a, d, player, stance))
      let arrivals = 0
      let shots = 0
      try {
        expect(WallStairs.prototype.step).not.toBe(raw)
        for (let tick = 0; tick < 3000 && live.match.stage === 'outer'; tick++) {
          for (const w of [reference, live]) {
            const m = w.match
            m.events.length = 0
            m.step(DT)
            w.step(DT)
          }
          if (tick % 15 === 0) {
            expect(shown(live.match)).toEqual(shown(reference.match))
            for (const q of live.men.values()) if (q.there) arrivals++
          }
          if (live.match.events.length || reference.match.events.length) {
            expect(live.match.events).toEqual(reference.match.events)
            for (const h of live.match.events) if (h.e.type === 'thrown' && h.e.faction === d && (h.e.y ?? 0) > 2) shots++
          }
        }
        expect(shown(live.match)).toEqual(shown(reference.match))
        expect([...live.men.values()].map(q => [q.x, q.y, q.z, q.yaw, q.pace, q.at, q.place])).toEqual(
          [...reference.men.values()].map(q => [q.x, q.y, q.z, q.yaw, q.pace, q.at, q.place]))
        expect(arrivals).toBeGreaterThan(0)
        if (player === 'defender') expect(shots).toBeGreaterThan(0)
      } finally {
        live.dispose()
        reference.dispose()
        off()
      }
      expect(WallStairs.prototype.step).toBe(raw)
    }, 60000)
  }

  it('leaves the stairs\' own move to a guard in his place and to a man on his way, until his squad is sent elsewhere', () => {
    const m = siege()
    const off = plugin.mount!({} as FeatureContext) as () => void
    const w = new WallStairs(m)
    try {
      for (let i = 0; i < 600; i++) {
        m.step(DT)
        w.step(DT)
        m.events.length = 0
      }
      const guards = [...w.men.values()]
      const guard = guards.find(q => q.there && !q.dead)!
      const approaching = guards.find(q => q.at === YARD && q.place >= 0 && !q.dead)!
      expect(approaching).toBeDefined()
      const move = w['move']
      const seat = w['seat']
      let moves = 0
      let requests = 0
      w['move'] = (q, band, want, dt) => {
        if (q === guard || q === approaching) moves++
        move.call(w, q, band, want, dt)
      }
      w['seat'] = (q, x) => {
        if (q === guard || q === approaching) requests++
        seat.call(w, q, x)
      }
      w.step(DT)
      w.step(DT)
      expect(moves).toBe(0)
      expect(requests).toBe(0)
      const squad = [...m.bands.values()].find(b => b.q.members.includes(guard.s))!
      const old = guard.asked
      squad.goal = { x: old === 3 ? -34 : 34, z: FACE + 1 }
      w.step(DT)
      expect(requests).toBe(squad.q.members.includes(approaching.s) ? 2 : 1)
      expect(guard.asked).not.toBe(old)
      expect(guard.there).toBe(false)
    } finally {
      w.dispose()
      off()
    }
  }, 40000)
})
