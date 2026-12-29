// Whole sieges without a picture that a player attacks, every faction against every other; once inside, one of the orders is
// given (or `charge`: straight on, as before). A stand-in for the hero goes with a squad and strikes what is in reach.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-after-breach/lab/balance.ts <charge|guns|help|split> [seeds] [trophies] [how much stronger the base is] [alone: the hero stays outside]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { SiegePace } from '../../siege-pacing-summary/pace.ts'
import { SiegeTactic } from '../../war-gate-tactics/siege.ts'
import type { DetourId } from '../rules.ts'
import { StreetFight } from '../siege.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const how = argv[2] ?? 'charge'
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 800)
const more = Number(argv[5] ?? 0)
const alone = argv[6] === 'alone'

function play(attacker: FactionId, defender: FactionId, seed: number) {
  const base = generateAiBase(trophies + more, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE - 102, yaw: 0, up: true })
  const fight = new StreetFight(m)
  const all = [new FieldArmy(m), new SiegeTactic(m, 'charge'), new SiegePace(m), fight]
  m.begin()
  let cool = 0
  let given = false
  let storm = -1
  for (let t = 0; !m.result && t < 600; t += DT) {
    if (m.stage === 'inner' && !given) {
      given = true
      const no = how === 'charge' ? null : fight.give(how as DetourId)
      if (no) console.log('refused:', no)
    }
    let to = null as { x: number; z: number; id: number; r: number } | null
    let near = 9
    for (const f of m.heroTargets('attacker')) {
      const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
      if (d < near) [near, to] = [d, f]
    }
    let lead = null as { x: number; z: number } | null
    if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
    else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
    const go = to ?? lead
    if (alone && m.stage === 'inner') hero.x = 999
    else if (go) {
      const dx = go.x - hero.x
      const dz = go.z - hero.z
      const d = Math.hypot(dx, dz)
      if (d > 1.6) {
        hero.x += (dx / d) * 5 * DT
        hero.z += (dz / d) * 5 * DT
      }
      if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
        cool = 0.5
        m.strikeAt('attacker', to.id, BLOW, 4, hero.x, hero.z)
      }
    }
    m.step(DT)
    for (const f of all) f.step(DT)
    if (storm < 0 && fight.detour && fight.part === 'storm') storm = m.inner!.time
    m.events.length = 0
  }
  return { m, given, storm }
}

let [n, wins, time, left, came, storms, storm] = [0, 0, 0, 0, 0, 0, 0]
const why: Record<string, number> = {}
for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (attacker !== defender) for (let i = 0; i < seeds; i++) {
  const r = play(attacker, defender, 11 + i * 13)
  if (!r.given) continue
  const end = r.m.result!
  const s = r.m.inner!.result!
  n++
  if (end.winner === 'attacker') wins++
  why[end.reason] = (why[end.reason] ?? 0) + 1
  time += r.m.stage2Time
  left += s.survivors
  came += s.carried + s.called
  if (r.storm >= 0) (storms++, (storm += r.storm))
}
console.log(`${how}`.padEnd(7), `${trophies}+${more}${alone ? ' alone' : ''}`.padEnd(11), `won ${wins}/${n}, inside ${(time / n).toFixed(0)} s, own left ${((100 * left) / came).toFixed(0)}%, storm at ${storms ? (storm / storms).toFixed(0) : '-'} s in ${storms}`, JSON.stringify(why))
