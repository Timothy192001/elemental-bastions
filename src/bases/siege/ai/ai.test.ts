import assert from 'node:assert/strict'
import {
  ATTACKER, AttackCommander, CITADEL, DefendCommander, TOP_TROPHIES, YARD, aiSkill, forecast,
  type AttackRequest, type GuardView, type SiegeView, type SquadView, type TurretView,
} from './index.ts'
import { simulateSiege, type SimResult } from './sim.ts'

type Loose<T> = { -readonly [K in keyof T]: T[K] }
interface View extends Loose<SiegeView> {
  squads: Loose<SquadView>[]
  guards: Loose<GuardView>[]
  turrets: Loose<TurretView>[]
  sections: { id: string; hp: number }[]
}

const LANES = ['left', 'center', 'right']
const turret = (id: string, lane: string): Loose<TurretView> => ({ id, lanes: [lane], hp: 400, dps: 14, range: 60 })
function scene(): View {
  return {
    stage: 'outer', timeLeft: 240, heroUp: true,
    lanes: LANES.map((id) => ({ id, section: `wall-${id}`, length: 100, traps: 0 })),
    sections: LANES.map((id) => ({ id: `wall-${id}`, hp: 2400 })),
    turrets: LANES.flatMap((id) => [turret(`${id}-a`, id), turret(`${id}-b`, id)]),
    squads: [0, 1, 2, 3].map((i) => ({ id: `s${i}`, lane: null, left: 100, hp: 600, dps: 36, siege: 36, speed: 3.5, shielded: false, breaching: false })),
    guards: [0, 1].map((i) => ({ id: `g${i}`, post: YARD, ready: true, out: false, hp: 400, dps: 20 })),
    rules: { marchSpeed: 0.6, marchTaken: 0.25, underWall: 0.4, cover: 0.6, turretReach: 20, breach: 1.8 },
  }
}
const lane = (v: View, id: string) => v.lanes.find((l) => l.id === id)!

function attacker(v: View, refuse: (r: AttackRequest) => number = () => 0, trophies = TOP_TROPHIES) {
  const asked: AttackRequest[] = []
  const taken: AttackRequest[] = []
  const calls: string[] = []
  const ai = new AttackCommander({
    issue(r) {
      asked.push(r)
      const wait = refuse(r)
      if (wait > 0) return { ok: false, wait }
      taken.push(r)
      return { ok: true }
    },
    breach(id, section) {
      calls.push(`${id}:${section}`)
      v.squads.find((s) => s.id === id)!.breaching = section !== null
    },
  }, { trophies, seed: 3 })
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.1) ai.step(0.1, v)
  }
  return { ai, asked, taken, calls, run }
}
function defender(v: View, trophies = TOP_TROPHIES, seed = 3) {
  const focus: (string | null)[] = []
  const ai = new DefendCommander({
    deploy(id, post, out) {
      Object.assign(v.guards.find((g) => g.id === id)!, { post, out })
    },
    focus: (id) => focus.push(id),
  }, { trophies, seed })
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 0.1) ai.step(0.1, v)
  }
  return { ai, focus, run }
}

// ---- skill: from trophies, always better, whatever the number ----
for (let t = 0; t < TOP_TROPHIES; t += 500) {
  const a = aiSkill(t)
  const b = aiSkill(t + 500)
  assert.ok(b.think < a.think && b.error < a.error && b.care > a.care && b.gather > a.gather)
}
assert.deepEqual(aiSkill(NaN), aiSkill(0))
assert.deepEqual(aiSkill(-50), aiSkill(0))
assert.deepEqual(aiSkill(99999), aiSkill(TOP_TROPHIES))

