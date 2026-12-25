// The army behind an attack: 20 and 60 soldiers, how wide and how loose they stand, whole sieges with them, what they cost.
// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/large-attack-armies/large-attack-armies.test.ts
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import { FOLLOWER_KEYS, followersOf, joinSieges } from '../../bases/integration/stage3/followers.ts'
import { FACE as GROUND_FACE, fixedCircles } from '../../bases/integration/stage3/ground.ts'
import { MATCH, SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { SIEGE_LIMITS } from '../../bases/perf/tiers.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { FACE, LargeArmy, TICK } from './army.ts'
import { ARMY, acrossOf, armySize, fileOf, frontOf, groupOf, rankOf } from './formation.ts'

/** What the army may cost a tick, for all 60: ms, and bytes (the match itself asks for some 127,000). */
const BUDGET = { bytes: 2000, ms: 0.5 }
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }

const men = (n: number) => (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: n }] })
const siege = (attacker: FactionId, army: number, level: number, player: 'attacker' | null = 'attacker'): SiegeMatch => new SiegeMatch({
  seed: 7, attacker, defender: attacker === 'stone' ? 'tide' : 'stone', attackers: Array.from({ length: army / 6 }, (_, i) => `a${i}`).map(men(6)), defenders: ['e', 'f', 'g'].map(men(5)),
  wallLevel: level, turretLevel: level, player, trophies: { attack: 700, defend: 700 }, steering: yukaSteering(YUKA as unknown as YukaLib),
})
const gap = (at: readonly { x: number; z: number }[]): number => {
  let least = Infinity
  at.forEach((a, i) => at.forEach((b, j) => j > i && (least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z)))))
  return least
}
const span = (v: readonly number[]): number => Math.max(...v) - Math.min(...v)
const STEP = 1 / 60

// ---- how many ----
assert.equal(armySize(30, 1, 0), 20, 'an attack begins with 20')
assert.equal(armySize(0, 0, -1), 20)
assert.equal(armySize(NaN, 1, 0), 20)
assert.equal(armySize(999, 10, 99), 60, 'and never has more than 60')
for (const [a, b] of [[armySize(60, 1, 0), 20], [armySize(30, 5, 0), 20], [armySize(30, 1, 2), 20]]) assert.ok(a > b, 'grows with army, base and reserves')
for (let t = 30, was = 0; t <= 140; t++) {
  const n = armySize(t, 4, 1)
  assert.ok(Number.isInteger(n) && n >= was && n - was <= 1 + (was ? 0 : 60), 'one by one')
  was = n
}
assert.equal(ARMY.posts.length * ARMY.group, ARMY.most)

// ---- the order of battle, on the march and before the wall ----
for (const gone of [0, 14, 46, 100]) for (const [n, wide, flanks] of [[20, gone ? 70 : 34, 3], [60, 95, 3]] as const) {
  const front = -146 + gone
  const at = Array.from({ length: n }, (_, i) => ({ x: acrossOf(groupOf(i), gone) + fileOf(i), z: frontOf(groupOf(i), gone, front, FACE) - rankOf(i) }))
  const why = `${n} at ${front}`
  assert.ok(span(at.map((p) => p.x)) >= wide, `${why}: ${span(at.map((p) => p.x))} m wide`)
  assert.ok(gap(at) - 2 * Math.SQRT2 * ARMY.loose >= 2.2, `${why}: ${gap(at)} m between two`)
  // left, middle and right all have their share
  const third = [at.filter((p) => p.x < -12).length, at.filter((p) => Math.abs(p.x) <= 12).length, at.filter((p) => p.x > 12).length]
  assert.ok(Math.min(...third) >= n / 6 && third.length === flanks, `${why}: ${third}`)
  assert.ok(at.every((p) => Math.abs(p.x) < 56 && p.z < FACE - 6), `${why}: on the field, off the wall`)
}
assert.ok(frontOf(0, 86, -60, FACE, -80) === -80, 'halts before a sally')
assert.equal(FACE, GROUND_FACE)

