// Whole attack sieges without a picture, from the first step out of the camp to the result, each watched by this feature's
// `EndWatch`: who wins, how long the battle takes, when the front reaches the walls, the breach and the keep, whether every
// beat came in its order, how often the watch had to step in, and whether any siege stood still. A stand-in for the player
// walks with the foremost squad, strikes what is in reach and gets up again where the stage would put them.
//   lead: the player orders the army on to the walls at the start (as nearly everybody does)
//   idle: the player gives no order at all: the battle must still come to an end, and not by the clock alone
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-end-flow/lab/balance.ts [seeds] [trophies] [lead|idle|both]
import * as YUKA from 'yuka'
import { FACTION_IDS } from '../../../bases/core/index.ts'
import { FACE } from '../../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../../bases/siege/squads/index.ts'
import { BEATS, clock as whole, inOrder } from '../rules.ts'

const clock = (s: number): string => (s === s && Number.isFinite(s) ? whole(s) : '\u2014')
import { EndWatch } from '../watch.ts'

const DT = 1 / 20
const LONGEST = 900
/** The stand-in's blow, how often, its reach; the share of a blow on the hero they feel (as `Stage3`) and their health. */
const HERO = { blow: 26, every: 0.55, reach: 2.4, speed: 4.6, taken: 0.35, most: 0.18, hp: 100, down: 6 } as const

export interface Run {
  attacker: string
  defender: string
  seed: number
  mode: 'lead' | 'idle'
  won: boolean
  reason: string
  length: number
  at: Record<string, number>
  ordered: boolean
  stepped: Record<string, number>
  stuck: boolean
  falls: number
}

export function fight(attacker: (typeof FACTION_IDS)[number], defender: (typeof FACTION_IDS)[number], seed: number, trophies: number, mode: 'lead' | 'idle'): Run {
  const base = generateAiBase(trophies, seed, defender)
  const army = generateAiBase(trophies, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player: 'attacker', trophies: { attack: trophies, defend: trophies }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  const w = new EndWatch(m)
  const camp = m.ground.field.camp.maxZ + 6
  const hero = { x: 0, z: camp, yaw: 0, up: true }
  m.hero = hero
  let hp: number = HERO.hp
  let downT = 0
  let blowT = 0
  let falls = 0
  m.onHero = (damage) => {
    if (!hero.up) return
    hp -= Math.min(damage * HERO.taken, HERO.hp * HERO.most)
    if (hp > 0) return
    hero.up = false
    downT = HERO.down
    falls++
  }
  m.begin()
  if (mode === 'lead') m.command({ command: 'attack-wall' })
  let was = m.phase
  for (let t = 0; t < LONGEST && !m.result; t += DT) {
    m.step(DT)
    w.step(DT)
    m.events.length = 0
    if (m.phase !== was) {
      was = m.phase
      // (as the stage does: nobody runs the whole field again, a hero far off comes in with the squads)
      if (m.phase === 'stage2_inner_citadel' && hero.up && hero.z < FACE - 16 && m.opening) Object.assign(hero, { x: m.opening.x, z: FACE - 4 })
    }
    if (!hero.up) {
      if ((downT -= DT) > 0) continue
      hp = HERO.hp
      hero.up = true
      const inside = m.stage === 'inner' && m.opening
      Object.assign(hero, inside ? { x: m.opening!.x, z: FACE - 4 } : { x: 0, z: camp })
    }
    step(m, hero, DT)
    if ((blowT -= DT) <= 0) {
      blowT = HERO.every
      let best = -1
      let near: number = HERO.reach
      for (const q of m.heroTargets('attacker')) {
        const d = Math.hypot(q.x - hero.x, q.z - hero.z) - q.r
        if (d < near) {
          near = d
          best = q.id
        }
      }
      if (best >= 0) m.strikeAt('attacker', best, HERO.blow, 1, hero.x, hero.z)
    }
  }
  const at: Record<string, number> = {}
  for (const b of BEATS) at[b] = w.at[b]
  return {
    attacker, defender, seed, mode, won: m.result?.winner === 'attacker', reason: m.result?.reason ?? 'none', length: w.clock, at,
    ordered: inOrder(w.order), stepped: { ...w.stepped }, stuck: !m.result, falls,
  }
}

/** The stand-in walks a little behind the foremost of the army, or into the streets with it. */
function step(m: SiegeMatch, hero: { x: number; z: number; yaw: number }, dt: number): void {
  let tx = hero.x
  let tz = hero.z
  if (m.stage === 'outer') {
    let best = -Infinity
    for (const b of m.bands.values()) if (b.q.side === 'attack' && b.q.members.length && b.proxy.z > best) {
      best = b.proxy.z
      tx = b.proxy.x
      tz = b.proxy.z - 1.5
    }
  } else if (m.stage === 'inner') {
    // (inside, the nearest foe the army fights, or with the army)
    let near = Infinity
    for (const q of m.heroTargets('attacker')) {
      const d = Math.hypot(q.x - hero.x, q.z - hero.z)
      if (d < near) {
        near = d
        tx = q.x
        tz = q.z
      }
    }
  }
  const dx = tx - hero.x
  const dz = tz - hero.z
  const d = Math.hypot(dx, dz)
  if (d < 1.2) return
  const go = Math.min(d - 1.2, HERO.speed * dt)
  hero.x += (dx / d) * go
  hero.z += (dz / d) * go
  hero.yaw = Math.atan2(dx, dz)
}

const mean = (a: number[]): number => (a.length ? a.reduce((n, x) => n + x, 0) / a.length : NaN)
const median = (a: number[]): number => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  return s[Math.floor(s.length / 2)]
}
const pct = (n: number, of: number): string => `${of ? Math.round((n / of) * 100) : 0}%`

