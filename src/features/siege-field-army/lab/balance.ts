// Whole sieges without a picture that a player attacks, each fought twice: without the army outside the walls and with it.
// Who wins, how long the wall holds, how many are left, and when the field was won.
//   stand  the hero stays in the camp and only gives the one order
//   fight  the hero goes with the foremost squad and strikes what is in reach (`BLOW` damage, twice a second)
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-field-army/lab/balance.ts <stand|fight> [seeds] [trophies]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { FieldArmy } from '../siege.ts'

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
  const field = army ? new FieldArmy(m) : null
  m.begin()
  let cool = 0
  let said = 0
  let won = -1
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
        const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
        if (d < near) [near, to] = [d, f]
      }
      let lead = null as { x: number; z: number } | null
      if (m.stage === 'inner') for (const u of m.inner!.units) lead = u.side === 'attacker' && u.soldiers ? { x: -u.x, z: -u.z } : lead
      else for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && (!lead || b.proxy.z > lead.z)) lead = b.proxy
      const go = to ?? lead
      if (go) {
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
    }
    m.step(DT)
    field?.step(DT)
    if (field && won < 0 && !field.left) won = m.stage1Time
    m.events.length = 0
  }
  return { m, field, won, win: m.result?.winner === 'attacker' }
}

for (const attacker of FACTION_IDS) for (const army of [false, true]) {
  let [wins, n, wall, left, broke] = [0, 0, 0, 0, 0]
  const each: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const r = play(attacker, defender, 11 + i * 13, army)
    n++
    if (r.win) wins++
    if (r.m.opening) broke++
    wall += r.m.stage1Time
    left += r.m.own('attacker').left / r.m.own('attacker').total
    each.push(`${defender} ${r.win ? 'A' : 'D'}${r.m.stage1Time.toFixed(0)}${army ? `/${r.won.toFixed(0)}/${r.field!.left}` : ''}`)
  }
  console.log(kind, attacker.padEnd(5), army ? 'with   ' : 'without', `won ${wins}/${n}, breached ${broke}, wall ${(wall / n).toFixed(0)} s, own left ${((100 * left) / n).toFixed(0)}%`, '|', each.join(' '))
}