// ---- in a siege ----
/** Pictures of the siege as the game would draw it: one crowd, one element. */
const check = (m: SiegeMatch, a: LargeArmy, why: string): void => {
  assert.ok(a.alive <= ARMY.most && a.figures.length <= ARMY.most, why)
  const all = [...m.figures(), ...a.figures]
  assert.equal(new Set(all.map((f) => f.key)).size, all.length, `${why}: keys of their own`)
  assert.ok(all.length <= SIEGE_LIMITS.low.soldiers, `${why}: ${all.length} bodies are within the lowest tier's limit`)
  for (const f of a.figures) {
    assert.ok(Number.isFinite(f.x + f.z + f.yaw + f.pace) && f.key >= FOLLOWER_KEYS && f.side === 'attacker', why)
    assert.ok(Math.abs(f.x) <= 60, why)
    if (m.stage !== 'inner') assert.ok(f.z < FACE, `${why}: nobody walks through the wall`)
  }
}

for (const [attacker, army, level, start] of [['flame', 30, 2, 20], ['stone', 108, 10, 60], ['tide', 48, 6, 37], ['gale', 30, 1, 20]] as const) {
  const m = siege(attacker, army, level)
  const a = new LargeArmy(m)
  assert.equal(a.alive, start, `${attacker}: ${start} stand there from the first picture`)
  assert.ok(span(a.figures.map((f) => f.x)) > 34 && gap(a.figures) > 1.6, `${attacker}: ${span(a.figures.map((f) => f.x))} m wide, ${gap(a.figures)} m apart`)
  const rocks = fixedCircles(m.ground)
  const inRock = (): boolean => a.figures.some((f) => rocks.some((c) => c.z < FACE - 8 && Math.hypot(f.x - c.x, f.z - c.z) < c.r - 0.1))
  assert.ok(!inRock(), 'nobody starts in a rock')
  m.begin()
  m.command({ command: 'attack-wall' })
  let most = 0
  let jump = 0
  let widest = Infinity
  let tight = Infinity
  let grown = 0
  let through = 0
  const was = new Map<number, number[]>()
  for (let i = 0; i < 60 * 420 && !m.result; i++) {
    m.step(STEP)
    m.events.length = 0
    a.step(STEP)
    // the player breaks the wall by hand once everybody is there
    if (i > 60 * 50 && i % 30 === 0) for (const t of m.heroTargets('attacker').filter((q) => m.stage === 'inner' || q.thing).slice(0, 2)) m.strikeAt('attacker', t.id, 60, 4, t.x, t.z - 2)
    if (i % 7) continue
    if (i % 63 === 0) assert.ok(!inRock(), `${attacker}: nobody walks through a rock`)
    check(m, a, `${attacker} at ${(i / 60).toFixed(1)} s`)
    most = Math.max(most, a.alive)
    grown = Math.max(grown, a.want)
    for (const f of a.figures) {
      const p = was.get(f.key)
      if (p && f.alive && p[2] === 1 && p[3] <= f.deadT + 0.01) jump = Math.max(jump, Math.hypot(f.x - p[0], f.z - p[1]) / (7 * STEP))
      was.set(f.key, [f.x, f.z, f.alive ? 1 : 0, f.deadT])
    }
    if (m.stage === 'inner') through = Math.max(through, a.figures.filter((f) => f.z > FACE + 5).length)
    else if (a.alive >= 15) {
      if (i > 60 * 12) widest = Math.min(widest, span(a.figures.filter((f) => f.alive).map((f) => f.x)))
      if (i > 600) tight = Math.min(tight, gap(a.figures.filter((f) => f.alive)))
    }
  }
  console.log(`${attacker}: ${start} -> ${grown} wanted, ${most} at most, never under ${widest.toFixed(0)} m wide, ${tight.toFixed(2)} m apart, ${jump.toFixed(1)} m/s, ${through} went in; ${m.result?.reason}`)
  assert.ok(widest > 50, `${attacker}: spread out all the way (${widest})`)
  assert.ok(tight > 0.6, `${attacker}: nobody stands in another (${tight})`)
  assert.ok(jump < 10, `${attacker}: nobody jumps (${jump} m/s)`)
  if (m.opening) assert.ok(through >= 5 && through <= TICK.storm, `${attacker}: some storm in (${through})`)
}

