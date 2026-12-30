// Whole sieges without a picture, the computer on both sides: today's (the third wave's champion), and with the elemental
// fighters instead; each left alone and fought by a hero. Who wins, how long, what the fighters did.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-enemy-elemental-fighters/lab/balance.ts [attackers] [seeds] [trophies] [kinds, e.g. fighters]
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { Play, type Kind } from './play.ts'

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const attackers = (argv[2] && argv[2] !== 'all' ? argv[2].split(',') : FACTION_IDS) as FactionId[]
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 2000)
const only = argv[5] ?? ''
/** a hero's damage a second on them, dodging and all (as siege-champions' lab) */
const HERO = 45
const KINDS: readonly (readonly [string, Kind, number])[] = [['none', 'none', 0], ['champion, alone', 'champion', 0], ['champion, fought', 'champion', HERO], ['fighters, alone', 'fighters', 0], ['fighters, fought', 'fighters', HERO]]
const total = new Map<string, [number, number]>()
for (const attacker of attackers) for (const [name, kind, hero] of KINDS) {
  if (only && !name.includes(only)) continue
  let won = 0
  let n = 0
  const more: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const p = new Play(attacker, defender, 11 + i * 13, trophies, kind)
    p.hero = hero
    p.run()
    const r = p.match.result!
    n++
    if (r.winner === 'attacker') won++
    const c = p.cadre
    more.push(`${defender} ${r.winner === 'attacker' ? 'A' : 'D'}${(r.stage1Time + r.stage2Time).toFixed(0)}${c ? `/${c.tally.casts}c ${c.tally.soldiersHit}h ${c.tally.felled}f` : ''}`)
  }
  const t = total.get(name) ?? [0, 0]
  total.set(name, [t[0] + won, t[1] + n])
  console.log(attacker, String(trophies), name.padEnd(17), `attackers won ${won}/${n} |`, more.join(', '))
}
for (const [name, [w, n]] of total) console.log('all'.padEnd(6), name.padEnd(17), `attackers won ${w}/${n}`)
