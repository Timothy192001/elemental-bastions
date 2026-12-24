// Balance check: 500 duels (somebody who chains, parries and dodges against somebody who mashes) and 100 raids on a
// city, all with the game's own rules and none of its pictures. Prints a short report; ends with exit code 1 when
// mashing beats tactical play or a win rate has left its range.
//
//   node --experimental-strip-types tools/sim/balance-sim.ts [--seed 7] [--check-space]
//
// The same seed gives the same report (its times aside). How the two are played: `duel.ts`, `siege.ts`, README.md.
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { planRamparts } from '../../src/bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, FACTION_NAMES, makeRng, type FactionId } from '../../src/bases/core/index.ts'
import { starterBaseLayout } from '../../src/bases/layout/index.ts'
import type { ElementId } from '../../src/game/elements.ts'
import { SPAM_STYLES, runDuel, runDummy, type DuelResult, type SpamStyle } from './duel.ts'
import { compareSpaces } from './fast-space.ts'
import { runSiege, type Plan, type SiegeResult } from './siege.ts'

/** What counts as broken. Shares are 0-1. Wide on purpose: a gate is there for a rule that broke, not for bad luck. */
const GATES = {
  /** Flow against each way of mashing: under `least` mashing is about as good. Over `most` of all duels together there is
   *  no fight left. */
  flow: { least: 0.6, most: 0.98 },
  /** The same, for each element that plays flow (against all four). */
  element: 0.5,
  /** Two equal fighters: neither side of the field may win more than this. */
  side: 0.85,
  timeouts: 0.05,
  /** Raids held: by cities that use everything, and by those whose garrison is left alone. */
  full: 0.7,
  /** The same for each single city: none may be the one that always falls. */
  city: 0.5,
  /** Waves each single city beats on average with everything in use: it has to get as far as the last one. (No player
   *  fights in these raids, so the last wave itself may go either way: that is only marked.) */
  wavesEach: 4,
  idle: 0.1,
  /** Champions beaten by the cities that held (any of the plans). */
  boss: 0.5,
  /** No free kill: with everything in use a champion stands at least so many seconds, on average, before every city. */
  bossSeconds: 30,
} as const
/** Below these a line is marked, but nothing fails. */
const WEAK = { pair: 0.35, city: 0.8, gate: 0.25 } as const
const BUDGET = 15

const DUELS = { perCell: 10, control: 5 } as const
const SIEGES: readonly (readonly [Plan, number])[] = [['full', 10], ['no-gate', 5], ['no-cannons', 5], ['idle', 5]]
const ELS: readonly ElementId[] = ['earth', 'water', 'fire', 'air']

interface Job { faction: FactionId; plan: Plan; seed: number }

if (isMainThread) await main()
else {
  const { jobs, next } = workerData as { jobs: Job[]; next: Int32Array }
  // (each takes the next raid nobody has begun)
  for (let i = Atomics.add(next, 0, 1); i < jobs.length; i = Atomics.add(next, 0, 1)) {
    parentPort!.postMessage([i, runSiege(jobs[i].faction, jobs[i].plan, jobs[i].seed)])
  }
}

async function main(): Promise<void> {
  const at = process.argv.indexOf('--seed')
  const seed = at < 0 ? 1 : Number(process.argv[at + 1])
  if (!Number.isInteger(seed)) throw new Error('--seed wants a whole number')
  if (process.argv.includes('--check-space')) return checkSpace(seed)

  const began = performance.now()
  const failed: string[] = []
  const notes: string[] = []
  const gate = (ok: boolean, what: string): void => void (ok || failed.push(what))
  const raids = runSieges(seed)
  duels(seed, gate, notes)
  sieges(await raids, gate, notes)

  const took = (performance.now() - began) / 1000
  // (a slow computer is no fault of the balance)
  if (took > BUDGET) notes.push(`took ${took.toFixed(1)} s, more than the ${BUDGET} s it should`)
  if (notes.length) console.log(`\nWORTH A LOOK\n${notes.map((n) => `  - ${n}`).join('\n')}`)
  if (failed.length) console.log(`\nFAILED\n${failed.map((n) => `  x ${n}`).join('\n')}`)
  console.log(`\n${failed.length ? 'BALANCE BROKEN' : 'BALANCE OK'} (${took.toFixed(1)} s, seed ${seed})`)
  process.exitCode = failed.length ? 1 : 0
}

// ---- duels ------------------------------------------------------------------------------------------------------------

type Gate = (ok: boolean, what: string) => void

