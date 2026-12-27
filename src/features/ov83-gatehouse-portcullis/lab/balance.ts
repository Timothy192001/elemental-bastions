// Whole sieges without a picture, each fought twice: without the portcullis and with it. Who wins, how long the wall holds,
// what the iron and the pikes did.
//   ai     the computer on both sides (it seldom goes for the gate)
//   hold   a player who defends and only stands in the yard
//   storm  a player who sends every squad to the gate and strikes it too, once they are there (`BLOWS` damage a second)
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov83-gatehouse-portcullis/lab/balance.ts <ai|hold|storm> <attacker> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { Portcullis } from '../siege.ts'

const DT = 1 / 20
const BLOWS = 22
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const kind = (argv[2] ?? 'ai') as 'ai' | 'hold' | 'storm'
const attacker = (argv[3] ?? 'flame') as FactionId
const seeds = Number(argv[4] ?? 3)
const trophies = Number(argv[5] ?? 1200)
const player = kind === 'ai' ? null : kind === 'hold' ? 'defender' : 'attacker'

function play(defender: FactionId, seed: number, iron: boolean) {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  if (player) m.hero = { x: 0, z: player === 'defender' ? FACE + 12 : FACE - 60, yaw: 0, up: true }
  const own = iron ? new Portcullis(m) : null
  m.begin()
  let said = 0
  for (let t = 0; !m.result && t < 600; t += DT) {
    if (kind === 'storm' && m.stage === 'outer') {
      if ((said -= DT) <= 0) {
        said = 20
        m.command({ command: 'attack-wall', target: 'gate' })
      }
      const at = m.heroTargets('attacker').find((q) => q.thing && q.tall === 7 && Math.abs(q.x) < 1)
      let near = 0
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.proxy.z > FACE - 9 && Math.abs(b.proxy.x) < 8) near++
      if (at && near) m.strikeAt('attacker', at.id, BLOWS * DT, 0, 0, FACE - 2)
    }
    m.step(DT)
    own?.step(DT)
    m.events.length = 0
  }
  return { m, own, win: m.result?.winner === 'attacker' }
}

for (const iron of [false, true]) {
  let [won, n, time] = [0, 0, 0]
  const sum: Record<string, number> = { drops: 0, held: 0, crushed: 0, thrusts: 0, struck: 0, answered: 0, broken: 0, gate: 0 }
  const each: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const { m, own, win } = play(defender, 11 + i * 13, iron)
    n++
    if (win) won++
    time += m.stage1Time
    if (own) {
      for (const [k, v] of Object.entries(own.made)) sum[k] += k === 'held' ? v / own.gate.maxHp : v
      if (own.iron.phase === 'broken') sum.broken++
      if (own.fallen) sum.gate++
    }
    each.push(`${defender} ${win ? 'A' : 'D'}${m.stage1Time.toFixed(0)}`)
  }
  console.log(kind, attacker, iron ? 'with   ' : 'without', `attackers won ${won}/${n}, wall ${(time / n).toFixed(0)} s`, iron ? `| a siege: ${Object.entries(sum).map(([k, v]) => `${k} ${(v / n).toFixed(2)}`).join(', ')}` : '', '|', each.join(' '))
}
