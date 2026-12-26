// Whole sieges without a picture, the computer on both sides: without the champion, with it left alone, and with a hero who
// fights it. Who wins, how long, how long it stood. About 25 s an attacker.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champions/lab/balance.ts <attacker> [seeds] [trophies]
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { MatchPlay } from './play.ts'

const argv = (globalThis as { process?: { argv: string[] } }).process?.argv ?? []
const attacker = (argv[2] ?? 'flame') as FactionId
const seeds = Number(argv[3] ?? 2)
const trophies = Number(argv[4] ?? 2000)
/** a hero's damage a second on it, dodging and all */
const HERO = 45
const KINDS = [['none', null, 0], ['attack, alone', 'attacker', 0], ['attack, fought', 'attacker', HERO], ['defend, alone', 'defender', 0], ['defend, fought', 'defender', HERO]] as const
for (const [name, foes, hero] of KINDS) {
  let won = 0
  let n = 0
  const more: string[] = []
  for (const defender of FACTION_IDS) if (defender !== attacker) for (let i = 0; i < seeds; i++) {
    const p = new MatchPlay(attacker, defender, 11 + i * 13, trophies, foes)
    p.hero = hero
    p.run()
    n++
    if (p.match.result!.winner === 'attacker') won++
    more.push(`${defender} ${p.match.result!.winner === 'attacker' ? 'A' : 'D'}${(p.match.stage1Time + p.match.stage2Time).toFixed(0)}${foes ? `/${p.encounter!.felled ? 'fell' : 'stood'} ${p.lived.toFixed(0)}s ${p.hits}h` : ''}`)
  }
  console.log(attacker, String(trophies), name.padEnd(15), `attackers won ${won}/${n} |`, more.join(', '))
}
