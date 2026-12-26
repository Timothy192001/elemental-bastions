// Whole sieges without a picture, the computer on both sides: without the tents and with them. Who wins, how long it takes,
// how much health was given back to each side. Under a minute an attacker with three seeds.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-medic-tents/lab/balance.ts <attacker> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { SiegeTents } from '../siege.ts'

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const attacker = (argv[2] ?? 'flame') as FactionId
const seeds = Number(argv[3] ?? 3)
const trophies = Number(argv[4] ?? 1200)

for (const tents of [false, true]) {
  let won = 0
  let n = 0
  let time = 0
  let a = 0
  let d = 0
  const each: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const seed = 11 + i * 13
    const base = generateAiBase(trophies, seed, defender)
    const army = generateAiBase(trophies, seed + 77, attacker)
    const m = new SiegeMatch({
      seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
      player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
    })
    const own = tents ? new SiegeTents(m) : null
    m.begin()
    for (let t = 0; !m.result && t < 600; t += 1 / 30) {
      m.step(1 / 30)
      own?.step(1 / 30)
      m.events.length = 0
    }
    const win = m.result?.winner === 'attacker'
    n++
    if (win) won++
    time += m.stage1Time
    a += own?.given.attacker ?? 0
    d += own?.given.defender ?? 0
    each.push(`${defender} ${win ? 'A' : 'D'}${m.stage1Time.toFixed(0)}`)
  }
  console.log(attacker, tents ? 'with   ' : 'without', `attackers won ${won}/${n}, wall ${(time / n).toFixed(0)} s, given a siege: attackers ${(a / n).toFixed(0)}, defenders ${(d / n).toFixed(0)} |`, each.join(' '))
}
