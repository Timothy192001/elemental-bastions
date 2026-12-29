// Is a siege easier with it? Whole attacks without a picture: a stand-in for the player fights beside the foremost squad and
// falls every 30 s. Each siege is fought twice, coming back in the camp and coming back with the squad. Under a minute:
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-return-to-front/lab/balance.ts [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { fixedCircles } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { extend } from '../../astra-siege-long-approach-garrison/approach.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { nearestSquad, wayBack } from '../rules.ts'

const DT = 1 / 20
/** m/s at a sprint and in a fight, damage twice a second, seconds between two falls and on the ground. */
const HERO = { sprint: 9.5, fight: 5, blow: 16, every: 30, down: 4.2 }
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const seeds = Number(argv[2] ?? 2)
const trophies = Number(argv[3] ?? 800)

function play(attacker: FactionId, defender: FactionId, seed: number, front: boolean) {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  extend(m)
  const camp = { x: 0, z: m.ground.field.camp.maxZ + 6 }
  const solids = fixedCircles(m.ground)
  const hero: { x: number; z: number; yaw: number; up: boolean } = (m.hero = { ...camp, yaw: 0, up: true })
  const field = new FieldArmy(m)
  m.begin()
  let [cool, said, life, away, falls] = [0, 0, HERO.every, 0, 0]
  for (let t = 0; !m.result && t < 600; t += DT) {
    if ((said -= DT) <= 0) {
      said = 20
      m.command({ command: 'attack-wall' })
    }
    const squads = [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length).map((b) => b.proxy)
    if ((life -= DT) <= 0 && hero.up && m.stage === 'outer') {
      hero.up = false
      life = -1e-9
      falls++
    }
    if (!hero.up && life <= -HERO.down) {
      const foes = m.heroTargets('attacker').filter((f) => !f.thing)
      const at = front ? wayBack(hero, nearestSquad(hero, squads), m.ground.field.lanes, foes, m.turrets.turrets.filter((q) => q.hp > 0), solids, camp) : null
      Object.assign(hero, at ? { x: at.x, z: at.z } : camp, { up: true })
      life = HERO.every
    }
    if (m.stage === 'outer' && (!hero.up || squads.every((s) => Math.hypot(s.x - hero.x, s.z - hero.z) > 12))) away += DT
    if (hero.up) {
      let to = null as { x: number; z: number; id: number; r: number } | null
      let near = 9
      for (const f of m.heroTargets('attacker')) {
        const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
        if (d < near) [near, to] = [d, f]
      }
      let lead = null as { x: number; z: number } | null
      if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
      else for (const s of squads) if (!lead || s.z > lead.z) lead = s
      const go = to ?? lead
      if (go) {
        const dx = go.x - hero.x
        const dz = go.z - hero.z
        const d = Math.hypot(dx, dz)
        const v = to ? HERO.fight : HERO.sprint
        if (d > 1.6) {
          hero.x += (dx / d) * v * DT
          hero.z += (dz / d) * v * DT
        }
        if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
          cool = 0.5
          m.strikeAt('attacker', to.id, HERO.blow, 4, hero.x, hero.z)
        }
      }
    }
    m.step(DT)
    field.step(DT)
    m.events.length = 0
  }
  return { m, away, falls, win: m.result?.winner === 'attacker' }
}

for (const front of [false, true]) {
  let [wins, n, wall, left, away, falls] = [0, 0, 0, 0, 0, 0]
  for (const attacker of FACTION_IDS) for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13, front)
    n++
    if (r.win) wins++
    wall += r.m.stage1Time
    left += r.m.own('attacker').left / r.m.own('attacker').total
    away += r.away
    falls += r.falls
  }
  console.log(`${trophies}`, front ? 'with the squad' : 'in the camp   ', `won ${wins}/${n}, wall ${(wall / n).toFixed(0)} s, own left ${((100 * left) / n).toFixed(0)}%, away from the squads ${(away / falls).toFixed(1)} s a fall (${falls} falls)`)
}
