import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  BREACH_LOOK, PIECE_VERTS, STONE_BREACH as S, StoneBreachLooks, breachBlock, crackPlan, crackShare, gatheredAt, layCracks,
  makeStoneBreach, piecesOpen, slamDamage, startStoneBreach, stepStoneBreach, stopStoneBreach,
  type BreachPoint, type BreachWall, type BreachWalls, type StoneBreachEvent,
} from './index.ts'

type Part = { -readonly [K in keyof BreachWall]: BreachWall[K] }

/** Two walls and a gate facing +z; `k` stands in for the walls' own multipliers and resistance. */
function base(k = 1, hp = 2000): BreachWalls & { parts: Part[]; blows: number } {
  const part = (id: string, kind: 'wall' | 'gate', minX: number, maxX: number): Part =>
    ({ id, kind, box: { minX, maxX, minZ: 40, maxZ: 43 }, outX: 0, outZ: 1, maxHp: hp, hp })
  return {
    parts: [part('gate', 'gate', -5, 5), part('a', 'wall', 5, 15), part('b', 'wall', 15, 25)],
    blows: 0,
    wall(id) { return this.parts.find((p) => p.id === id) },
    hit(id, damage) {
      const p = this.parts.find((v) => v.id === id)
      if (!p) return 0
      this.blows++
      const dealt = Math.min(p.hp, damage * k)
      p.hp -= dealt
      return dealt
    },
  }
}
/** `n` soldiers in rows of four, a metre apart, the middle of the front row at (x, z). */
const squad = (n: number, x = 10, z = 45): BreachPoint[] =>
  Array.from({ length: n }, (_, i) => ({ x: x + (i % 4) - 1.5, z: z + Math.floor(i / 4) }))
const run = (b: ReturnType<typeof makeStoneBreach>, who: BreachPoint[], w: BreachWalls, seconds: number, dt = 1 / 60): StoneBreachEvent[] => {
  const out: StoneBreachEvent[] = []
  for (let t = 0; t < seconds; t += dt) out.push(...stepStoneBreach(b, who, w, dt))
  return out
}
const types = (e: readonly StoneBreachEvent[]): string => e.map((v) => v.type).join(' ')

// A gathered squad opens the wall: slams, cracks that only spread, then it shatters.
{
  const w = base()
  const b = makeStoneBreach()
  assert.equal(breachBlock(b, squad(6), w, 'a'), null)
  assert.equal(types(startStoneBreach(b, squad(6), w, 'a')), 'start')
  assert.equal(breachBlock(b, squad(6), w, 'b'), 'busy')
  assert.equal(run(b, squad(6), w, S.windup - 0.05).length, 0, 'nothing before the first slam')
  const e = run(b, squad(6), w, 10)
  assert.equal(types(e), 'slam slam slam slam slam shatter')
  const cracks = e.flatMap((v) => (v.type === 'slam' ? [v.crack] : []))
  assert.ok(cracks.every((c, i) => c > (cracks[i - 1] ?? 0)), `cracks spread: ${cracks}`)
  assert.equal(cracks[4], 1)
  assert.equal(w.wall('a')?.hp, 0, 'the wall is open')
  assert.equal(w.wall('b')?.hp, 2000, 'its neighbour is untouched')
  // the cooldown started when it fell and runs out
  assert.equal(breachBlock(b, squad(6, 20), w, 'b'), 'cooldown')
  assert.deepEqual(startStoneBreach(b, squad(6, 20), w, 'b'), [])
  run(b, squad(6), w, S.cooldown)
  assert.equal(breachBlock(b, squad(6, 20), w, 'b'), null)
  assert.equal(breachBlock(b, squad(6), w, 'a'), 'no-wall', 'not twice')
}

