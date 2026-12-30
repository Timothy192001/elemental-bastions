// Paired War Gate trials. Same map, squad orders, steering and hero policy
// on both runs. Run with Node 22 --experimental-strip-types.
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { Company } from '../company.ts'

async function sibling(path: string) {
  return import(path).catch(() => ({}))
}
const { Army } = await sibling('../../astra-siege-grand-army-tactics/army.ts')
const { FieldArmy } = await sibling('../../siege-field-army/siege.ts')
const { extend, Outwatch } = await sibling('../../astra-siege-long-approach-garrison/approach.ts')

function trial(attacker: FactionId, defender: FactionId, seed: number, fight: boolean, help: boolean) {
  const base = generateAiBase(800, seed, defender)
  const own = generateAiBase(800, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel,
    turretLevel: base.turretLevel, player: 'attacker', trophies: { attack: 800, defend: 800 },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  extend?.(m)
  const h = m.hero = { x: 0, z: m.ground.field.camp.maxZ + 6, yaw: 0, up: true }
  const ranks = Army && new Army(m, 'medium')
  const watch = Outwatch && new Outwatch(m)
  const company = help ? new Company(m) : null
  if (company) company.ranks = ranks
  const outside = FieldArmy && new FieldArmy(m)
  m.begin()
  const dt = .05
  for (let i = 0; i < 12000 && !m.result; i++) {
    if (i % 400 === 0) m.command({ command: 'attack-wall', target: 'gate' })
    if (fight) {
      let best = Infinity
      let target = null
      for (const t of m.heroTargets('attacker')) {
        const x = t.x - h.x, z = t.z - h.z
        const distance = Math.sqrt(x * x + z * z)
        if (distance >= best) continue
        best = distance
        target = t
      }
      if (target) {
        if (best > 2 + target.r) {
          h.x += (target.x - h.x) / best * dt * 5
          h.z += (target.z - h.z) / best * dt * 5
        } else if (i % 10 === 0 && m.strikeAt('attacker', target.id, 16, 4, h.x, h.z)) company?.beside(target.id)
      }
    }
    m.step(dt)
    ranks?.step(dt)
    watch?.step(dt)
    company?.step(dt)
    outside?.step(dt)
    m.events.length = 0
  }
  if (!m.result) throw new Error('Unfinished siege')
  company?.dispose()
  return { win: m.result.winner === 'attacker', wall: !!m.opening, t: m.stage1Time, hits: company?.hits ?? 0,
    wards: company?.wards ?? 0, link: company?.rallies ?? 0, damage: company?.wallDamage ?? 0 }
}

for (const fight of [false, true]) for (const help of [false, true]) {
  let wins = 0, breaches = 0, seconds = 0, hits = 0, wards = 0, link = 0, wall = 0, runs = 0
  for (let i = 0; i < 4; i++) for (let j = 1; j <= 3; j++) {
    const r = trial(FACTION_IDS[i], FACTION_IDS[(i + j) % 4], 11 + j * 13, fight, help)
    if (r.win) wins++
    if (r.wall) breaches++
    seconds += r.t
    hits += r.hits
    wards += r.wards
    link += r.link
    wall += r.damage
    runs++
  }
  console.log({ fight, help, runs, wins, breaches, meanOuter: seconds / runs, hits, wards, link, wall })
}