function duels(seed: number, gate: Gate, notes: string[]): void {
  const rnd = makeRng(seed)
  interface Row { me: ElementId; foe: ElementId; spam: SpamStyle; won: number; r: DuelResult; i: 0 | 1 }
  const rows: Row[] = []
  for (const spam of SPAM_STYLES) for (const me of ELS) for (const foe of ELS) for (let n = 0; n < DUELS.perCell; n++) {
    // (each stands on the left in half of them)
    const i = (n % 2) as 0 | 1
    const a = { el: me, style: 'flow' } as const
    const b = { el: foe, style: spam }
    const r = i ? runDuel(b, a, rnd) : runDuel(a, b, rnd)
    rows.push({ me, foe, spam, r, i, won: r.winner < 0 ? 0.5 : r.winner === i ? 1 : 0 })
  }
  let left = 0
  const control = ELS.length * DUELS.control
  for (const el of ELS) for (let n = 0; n < DUELS.control; n++) {
    const { winner } = runDuel({ el, style: 'flow' }, { el, style: 'flow' }, rnd)
    left += winner < 0 ? 0.5 : winner === 0 ? 1 : 0
  }

  const share = (list: readonly Row[]): number => mean(list.map((r) => r.won))
  console.log(`DUELS  ${rows.length + control}: flow and parry against mashing, every element against every element`)
  console.log(`  ${pad('', 12)}${head('flow wins')}${ELS.map((e) => head(`as ${e}`)).join('')}${head('seconds')}${head('parries')}${head('dmg done')}${head('dmg taken')}`)
  for (const spam of SPAM_STYLES) {
    const list = rows.filter((r) => r.spam === spam)
    const all = share(list)
    const n = (f: (r: Row) => number, d = 1): string => mean(list.map(f)).toFixed(d).padStart(10)
    console.log(`  ${pad(spam, 12)}${pct(all)}${ELS.map((e) => pct(share(list.filter((r) => r.me === e)))).join('')}`
      + `${n((r) => r.r.seconds)}${n((r) => r.r.tally[r.i].parries)}${n((r) => r.r.tally[r.i].damage, 0)}${n((r) => r.r.tally[1 - r.i].damage, 0)}`)
    gate(all >= GATES.flow.least, `flow wins only ${say(all)} against ${spam} (at least ${say(GATES.flow.least)})`)
  }
  const total = share(rows)
  gate(total <= GATES.flow.most, `flow wins ${say(total)} of all its duels (at most ${say(GATES.flow.most)})`)
  for (const me of ELS) {
    const own = share(rows.filter((r) => r.me === me))
    gate(own >= GATES.element, `${me} played with flow wins only ${say(own)} against mashing (at least ${say(GATES.element)})`)
    for (const foe of ELS) {
      const s = share(rows.filter((r) => r.me === me && r.foe === foe))
      if (s < WEAK.pair) notes.push(`${me} with flow wins only ${say(s)} against a mashing ${foe}`)
    }
  }
  const late = mean(rows.map((r) => (r.r.timeout ? 1 : 0)))
  gate(late <= GATES.timeouts, `${say(late)} of the duels ran out of time (at most ${say(GATES.timeouts)})`)
  const side = left / control
  console.log(`  control: flow against flow of the same element, the left side wins ${say(side)} of ${control}`)
  gate(side <= GATES.side && side >= 1 - GATES.side, `the left side wins ${say(side)} of equal duels: the duel itself is not fair`)

  const styles = ['flow', ...SPAM_STYLES] as const
  console.log(`\n  damage a second on a foe who does nothing${ELS.map((e) => head(e)).join('')}`)
  const dps = styles.map((s) => ELS.map((e) => runDummy(e, s, rnd)))
  styles.forEach((s, i) => console.log(`  ${pad(s, 41)}${dps[i].map((v) => v.toFixed(1).padStart(10)).join('')}`))
  styles.forEach((s, i) => ELS.forEach((e, k) => gate(i === 0 || dps[0][k] > dps[i][k], `${e}: ${s} does ${dps[i][k].toFixed(1)} damage a second, flow only ${dps[0][k].toFixed(1)}`)))
}

// ---- sieges -----------------------------------------------------------------------------------------------------------

function runSieges(seed: number): Promise<SiegeResult[]> {
  const jobs: Job[] = SIEGES.flatMap(([plan, n]) => FACTION_IDS.flatMap((faction) => Array.from({ length: n }, (_, k) => ({ faction, plan, seed: seed * 100 + k }))))
  const next = new Int32Array(new SharedArrayBuffer(4))
  const out: SiegeResult[] = []
  const work = Array.from({ length: Math.min(jobs.length, Math.max(1, availableParallelism())) }, () => new Promise<void>((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { jobs, next } })
    w.on('message', ([i, r]: [number, SiegeResult]) => (out[i] = r))
    w.on('error', fail)
    w.on('exit', (code) => (code ? fail(new Error(`a siege worker stopped with code ${code}`)) : done()))
  }))
  return Promise.all(work).then(() => {
    if (out.filter(Boolean).length !== jobs.length) throw new Error('some sieges were never played')
    return out
  })
}

