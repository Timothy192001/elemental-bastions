// How many of a siege's shots nobody could see: whole sieges without a picture, a stand-in for the hero with the foremost
// squad (or, defending, before the gate).
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-visible-shots/lab/count.ts [attacker|defender] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import type { SiegeSide } from '../../../bases/integration/stage3/types.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { watchShots } from '../watch.ts'

const DT = 1 / 20
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const player = (argv[2] ?? 'attacker') as SiegeSide
const trophies = Number(argv[3] ?? 800)
const sum = { hero: 0, champion: 0, wall: 0, turret: 0, soldier: 0, seconds: 0, sieges: 0 }

watchShots((_, s) => sum[s.aim]++)
function play(attacker: FactionId, defender: FactionId, seed: number): void {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: player === 'attacker' ? FACE - 102 : FACE - 12, yaw: 0, up: true })
  const field = player === 'attacker' ? new FieldArmy(m) : null
  m.begin()
  for (let t = 0; !m.result && m.stage !== 'inner' && t < 300; t += DT) {
    if (player === 'attacker') {
      if (Math.floor(t / 20) !== Math.floor((t - DT) / 20)) m.command({ command: 'attack-wall' })
      let lead: { x: number; z: number } | null = null
      for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
      if (lead) {
        const d = Math.hypot(lead.x - hero.x, lead.z - hero.z)
        if (d > 1.6) {
          hero.x += ((lead.x - hero.x) / d) * 5 * DT
          hero.z += ((lead.z - hero.z) / d) * 5 * DT
        }
      }
    }
    m.step(DT)
    field?.step(DT)
    for (const { from, e } of m.events) if (from === 'siege' && e.type === 'thrown') sum.soldier++
    m.events.length = 0
    sum.seconds += DT
  }
  sum.sieges++
}
FACTION_IDS.forEach((a, i) => FACTION_IDS.forEach((d, j) => a !== d && play(a, d, 11 + i * 4 + j)))
const hidden = sum.hero + sum.champion + sum.wall + sum.turret
const each = (n: number): string => (n / sum.sieges).toFixed(1)
console.log(`${player}, ${trophies} trophies, ${sum.sieges} sieges of ${Math.round(sum.seconds / sum.sieges)} s: shots a siege at the hero ${each(sum.hero)}, champions ${each(sum.champion)}, the wall ${each(sum.wall)}, turrets ${each(sum.turret)} (none was shown); at soldiers ${each(sum.soldier)}. Hidden: ${Math.round((hidden / (hidden + sum.soldier)) * 100)}%`)