// Every condition, and none of them touches the wall.
{
  const w = base()
  const b = makeStoneBreach()
  const cases: [BreachPoint[], string, string][] = [
    [[], 'a', 'too-few'],
    [squad(S.minSquad - 1), 'a', 'too-few'],
    [squad(8, 10, 43 + S.range + 0.1), 'a', 'too-far'],
    [[...squad(3, 5), ...squad(3, 16)], 'a', 'scattered'],
    [squad(8, 0), 'gate', 'not-stone-work'],
    [squad(8), 'nowhere', 'no-wall'],
  ]
  for (const [who, id, why] of cases) {
    assert.equal(breachBlock(b, who, w, id), why)
    assert.equal(startStoneBreach(b, who, w, id).length, 0)
  }
  run(b, squad(8), w, 5)
  assert.equal(w.blows, 0)
  // standing exactly at the edge is in range
  assert.equal(gatheredAt(squad(4, 10, 43 + S.range), w.wall('a') as BreachWall).soldiers, 4)
}

// Broken off: a squad cut down, walking away, or ordered off. A short stumble is not enough. Damage stays.
{
  const w = base()
  const b = makeStoneBreach()
  startStoneBreach(b, squad(8), w, 'a')
  run(b, squad(8), w, S.windup + 0.1)
  const hp = w.wall('a')?.hp ?? 0
  assert.ok(hp < 2000)
  const waits = b.slamIn
  assert.equal(run(b, squad(5), w, S.grace * 0.8).length, 0)
  assert.equal(b.slamIn, waits, 'no slam comes nearer meanwhile')
  assert.equal(run(b, squad(8), w, 0.1).length, 0)
  const e = run(b, squad(5), w, S.grace + 0.1)
  assert.equal(types(e), 'end')
  assert.equal(e[0].type === 'end' && e[0].why, 'squad')
  assert.equal(w.wall('a')?.hp, hp)
  assert.ok(b.cooldown > 0 && b.cooldown <= S.brokenOff)
  run(b, squad(8), w, S.brokenOff)
  const again = startStoneBreach(b, squad(8), w, 'a')
  assert.ok(again[0].type === 'start' && again[0].crack > 0, 'the old cracks are still there')
  assert.equal(types(stopStoneBreach(b, w)), 'end')
  assert.deepEqual(stopStoneBreach(b, w), [])
}

// The wall falls to something else; a wall that nothing marks.
{
  const w = base()
  const b = makeStoneBreach()
  startStoneBreach(b, squad(6), w, 'a')
  w.parts[1].hp = 0
  const e = run(b, squad(6), w, 0.1)
  assert.equal(e[0].type === 'end' && e[0].why, 'fell')
  const hard = base(0)
  const c = makeStoneBreach()
  startStoneBreach(c, squad(6), hard, 'a')
  assert.equal(types(run(c, squad(6), hard, 20)), 'slam slam slam end')
  assert.equal(hard.wall('a')?.hp, 2000)
}

// More soldiers are quicker, up to the most that count; the strongest walls planned (8871 health, half shrugged off,
// a Stone base's own walls) still come down.
{
  assert.equal(slamDamage(6), 360)
  assert.equal(slamDamage(40), slamDamage(S.maxSquad))
  const slams = (n: number, k: number, hp: number): number => {
    const w = base(k, hp)
    const b = makeStoneBreach()
    startStoneBreach(b, squad(n), w, 'a')
    const e = run(b, squad(n), w, 90)
    assert.equal(e[e.length - 1].type, 'shatter', `${n} against ${hp}`)
    return e.length - 1
  }
  assert.ok(slams(12, 1, 2000) < slams(6, 1, 2000))
  // the weakest wall planned, frozen as well, before the most soldiers: the cracks are still seen
  assert.equal(slams(20, 1.35 * 1.3 * 1.25 * 0.95, 2000), 2)
  const k = 0.7 * 1.3 * 0.5
  assert.ok(slams(12, k, 8871) < slams(6, k, 8871))
}