function sieges(all: readonly SiegeResult[], gate: Gate, notes: string[]): void {
  const of = (plan: Plan, f?: FactionId): SiegeResult[] => all.filter((r) => r.plan === plan && (!f || r.faction === f))
  const held = (l: readonly SiegeResult[]): number => mean(l.map((r) => (r.held ? 1 : 0)))
  const waves = (l: readonly SiegeResult[]): number => mean(l.map((r) => r.waves))
  const name = (f: FactionId): string => FACTION_NAMES[f]

  console.log(`\nSIEGES ${all.length}: five waves on each city, then a level 1 champion; no player helps`)
  console.log(`  ${pad('', 12)}${head('held')}${head('waves')}${FACTION_IDS.map((f) => head(f)).join('')}`)
  for (const [plan] of SIEGES) {
    const l = of(plan)
    console.log(`  ${pad(plan, 12)}${pct(held(l))}${waves(l).toFixed(1).padStart(10)}${FACTION_IDS.map((f) => pct(held(of(plan, f)))).join('')}`)
  }

  console.log(`\n  with everything${pad('', 5)}${FACTION_IDS.map((f) => head(f)).join('')}`)
  const line = (what: string, f: (l: SiegeResult[]) => string): void => console.log(`  ${pad(what, 20)}${FACTION_IDS.map((id) => f(of('full', id)).padStart(10)).join('')}`)
  line('cannon damage a s', (l) => (sum(l.map((r) => r.cannonDamage)) / sum(l.map((r) => r.fightTime))).toFixed(0))
  line('damage a shell', (l) => (sum(l.map((r) => r.cannonDamage)) / sum(l.map((r) => r.shells))).toFixed(0))
  line('gate at the end', (l) => say(mean(l.map((r) => r.gate))))
  line('kept off the gate', (l) => say(sum(l.map((r) => r.warded)) / sum(l.map((r) => r.warded + r.gateTook))))
  line('champion beaten', (l) => `${l.filter((r) => r.boss?.won).length} of ${l.filter((r) => r.boss).length}`)
  line('in seconds', (l) => mean(l.flatMap((r) => (r.boss?.won ? [r.boss.seconds] : []))).toFixed(0))
  line('gate after it', (l) => say(mean(l.flatMap((r) => (r.boss ? [r.boss.gate] : [])))))

  const full = held(of('full'))
  gate(full >= GATES.full, `a city that uses everything holds only ${say(full)} (at least ${say(GATES.full)})`)
  gate(held(of('idle')) <= GATES.idle, `a garrison left alone holds ${say(held(of('idle')))} (at most ${say(GATES.idle)})`)
  gate(waves(of('full')) > waves(of('no-cannons')), 'the cannons make no difference')
  gate(waves(of('full')) > waves(of('no-gate')), 'portcullis, timber and drops make no difference')
  gate(sum(of('full').map((r) => r.warded)) > 0, 'the portcullis and the timber keep nothing off the gate')
  for (const f of FACTION_IDS) {
    const l = of('full', f)
    gate(waves(l) >= GATES.wavesEach, `${name(f)}'s city beats only ${waves(l).toFixed(1)} waves with everything in use (at least ${GATES.wavesEach})`)
    gate(held(l) >= GATES.city, `${name(f)}'s city holds only ${say(held(l))} with everything in use (at least ${say(GATES.city)})`)
    const met = l.flatMap((r) => (r.boss ? [r.boss.seconds] : []))
    gate(!met.length || mean(met) >= GATES.bossSeconds, `the champion before ${name(f)}'s city is done after ${mean(met).toFixed(0)} s (at least ${GATES.bossSeconds})`)
    if (held(l) < WEAK.city) notes.push(`${name(f)}'s city falls in ${say(1 - held(l))} of its raids with everything in use, after ${waves(l).toFixed(1)} waves on average`)
    const low = mean(l.map((r) => r.gate))
    if (low < WEAK.gate) notes.push(`${name(f)}'s gate has ${say(low)} left on average when its raids end`)
  }
  const bosses = all.flatMap((r) => (r.boss ? [r.boss.won ? 1 : 0] : []))
  const beaten = mean(bosses)
  gate(bosses.length > 0 && beaten >= GATES.boss, `only ${say(beaten)} of ${bosses.length} champions were beaten (at least ${say(GATES.boss)})`)
  if (beaten === 1) notes.push(`every one of ${bosses.length} champions was beaten`)
}

// ---- small things -----------------------------------------------------------------------------------------------------

function checkSpace(seed: number): void {
  let bad = 0
  for (const f of FACTION_IDS) {
    const { asked, wrong } = compareSpaces(planRamparts({ ...starterBaseLayout(f, 1), solids: [] }), makeRng(seed), 20_000)
    console.log(`${f}: ${asked} questions, ${wrong} answered otherwise than RampartSpace`)
    bad += wrong
  }
  process.exitCode = bad ? 1 : 0
}

function sum(l: readonly number[]): number {
  return l.reduce((a, b) => a + b, 0)
}
function mean(l: readonly number[]): number {
  return l.length ? sum(l) / l.length : 0
}
function say(v: number): string {
  return `${Math.round(v * 100)}%`
}
function pct(v: number): string {
  return say(v).padStart(10)
}
function pad(s: string, n: number): string {
  return s.padEnd(n)
}
function head(s: string): string {
  return s.padStart(10)
}