// ---- the siege itself is as it was ----
{
  const play = (with_: boolean): unknown => {
    const m = siege('flame', 30, 2, null)
    const a = with_ ? new LargeArmy(m) : null
    m.begin()
    for (let i = 0; i < 60 * 600 && !m.result; i++) {
      m.step(STEP)
      m.events.length = 0
      a?.step(STEP)
    }
    return m.result
  }
  assert.deepEqual(play(true), play(false), 'they strike nobody and nobody strikes them')
}

// ---- losses and reserves ----
{
  const m = siege('flame', 48, 1)
  const a = new LargeArmy(m)
  m.begin()
  const go = (s: number): void => {
    for (let i = 0; i < s * 60; i++) {
      m.step(STEP)
      m.events.length = 0
      a.step(STEP)
    }
  }
  go(1)
  const before = a.alive
  const squad = [...m.bands.values()].find((b) => b.q.side === 'attack')!
  for (const s of [...squad.q.members]) m.strikeAt('defender', s.id, 1e5, 0, s.x, s.z + 1)
  go(1.5)
  assert.equal(a.wave, 1, 'a reserve came up')
  assert.ok(a.want <= ARMY.most)
  for (const b of m.bands.values()) if (b.q.side === 'attack') for (const s of [...b.q.members]) m.strikeAt('defender', s.id, 1e5, 0, s.x, s.z + 1)
  go(3)
  assert.ok(a.alive < before && a.figures.some((f) => !f.alive), `the army thins as the real one does: ${before} -> ${a.alive}`)
  go(20)
  assert.ok(a.figures.filter((f) => !f.alive).length <= MATCH.bodies / TICK.change + 1, 'bodies do not pile up')
}

// ---- the door: asked at each siege, taken back, and a fault keeps no siege from being fought ----
{
  const m = siege('flame', 30, 1)
  assert.equal(followersOf(m).length, 0)
  const back = joinSieges((q) => new LargeArmy(q))
  assert.equal(followersOf(m).length, 1)
  back()
  assert.equal(followersOf(m).length, 0)
}

// ---- what 20 and 60 cost: time, memory, draw calls ----
for (const [army, level, n] of [[30, 1, 20], [108, 10, 60]] as const) {
  const m = siege('flame', army, level)
  const a = new LargeArmy(m)
  m.begin()
  // (the match stands still and its squads' middle runs up and down the field, so everybody is on the move)
  const squads = [...m.bands.values()].filter((b) => b.q.side === 'attack')
  const run = (ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      for (const b of squads) b.proxy.z = -120 + 30 * Math.sin(i / 200)
      a.step(STEP)
    }
  }
  run(12000)
  assert.equal(a.alive, n)
  const t0 = performance.now()
  run(6000)
  const ms = (performance.now() - t0) / 6000
  assert.ok(ms < BUDGET.ms, `${ms} ms a tick for ${n}`)
  let bytes = NaN
  if (gc && node) {
    // the middle of many short runs: some have a collection in them, and right after one the engine makes its code anew
    const runs: number[] = []
    for (let k = 0; k < 41; k++) {
      const h = node.memoryUsage().heapUsed
      run(200)
      runs.push((node.memoryUsage().heapUsed - h) / 200)
    }
    const whole = runs.filter((b) => b >= 0).sort((a, b) => a - b)
    bytes = whole[whole.length >> 1]
    assert.ok(bytes < BUDGET.bytes, `${bytes} bytes a tick for ${n}`)
    gc()
    const h = node.memoryUsage().heapUsed
    run(6000)
    gc()
    assert.ok(node.memoryUsage().heapUsed - h < 60_000, 'nothing is kept')
  }
  // the crowd draws one batch for each element and level of detail: they are of the squads' own, so they open none
  const batches = (list: readonly { side: string }[]): number => new Set(list.map((f) => f.side)).size
  assert.equal(batches([...m.figures(), ...a.figures]), batches(m.figures()), 'no batch of their own')
  assert.ok(!Object.values(a).some((v) => (v as { isObject3D?: boolean } | null)?.isObject3D), 'nothing in the scene')
  console.log(`${n} soldiers: ${ms.toFixed(3)} ms and ${bytes.toFixed(0)} bytes a tick`)
}
console.log('large attack armies ok')
