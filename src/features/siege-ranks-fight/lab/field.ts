// Whole sieges without a picture, the player attacking: where the marching ranks are while the field is fought for, and what
// they do to the outcome. The hero goes with the foremost squad and strikes what is in reach.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-ranks-fight/lab/field.ts <before|after> [seeds] [charge|left|right|split|wall] [line|wedge|phalanx] [log]
import * as YUKA from 'yuka'
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { Army, type Order, type Shape } from '../../astra-siege-grand-army-tactics/army.ts'
import { Outwatch, extend } from '../../astra-siege-long-approach-garrison/approach.ts'
import { FieldArmy } from '../../siege-field-army/siege.ts'

const DT = 1 / 20
const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const [when = 'before', many = '1', order = 'charge', shape = 'line', log = ''] = argv.slice(2)
if (when === 'after') {
  const { default: plugin } = await import(String('../register.ts'))
  plugin.mount({})
}

export function play(attacker: FactionId, defender: FactionId, seed: number) {
  const trophies = 800
  const base = generateAiBase(trophies, seed, defender)
  const own = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: own.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const hero = (m.hero = { x: 0, z: FACE - 128, yaw: 0, up: true })
  extend(m)
  const army = new Army(m, 'medium')
  army.shape = shape as Shape
  const watch = new Outwatch(m)
  const field = new FieldArmy(m)
  m.begin()
  let cool = 0, said = 0, n = 0, through = 0, idle = 0, beyond = 0, ahead = 0, behind = 0, pressed = 0
  for (let t = 0, k = 0; !m.result && t < 600; t += DT, k++) {
    if ((said -= DT) <= 0) {
      said = 20
      if (order === 'split') m.scene.squads.forEach((s, i) => m.command({ command: i % 2 ? 'flank-right' : 'flank-left', squads: [s.id] }))
      else army.give((order === 'wall' ? 'gate' : order) as Order)
    }
    let lead = { x: 0, z: -Infinity }
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > lead.z) lead = b.proxy
    let to: { x: number; z: number; id: number; r: number } | null = null
    let near = 9
    for (const f of m.heroTargets('attacker')) {
      const d = Math.hypot(f.x - hero.x, f.z - hero.z) - f.r + (f.thing ? 4 : 0)
      if (d < near) [near, to] = [d, f]
    }
    const go = to ?? (m.stage === 'outer' ? lead : { x: 0, z: 10 })
    const dx = go.x - hero.x, dz = go.z - hero.z, d = Math.hypot(dx, dz)
    if (d > 1.6) { hero.x += (dx / d) * 5 * DT; hero.z += (dz / d) * 5 * DT }
    if ((cool -= DT) <= 0 && to && d < 2.6 + to.r) { cool = 0.5; m.strikeAt('attacker', to.id, 16, 4, hero.x, hero.z) }
    m.step(DT)
    army.step(DT); watch.step(DT); field.step(DT)
    m.events.length = 0
    if (m.stage !== 'outer' || k % 5) continue
    const foes = m.figures().filter((f) => f.alive && f.side === 'defender' && f.lift < 1 && f.z < FACE - 4)
    const ours = m.figures().filter((f) => f.alive && f.side === 'attacker')
    const men = army.figures.filter((f) => f.alive)
    n++
    for (const f of men) {
      if (foes.some((e) => (e.x - f.x) ** 2 + (e.z - f.z) ** 2 < 0.7)) through++
      if (f.z > FACE - 9 && lead.z < FACE - 24) idle++
      if (foes.some((e) => e.z > lead.z - 9 && e.z < f.z - 2 && Math.abs(e.x - f.x) < 9)) beyond++
      if (ours.some((e) => (e.x - f.x) ** 2 + (e.z - f.z) ** 2 < 0.25)) pressed++
    }
    const front = Math.max(...men.map((f) => f.z), -999)
    ahead += Math.max(0, front - lead.z); behind += Math.max(0, lead.z - front)
    if (log && k % 80 === 0) {
      const f = army['fronts'] as Float64Array
      console.log(`t${t.toFixed(0)} lead ${lead.x.toFixed(0)},${lead.z.toFixed(0)} fronts ${[...f].map((v) => v.toFixed(0)).join(' ')} ranks ${men.length} |`, [...m.bands.values()].filter((b) => b.q.side === 'defend' && b.q.members.length).map((b) => `${b.id.replace('outwatch', 'ow').replace('field', 'f')}:${b.q.members.length}@${b.proxy.x.toFixed(0)},${b.proxy.z.toFixed(0)}`).join(' '))
    }
  }
  const men = army.size * n
  return { win: m.result?.winner === 'attacker', wall: m.stage1Time, open: !!m.opening, left: m.own('attacker').left, through: through / men, idle: idle / men, beyond: beyond / men, pressed: pressed / men, ahead: ahead / n, behind: behind / n }
}

const all: ReturnType<typeof play>[] = []
for (const a of FACTION_IDS) for (const d of FACTION_IDS) if (a !== d && (!log || (a === 'tide' && d === 'flame'))) for (let i = 0; i < Number(many); i++) all.push(play(a, d, 11 + i * 13))
const mean = (f: (r: (typeof all)[number]) => number): number => all.reduce((s, r) => s + f(r), 0) / all.length
const pc = (v: number): string => `${(100 * v).toFixed(1)}%`
console.log(`${when} ${order} ${shape}: ${all.length} sieges, won ${all.filter((r) => r.win).length}, wall open ${all.filter((r) => r.open).length} after ${mean((r) => r.wall).toFixed(0)} s, ${mean((r) => r.left).toFixed(1)} left; ranks inside a living foe ${pc(mean((r) => r.through))}, inside a friend ${pc(mean((r) => r.pressed))}, gone past foes that still stand ${pc(mean((r) => r.beyond))}, waiting at the wall's foot ${pc(mean((r) => r.idle))}, ${mean((r) => r.ahead).toFixed(1)} m ahead of the foremost squad / ${mean((r) => r.behind).toFixed(1)} m behind`)