// ---- the forecast ----
{
  const v = scene()
  const at = lane(v, 'center')
  const plain = forecast(v, at, 'rush')
  assert.ok(plain > 0 && plain < 1)
  assert.ok(forecast(v, at, 'march') > plain, 'shields pay under fire')
  v.guards.forEach((g) => (g.post = 'center'))
  assert.ok(forecast(v, at, 'rush') < plain, 'guards cost')
  assert.equal(forecast(v, at, 'rush', false), plain, 'unless they are left out')
  v.timeLeft = 20
  assert.ok(forecast(v, at, 'rush') < 0, 'too late to get through')
}

// ---- the attacker's choices ----
{
  // turrets everywhere: under shields
  const v = scene()
  const a = attacker(v)
  a.run(1)
  assert.equal(a.taken.length, 1)
  assert.equal(a.taken[0].command, 'shield-march')
}
for (const [open, command] of [['left', 'flank-left'], ['right', 'flank-right'], ['center', 'attack-wall']]) {
  // a lane without turrets: straight down it, by the order that means that road
  const v = scene()
  v.turrets = v.turrets.filter((t) => !t.lanes.includes(open))
  const a = attacker(v)
  a.run(1)
  assert.equal(a.taken[0].command, command)
  if (command === 'attack-wall') assert.equal(a.taken[0].target, 'wall-center')
}
{
  // weak turrets and useless shields: silence the turrets, the weakest first, then the wall
  const v = scene()
  v.rules = { ...v.rules, marchTaken: 1 }
  v.turrets.forEach((t) => Object.assign(t, { hp: 60, dps: 40 }))
  v.turrets.find((t) => t.id === 'center-b')!.hp = 20
  v.lanes = v.lanes.map((l) => (l.id === 'center' ? l : { ...l, length: 200 }))
  v.squads.forEach((s) => Object.assign(s, { lane: 'center', left: 60 }))
  const a = attacker(v)
  a.run(1)
  assert.deepEqual(a.taken[0], { command: 'focus-turrets', target: 'center-b' })
  v.turrets.find((t) => t.id === 'center-b')!.hp = 0
  a.run(1)
  assert.deepEqual(a.taken[1], { command: 'focus-turrets', target: 'center-a' }, 'on to the next')
  v.turrets.find((t) => t.id === 'center-a')!.hp = 0
  a.run(1)
  assert.equal(a.taken[2].command, 'attack-wall')
}
{
  // refused: it takes the next best at once and does not ask again before the wait is over
  const v = scene()
  const a = attacker(v, (r) => (r.command === 'shield-march' ? 20 : 0))
  a.run(5)
  assert.ok(a.taken.length >= 1 && a.taken.every((r) => r.command !== 'shield-march'))
  assert.equal(new Set(a.asked.filter((r) => r.command === 'shield-march').map((r) => r.lane)).size, a.asked.filter((r) => r.command === 'shield-march').length)
}
{
  // an order that leads nowhere is given up for another
  const v = scene()
  const a = attacker(v)
  a.run(ATTACKER.stuck * 3)
  assert.ok(a.taken.length >= 2 && a.taken.length <= 6, `${a.taken.length} orders`)
  assert.notEqual(JSON.stringify(a.taken[0]), JSON.stringify(a.taken[1]))
}
{
  // everything refused: it keeps trying, but does not flood the siege
  const v = scene()
  const a = attacker(v, () => 1)
  a.run(60)
  assert.equal(a.taken.length, 0)
  assert.ok(a.asked.length > 20 && a.asked.length <= (60 / a.ai.skill.think) * 9)
}

