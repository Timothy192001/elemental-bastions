// Whole sieges without a screen, the computer on both sides. Prints one line each:
// node --experimental-strip-types src/bases/integration/stage3/simulate.ts [sieges] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { generateAiBase } from '../../matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../siege/squads/index.ts'
import { SiegeMatch } from './match.ts'
import type { MatchOptions, MatchResult } from './types.ts'

export function simulate(attacker: FactionId, defender: FactionId, seed: number, trophies: number, o: Partial<MatchOptions> = {}): { m: SiegeMatch; r: MatchResult; heard: Map<string, number>; ms: number } {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib), ...o,
  })
  const heard = new Map<string, number>()
  const t0 = performance.now()
  m.begin()
  for (let t = 0; t < 600 && !m.result; t += 1 / 30) {
    m.step(1 / 30)
    m.figures()
    for (const { from, e } of m.events) heard.set(`${from}:${e.type}`, (heard.get(`${from}:${e.type}`) ?? 0) + 1)
    m.events.length = 0
  }
  if (!m.result) throw new Error(`the siege ${attacker} v ${defender} ${seed} never ended`)
  return { m, r: m.result, heard, ms: performance.now() - t0 }
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
if (argv[1]?.endsWith('simulate.ts')) {
  const n = Number(argv[2] ?? 1)
  for (const a of FACTION_IDS) for (const d of FACTION_IDS) {
    if (a === d) continue
    for (let i = 0; i < n; i++) {
      const { m, r, heard, ms } = simulate(a, d, 11 + i * 13, Number(argv[3] ?? 800))
      console.log(`${a}>${d}`.padEnd(13), r.winner.padEnd(8), r.reason.padEnd(16), String(r.breached).padEnd(10), `t ${r.stage1Time.toFixed(0)}+${r.stage2Time.toFixed(0)}`.padEnd(10), `left ${m.own('attacker').left}/${m.own('attacker').total} v ${m.own('defender').left}/${m.own('defender').total}`, `turrets down ${r.turretsDestroyed}`, m.stances.stance, `${ms.toFixed(0)}ms`)
      if (argv[4]) console.log('   ', [...heard].map(([k, v]) => `${k} ${v}`).join(', '))
    }
  }
}