export function report(runs: Run[]): string {
  const out: string[] = []
  for (const mode of ['lead', 'idle'] as const) {
    const rs = runs.filter((r) => r.mode === mode)
    if (!rs.length) continue
    const won = rs.filter((r) => r.won)
    const reasons = new Map<string, number>()
    for (const r of rs) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1)
    const timed = (b: string): number[] => rs.map((r) => r.at[b]).filter((x) => x === x)
    const stepped = new Map<string, number>()
    for (const r of rs) for (const [k, v] of Object.entries(r.stepped)) if (v) stepped.set(k, (stepped.get(k) ?? 0) + v)
    out.push(
      `${mode}: ${rs.length} sieges, won ${won.length} (${pct(won.length, rs.length)}), ${[...reasons].map(([k, v]) => `${k} ${v}`).join(', ')}`,
      `  length mean ${clock(mean(rs.map((r) => r.length)))}, median ${clock(median(rs.map((r) => r.length)))}, longest ${clock(Math.max(...rs.map((r) => r.length)))}; won in ${clock(mean(won.map((r) => r.length)))} on average`,
      `  at the walls ${pct(timed('walls').length, rs.length)} (median ${clock(median(timed('walls')))}), breached ${pct(timed('breach').length, rs.length)} (median ${clock(median(timed('breach')))}), keep reached ${pct(timed('keep').length, rs.length)} (median ${clock(median(timed('keep')))})`,
      `  beats in order ${rs.filter((r) => r.ordered).length}/${rs.length}, stuck ${rs.filter((r) => r.stuck).length}, the watch stepped in: ${[...stepped].map(([k, v]) => `${k} ${v}`).join(', ') || 'never'}; hero falls ${mean(rs.map((r) => r.falls)).toFixed(1)} a siege`,
    )
  }
  return out.join('\n')
}

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
if (argv[1]?.endsWith('balance.ts')) {
  const seeds = Number(argv[2] ?? 1)
  const trophies = Number(argv[3] ?? 800)
  const modes = argv[4] === 'lead' || argv[4] === 'idle' ? [argv[4]] : (['lead', 'idle'] as const)
  const runs: Run[] = []
  for (const mode of modes) for (const a of FACTION_IDS) for (const d of FACTION_IDS) {
    if (a === d) continue
    for (let i = 0; i < seeds; i++) {
      const r = fight(a, d, 11 + i * 13, trophies, mode as 'lead' | 'idle')
      runs.push(r)
      console.log(`${mode} ${a}>${d}`.padEnd(18), (r.won ? 'won' : 'lost').padEnd(5), r.reason.padEnd(17), clock(r.length).padStart(5), `walls ${clock(r.at.walls)} breach ${clock(r.at.breach)} keep ${clock(r.at.keep)}`, r.ordered ? 'in order' : 'OUT OF ORDER', r.stuck ? 'STUCK' : '', JSON.stringify(r.stepped))
    }
  }
  console.log(`\n${trophies} trophies\n${report(runs)}`)
}
