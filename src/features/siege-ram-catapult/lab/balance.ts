// Whole sieges without a picture, the computer on both sides: as they were, with the engines as the player attacks and as the
// player defends, and with a hero who goes for them. Who wins, how long, what became of the engines. About 20 s an attacker.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-ram-catapult/lab/balance.ts <attacker> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { stands } from '../rules.ts'
import { ENGINE_ID, SiegeTrain } from '../siege.ts'

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const attacker = (argv[2] ?? 'flame') as FactionId
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 1500)
/** a hero's damage a second on them, dodging and walking between them and all */
const HERO = 22
const KINDS = [['none', null, 0], ['attack, alone', 'attacker', 0], ['attack, fought', 'attacker', HERO], ['defend, alone', 'defender', 0], ['defend, fought', 'defender', HERO]] as const

function play(defender: FactionId, seed: number, player: SiegeSide | null, hero: number): { m: SiegeMatch; train: SiegeTrain | null } {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: null, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const train = player && new SiegeTrain(m, player)
  m.begin()
  for (let t = 0; !m.result && t < 600; t += 1 / 30) {
    m.step(1 / 30)
    train?.step(1 / 30)
    if (train && hero && t > 12) {
      const e = train.engines.find((q) => stands(q) && m.heroTargets(player).some((h) => h.id === ENGINE_ID + q.index))
      if (e) m.strikeAt(player, ENGINE_ID + e.index, hero / 30, 0, 0, 0)
    }
    m.events.length = 0
  }
  return { m, train }
}

for (const [name, player, hero] of KINDS) {
  let won = 0
  let n = 0
  const more: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const { m, train } = play(defender, 11 + i * 13, player, hero)
    const a = m.result?.winner === 'attacker'
    n++
    if (a) won++
    more.push(`${defender} ${a ? 'A' : 'D'}${m.stage1Time.toFixed(0)}+${m.stage2Time.toFixed(0)}${train ? ` gate-${(train.gate * 100).toFixed(0)}% down ${train.beaten.ram}r${train.beaten.trebuchet}t/${train.engines.length} thrown ${train.engines.reduce((s, e) => s + e.thrown, 0)}` : ''}`)
  }
  console.log(attacker, String(trophies), name.padEnd(15), `attackers won ${won}/${n} |`, more.join(', '))
}