// The same breach at any frame rate, also in one long tick.
for (const dt of [1 / 120, 1 / 30, 0.25, 4]) {
  const w = base()
  const b = makeStoneBreach()
  startStoneBreach(b, squad(6), w, 'a')
  assert.equal(types(run(b, squad(6), w, 12, dt)), 'slam slam slam slam slam shatter', `dt ${dt}`)
}
{
  const b = makeStoneBreach()
  const w = base()
  startStoneBreach(b, squad(6), w, 'a')
  for (const dt of [0, -1, NaN]) assert.equal(stepStoneBreach(b, squad(6), w, dt).length, 0)
  assert.equal(b.slamIn, S.windup)
}

// The cracks: on the wall, opening in order from the foot, all of them once it is ready to fall.
assert.equal(crackShare(2000, 2000), 0)
assert.equal(crackShare(2000 * S.shatterAt, 2000), 1)
for (const seed of BREACH_LOOK.seeds) {
  const p = crackPlan(seed)
  assert.ok(p.count > 60 && p.count < 1200, `${p.count} pieces`)
  assert.equal(piecesOpen(p, 0), 0)
  assert.equal(piecesOpen(p, 1), p.count)
  assert.ok(piecesOpen(p, 0.3) > 0 && piecesOpen(p, 0.3) < piecesOpen(p, 0.7))
  assert.ok(p.when.every((v, i) => i === 0 || v >= p.when[i - 1]))
  let top = 0
  for (const outX of [0, 1]) {
    const box = { minX: 5, maxX: 15, minZ: 40, maxZ: 43 }
    const out = new Float32Array(p.count * PIECE_VERTS * 3)
    assert.equal(layCracks(p, { box, outX, ground: 2, height: 7 }, out), p.count * PIECE_VERTS)
    for (let i = 0; i < out.length; i += 3) {
      assert.ok(out[i] > 4.7 && out[i] < 15.3 && out[i + 1] > 1.7 && out[i + 1] < 9.3 && out[i + 2] > 39.7 && out[i + 2] < 43.3)
      top = Math.max(top, out[i + 1])
    }
  }
  assert.ok(top > 7.5, `they climb the wall: ${top}`)
}

// The looks: cracks grow after a slam and go when the wall falls; the earth effects are asked for; meshes are reused.
{
  const scene = new THREE.Scene()
  const asked: string[] = []
  const earth = {
    crack: () => asked.push('crack'), dustBurst: () => asked.push('dust'), grit: () => asked.push('grit'), chunksAt: () => asked.push('chunks'),
  }
  const looks = new StoneBreachLooks(scene, { earth })
  const drawn = (): number => scene.children.reduce((n, m) => n + (m.visible ? (m as THREE.Mesh).geometry.drawRange.count : 0), 0)
  const meshes = scene.children.length
  const w = base()
  const b = makeStoneBreach()
  looks.play(startStoneBreach(b, squad(6), w, 'a'))
  let most = 0
  for (let t = 0; t < 5.6; t += 1 / 60) {
    looks.play(stepStoneBreach(b, squad(6), w, 1 / 60))
    looks.update(1 / 60)
    assert.ok(drawn() >= most, 'they never close')
    most = drawn()
  }
  assert.ok(most > 0 && asked.includes('crack') && !asked.includes('chunks'))
  for (let t = 0; t < 1; t += 1 / 60) looks.play(stepStoneBreach(b, squad(6), w, 1 / 60))
  assert.ok(asked.includes('chunks'))
  assert.equal(drawn(), 0)
  // more walls than meshes
  const wall = w.wall('b') as BreachWall
  for (let i = 0; i < BREACH_LOOK.walls + 3; i++) looks.crackTo({ ...wall, id: `w${i}` }, 1)
  looks.update(1)
  assert.equal(scene.children.length, meshes)
  assert.ok(scene.children.every((m) => m.visible))
  looks.clear()
  assert.equal(drawn(), 0)
  looks.dispose()
  assert.equal(scene.children.length, 0)
}

console.log('stone breach: ok')
