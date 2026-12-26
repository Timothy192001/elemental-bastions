// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/army-morale-waves/lab/balance.ts   (SIDE=attacker / defender)
// Whole sieges with and without morale: who wins, how long it takes, and how far morale goes. The player's side stands where
// its first order sent it and has no hero, so it says what morale alone does and not how a siege goes for a person.
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { SiegeMorale } from '../siege.ts'

const men = (tier: 1 | 2 | 3, count = 6) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier, count }] })
/** (without a hero an attack on a whole garrison never wins: then nothing could be told) */
const TIER = { attacker: 3, defender: 1 } as const
const SEEDS = 8
const only = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.SIDE
for (const player of ['attacker', 'defender'] as const) if (!only || only === player) for (const on of [false, true]) {
  let won = 0
  let n = 0
  let time = 0
  let left = 0
  const moods = { high: 0, steady: 0, low: 0 }
  for (const [i, f] of FACTION_IDS.entries()) for (let seed = 1; seed <= SEEDS; seed++) {
    const m = new SiegeMatch({
      seed, attacker: f, defender: FACTION_IDS[(i + seed) % 4], attackers: ['a', 'b', 'c', 'd', 'h', 'i'].map(men(TIER[player])), defenders: ['e', 'f', 'g'].map(men(1, player === 'attacker' ? 2 : 6)),
      wallLevel: player === 'attacker' ? 1 : 2, turretLevel: player === 'attacker' ? 1 : 2, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const r = on ? new SiegeMorale(m) : null
    m.begin()
    for (let t = 0; t < 700 && !m.result; t += 1 / 20) {
      if (player === 'attacker' && Math.round(t * 20) % 200 === 0) m.command({ command: 'attack-wall' })
      m.step(1 / 20)
      m.events.length = 0
      r?.step(1 / 20)
      if (r) for (const h of r.squads) if (h.men) moods[h.mood]++
    }
    n++
    if (m.result?.winner === player) won++
    time += (m.result?.stage1Time ?? 0) + (m.result?.stage2Time ?? 0)
    left += m.result?.survivors[player] ?? 0
  }
  const all = moods.high + moods.steady + moods.low || 1
  console.log(`${player} ${on ? 'with   ' : 'without'}: ${won}/${n} won, ${(time / n).toFixed(0)} s, ${(left / n).toFixed(1)} left${on ? `; high ${((moods.high / all) * 100).toFixed(0)}%, low ${((moods.low / all) * 100).toFixed(0)}%` : ''}`)
}
