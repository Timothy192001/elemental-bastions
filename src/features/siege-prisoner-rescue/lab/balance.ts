// What the rescue is worth: whole sieges, computer against computer, as they were and with the cage broken so many seconds
// after the fight has gone inside.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-prisoner-rescue/lab/balance.ts [seeds] [seconds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { CAGE_ID, Rescue } from '../rescue.ts'

const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
const [seeds, after, trophies] = [Number(argv[2] ?? 3), Number(argv[3] ?? 12), Number(argv[4] ?? 1200)]
const won = { without: 0, with: 0 }
let n = 0
for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) for (let seed = 1; seed <= seeds; seed++) {
  if (attacker === defender) continue
  n++
  for (const kind of ['without', 'with'] as const) {
    const base = generateAiBase(trophies, seed, defender)
    const army = generateAiBase(trophies, seed + 77, attacker)
    const m = new SiegeMatch({
      seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
      player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const r = kind === 'with' ? new Rescue(m) : null
    m.begin()
    let inside = 0
    for (let t = 0; t < 700 && !m.result; t += 1 / 20) {
      m.step(1 / 20)
      r?.step(1 / 20)
      m.events.length = 0
      if (m.stage === 'inner' && (inside += 1 / 20) > after && r?.stands) m.strikeAt('attacker', CAGE_ID, 1e5, 0, 0, 0)
    }
    if (m.result?.winner === 'attacker') won[kind]++
  }
}
console.log(`${n} sieges: the attackers win ${won.without} as it was, ${won.with} with the captives freed`)
