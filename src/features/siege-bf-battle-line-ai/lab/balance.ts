// Paired whole battles using the field army lab hero. Arguments are fight or stand, seeds, trophies.
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'
import { extend, Outwatch } from '../../astra-siege-long-approach-garrison/approach.ts'
import { Lines } from '../lines.ts'

const DT = 1 / 20
const BLOW = 16
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const kind = argv[2] ?? 'fight'
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 800)

function play(attacker: FactionId, defender: FactionId, seed: number, army: boolean) {
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE - 102, yaw: 0, up: true })
  extend(m)
  const watch = new Outwatch(m)
  const field = new FieldArmy(m)
  const lines = army ? new Lines(m, [watch, field], [], 'medium') : null
  m.begin()
  let cool = 0
  let said = 0

  for (let t = 0; !m.result && t < 600; t += DT) {
    if ((said -= DT) <= 0) {
      said = 20
      m.command({ command: 'attack-wall' })
    }
    if (kind === 'fight') {
      const foes = m.heroTargets('attacker')
      let to = null as { x: number; z: number; id: number; r: number } | null
      let near = 9
      for (const f of foes) {
        const d = Math.sqrt((f.x - hero.x) * (f.x - hero.x) + (f.z - hero.z) * (f.z - hero.z)) - f.r + (f.thing ? 4 : 0)
        if (d < near) { near = d; to = f }
      }
      let lead = null as { x: number; z: number } | null
      if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
      else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
      const go = to ?? lead
      if (go) {
        const dx = go.x - hero.x
        const dz = go.z - hero.z
        const d = Math.sqrt(dx * dx + dz * dz)
        if (d > 1.6) {
          hero.x += (dx / d) * 5 * DT
          hero.z += (dz / d) * 5 * DT
        }
        if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) {
          cool = 0.5
          m.strikeAt('attacker', to.id, BLOW, 4, hero.x, hero.z)
        }
      }
    }
    m.step(DT)
    watch.step(DT)
    field.step(DT)
    lines?.step(DT)

    m.events.length = 0
  }
  lines?.dispose()
  return { m, win: m.result?.winner === 'attacker' }
}

for (const attacker of FACTION_IDS) for (const army of [false, true]) {
  let wins = 0, n = 0, wall = 0, left = 0, broke = 0
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13, army)
    n++
    if (r.win) wins++
    if (r.m.opening) broke++
    wall += r.m.stage1Time
    left += r.m.own('attacker').left / r.m.own('attacker').total
  }
  console.log(attacker, army ? 'battle lines' : 'baseline', wins, 'wins of', n, broke, 'breaches, mean wall time', Math.round(wall / n), 's, survivors', Math.round(100 * left / n), '%')
}