// ---- timing the breach ----
function atWall(v: View, how: number): ReturnType<typeof attacker> {
  v.turrets = v.turrets.filter((t) => t.lanes[0] !== 'center')
  const a = attacker(v)
  a.run(0.5)
  v.squads.forEach((s, i) => Object.assign(s, { lane: 'center', left: i < how ? 0 : 40 }))
  return a
}
{
  const v = scene()
  const a = atWall(v, 1)
  a.run(4)
  assert.deepEqual(a.calls, [], 'one squad waits for the others')
  v.squads.forEach((s) => (s.left = 1))
  a.run(1)
  assert.deepEqual(a.calls.sort(), ['s0', 's1', 's2', 's3'].map((s) => `${s}:wall-center`), 'then all at once')
  // guards turn up: some squads leave off to hold them, the rest go on
  v.guards.forEach((g) => (g.post = 'center'))
  a.run(1)
  const busy = v.squads.filter((s) => s.breaching).length
  assert.ok(busy > 0 && busy < 4, `${busy} still breach`)
  v.guards.forEach((g) => (g.hp = 0))
  a.run(1)
  assert.ok(v.squads.every((s) => s.breaching))
}
{
  const v = scene()
  const a = atWall(v, 1)
  a.run(ATTACKER.gatherWait + 2)
  assert.deepEqual(a.calls, ['s0:wall-center'], 'nobody comes: it does not wait for ever')
}
{
  // inside: behind the hero, or together without one, asked for once
  const v = scene()
  v.stage = 'inner'
  const a = attacker(v)
  a.run(5)
  v.heroUp = false
  a.run(5)
  assert.deepEqual(a.taken, [{ command: 'follow-hero' }, { command: 'regroup' }])
  v.stage = 'closed'
  v.heroUp = true
  a.run(5)
  assert.equal(a.taken.length, 2)
}

// ---- the defender ----
const SPOTS = LANES.flatMap((l) => [{ id: `${l}-1`, lane: l }, { id: `${l}-2`, lane: l }])
{
  // stance: out when the guards are a match, behind the walls when they are not; the player's own choice stands
  const v = scene()
  assert.equal(defender(v).ai.prepare(v, SPOTS, 0).stance, 'lockdown')
  assert.equal(defender(v).ai.prepare(v, SPOTS, 0, 'sally').stance, 'sally')
  v.guards.forEach((g) => Object.assign(g, { hp: 1500, dps: 80 }))
  assert.equal(defender(v).ai.prepare(v, SPOTS, 0).stance, 'sally')
  assert.equal(defender(v).ai.prepare(v, SPOTS, 0, 'lockdown').stance, 'lockdown')
}
{
  // traps: first where the attack is likeliest, never more than there are
  const v = scene()
  v.sections.find((s) => s.id === 'wall-right')!.hp = 500
  assert.deepEqual(defender(v).ai.prepare(v, SPOTS, 2).traps, ['right-1', 'right-2'])
  assert.equal(new Set(defender(v).ai.prepare(v, SPOTS, 99).traps).size, SPOTS.length)
  assert.deepEqual(defender(v).ai.prepare(v, [], 3).traps, [])
}
{
  // lanes: some wait in the yard until the attackers show themselves, then all go where they come
  const v = scene()
  const d = defender(v)
  d.run(1)
  assert.equal(v.guards.filter((g) => g.post === YARD).length, 1)
  v.squads.forEach((s) => Object.assign(s, { lane: 'left', left: 30 }))
  d.run(1)
  assert.ok(v.guards.every((g) => g.post === 'left' && !g.out))
  // two lanes under attack: one squad for each
  v.squads.slice(2).forEach((s) => (s.lane = 'right'))
  d.run(1)
  assert.deepEqual(v.guards.map((g) => g.post).sort(), ['left', 'right'])
  v.stage = 'inner'
  d.run(1)
  assert.ok(v.guards.every((g) => g.post === CITADEL))
}
{
  // a sally goes out only while it can hold its own
  const v = scene()
  v.guards.forEach((g) => Object.assign(g, { hp: 900, dps: 60 }))
  v.squads.forEach((s) => Object.assign(s, { lane: 'center', left: 30 }))
  const d = defender(v)
  d.ai.prepare(v, [], 0, 'sally')
  d.run(2)
  assert.ok(v.guards.every((g) => g.out && g.post === 'center'))
  v.guards.forEach((g) => Object.assign(g, { hp: 100, dps: 8 }))
  d.run(1)
  assert.ok(v.guards.every((g) => !g.out), 'back in when outmatched')
}
{
  // the turrets go for the squad that channels a breach, and are not switched to and fro
  const v = scene()
  v.squads.forEach((s) => Object.assign(s, { lane: 'center', left: 0 }))
  v.squads[2].breaching = true
  const d = defender(v)
  d.run(5)
  assert.deepEqual(d.focus, ['s2'])
  v.squads[2].hp = 0
  d.run(1)
  assert.equal(d.focus.length, 2)
  assert.notEqual(d.focus[1], 's2')
  v.squads.forEach((s) => (s.hp = 0))
  d.run(1)
  assert.equal(d.focus[2], null)
}

// ---- whole sieges, commander against commander ----
const LEVELS = [0, 2000, 4000]
const SEEDS = 80
const all: SimResult[] = []
const wins = new Map<string, number>()
for (const attack of LEVELS) {
  for (const defend of LEVELS) {
    let won = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = simulateSiege({ seed, attack, defend })
      all.push(r)
      if (r.winner === 'attacker') won++
    }
    wins.set(`${attack}:${defend}`, won / SEEDS)
  }
}
const rate = (a: number, d: number): number => wins.get(`${a}:${d}`)!
if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.VERBOSE) console.log(wins)

// No stalls: something goes on all the time, and hardly any siege is left to the clock.
for (const r of all) assert.ok(r.idle <= 3, `nothing happened for ${r.idle} s`)
assert.ok(all.filter((r) => r.reason === 'time-up').length / all.length < 0.03)
// Orders are few enough to follow.
for (const r of all) assert.ok(Object.values(r.orders).reduce((n, k) => n + k, 0) <= 30)
// Fair between equals, and never decided beforehand.
for (const t of LEVELS) assert.ok(rate(t, t) >= 0.25 && rate(t, t) <= 0.75, `equals at ${t}: ${rate(t, t)}`)
// Difficulty scales for either side, whoever the other is.
const mean = (of: (t: number) => number): number => LEVELS.reduce((n, t) => n + of(t), 0) / LEVELS.length
for (const t of LEVELS) {
  assert.ok(rate(4000, t) > rate(0, t) + 0.1, `a better attacker wins more against ${t}`)
  assert.ok(rate(t, 0) > rate(t, 4000) + 0.1, `a better defender loses less against ${t}`)
}
for (let i = 1; i < LEVELS.length; i++) {
  assert.ok(mean((t) => rate(LEVELS[i], t)) >= mean((t) => rate(LEVELS[i - 1], t)))
  assert.ok(mean((t) => rate(t, LEVELS[i])) <= mean((t) => rate(t, LEVELS[i - 1])))
}
// They use what they have.
for (const c of ['shield-march', 'flank-left', 'flank-right', 'attack-wall', 'focus-turrets', 'follow-hero']) assert.ok(all.some((r) => r.orders[c]), c)
assert.equal(new Set(all.map((r) => r.breached)).size, 4, 'every section falls some time, and sometimes none')
assert.ok(all.some((r) => r.stance === 'sally') && all.some((r) => r.stance === 'lockdown'))
// The same seed is the same siege; one squad or many, a base without guards, a stance that was chosen: all come to an end.
assert.deepEqual(simulateSiege({ seed: 9, attack: 1500, defend: 1500 }), simulateSiege({ seed: 9, attack: 1500, defend: 1500 }))
for (let seed = 1; seed <= 20; seed++) {
  for (const o of [{ squads: 1 }, { squads: 9, guards: 6 }, { guards: 0 }, { guards: 8 }, { stance: 'sally' as const }]) {
    const r = simulateSiege({ seed, attack: seed * 200, defend: seed * 200, ...o })
    assert.ok(r.idle <= 3 && r.seconds <= 421)
    if (o.stance) assert.equal(r.stance, 'sally')
  }
}

console.log(`siege ai: ok (${all.length} sieges)`)
