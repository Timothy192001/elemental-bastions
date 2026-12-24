import assert from 'node:assert/strict'
import { REACT } from '../../../../game/react.ts'
import {
  TRAPS, TRAP_KINDS, TRAP_PROBLEM_TEXT, makeTrapField, placeTrap, removeTrap, showTraps, stepTraps, trapLimit, trapLook,
  trapProblem, trapSpeed,
  type Trap, type TrapBody, type TrapEvent, type TrapField, type TrapGround, type TrapHit, type TrapKind, type TrapLook,
} from './index.ts'

// The siege field's middle road and one side road (EB 3.3), with one rock and one tower.
const ground: TrapGround = {
  bounds: { minX: -60, maxX: 60, minZ: -80, maxZ: 54 },
  camp: { minX: -40, maxX: 40, minZ: -80, maxZ: -58 },
  wall: { faceZ: 50 },
  lanes: {
    center: { line: [{ x: 0, z: -58 }, { x: 0, z: 0 }, { x: 0, z: 49 }], halfWidth: 7 },
    left: { line: [{ x: 40, z: -58 }, { x: 40, z: 46 }], halfWidth: 6 },
  },
  obstacles: [{ a: { x: 4, z: 20 }, b: { x: 4, z: 20 }, radius: 2 }],
}

interface Body extends TrapBody<number> { side: 'attack' | 'defend' }
const DT = 0.05
const body = (id: number, x: number, z: number, more: Partial<Body> = {}): Body =>
  ({ id, x, z, radius: 0.45, hp: 100, side: 'attack', ...more })
const enemy = (b: Body): boolean => b.side === 'attack'

function lay(kind: TrapKind, ready = true): { field: TrapField<number>; trap: Trap } {
  const field = makeTrapField<number>(10)
  const r = placeTrap(field, ground, kind, 0, 0, ready)
  assert.ok(r.ok)
  return { field, trap: field.traps[0] }
}
function run(field: TrapField<number>, bodies: Body[], seconds: number, dt = DT): TrapEvent<number>[] {
  const seen: TrapEvent<number>[] = []
  for (let i = 0; i < Math.round(seconds / dt); i++) seen.push(...stepTraps(field, bodies, enemy, dt))
  return seen
}
const types = (events: TrapEvent<number>[]): string => events.map((e) => e.type).join(' ')
const hitsOf = (events: TrapEvent<number>[], id?: number): TrapHit<number>[] =>
  events.filter((e): e is TrapHit<number> => e.type === 'hit' && (id === undefined || e.body === id))

for (const kind of TRAP_KINDS) {
  const spec = TRAPS[kind]

  // Arming: standing on it does nothing until it is armed, then it goes off under whoever is there.
  {
    const { field } = lay(kind, false)
    const b = [body(1, 0.5, 0)]
    assert.equal(types(run(field, b, spec.arm - 2 * DT)), 'placed', `${kind}: nothing while arming`)
    assert.ok(types(run(field, b, spec.fuse + 4 * DT)).startsWith('armed triggered burst hit'), `${kind}: then all of it`)
  }

  // An enemy walking down the road sets it off at the trigger radius, and is hit after the fuse.
  {
    const { field, trap } = lay(kind)
    const b = body(1, 0, -6)
    let at = 0
    const seen: TrapEvent<number>[] = []
    for (let i = 0; i < 400 && b.z < 6; i++) {
      b.z += 5.2 * trapSpeed(field, b.id) * DT
      for (const e of stepTraps(field, [b], enemy, DT)) {
        seen.push(e)
        if (e.type === 'triggered') at = b.z
      }
    }
    assert.ok(Math.abs(-at - spec.trigger - b.radius) <= 5.2 * DT + 1e-9, `${kind}: sprung at its edge, not at ${at}`)
    const hit = hitsOf(seen)
    assert.ok(hit.length >= 1, `${kind}: a walker is caught`)
    assert.equal(hit[0].damage, spec.damage)
    assert.equal(hit[0].launch, spec.launch)
    assert.equal(hit[0].faction, spec.faction)
    assert.equal(hit[0].trap, trap)
  }

  // Just out of the trigger: never. Inside the blast but not the trigger: hit when somebody else springs it.
  {
    const { field } = lay(kind)
    const near = body(1, spec.trigger + 0.45 + 0.05, 0)
    assert.equal(hitsOf(run(field, [near], 5)).length, 0, `${kind}: beside it`)
    assert.equal(field.traps[0].phase, 'armed')
    const outside = body(3, -(spec.radius + 0.45 + 0.05), 0)
    const seen = run(field, [near, body(2, 0, 0), outside], 1)
    assert.ok(hitsOf(seen, 1).length >= 1 && hitsOf(seen, 2).length >= 1, `${kind}: both in the blast`)
    assert.equal(hitsOf(seen, 3).length, 0, `${kind}: not outside the blast`)
  }

  // Defenders, the fallen and whoever is in the air do not set it off; defenders are not hurt by it either.
  {
    const { field } = lay(kind)
    const bystanders = [body(1, 0, 0, { side: 'defend' }), body(2, 0, 0, { hp: 0 }), body(3, 0, 0, { lift: 2 })]
    assert.equal(run(field, bystanders, 3).filter((e) => e.type !== 'placed').length, 0, `${kind}: enemies on foot only`)
    const seen = run(field, [...bystanders, body(4, 0, 0)], 1)
    assert.ok(hitsOf(seen).length >= 1 && hitsOf(seen).every((h) => h.body === 4), `${kind}: only the enemy`)
  }

  // It goes off once.
  {
    const { field, trap } = lay(kind)
    const seen = run(field, [body(1, 0, 0)], 30)
    assert.equal(seen.filter((e) => e.type === 'burst').length, 1)
    assert.equal(seen[seen.length - 1].type, 'spent')
    assert.equal(trap.phase, 'spent')
    assert.equal(hitsOf(seen).length, spec.lasts ? spec.lasts.time / spec.lasts.every : 1, `${kind}: hits`)
  }

  // The same fight at any frame rate.
  for (const dt of [1 / 120, 1 / 60, 1 / 30, 0.1]) {
    const { field } = lay(kind)
    const n = hitsOf(run(field, [body(1, 0, 0)], 12, dt)).length
    assert.equal(n, spec.lasts ? 16 : 1, `${kind} at ${dt}`)
  }
}

// Out of the pit before it opens, or halfway through: burnt only while in it.
{
  const { field } = lay('lava-pit')
  const b = body(1, 0, 0)
  run(field, [b], DT)
  b.x = 6
  assert.equal(hitsOf(run(field, [b], 1)).length, 0, 'fuse gives time to get out')
  b.x = 0
  assert.equal(hitsOf(run(field, [b], 2)).length, 4, 'back into it')
  assert.ok(Math.abs(trapSpeed(field, 1) - 0.6) < 1e-9)
  b.x = 6
  run(field, [b], 1)
  assert.equal(trapSpeed(field, 1), 1, 'full speed again')
}

// Frost holds longest and strongest; lava does not thaw it.
{
  const field = makeTrapField<number>(10)
  assert.ok(placeTrap(field, ground, 'frost-snare', 0, 0, true).ok)
  assert.ok(placeTrap(field, ground, 'lava-pit', 0, 7, true).ok)
  const b = body(1, 0, 0)
  run(field, [b], 0.4)
  assert.ok(Math.abs(trapSpeed(field, 1) - 0.3) < 1e-9)
  b.z = 7
  run(field, [b], 1)
  assert.ok(Math.abs(trapSpeed(field, 1) - 0.3) < 1e-9, 'the stronger slow stays')
  run(field, [b], 3.5)
  assert.ok(Math.abs(trapSpeed(field, 1) - 0.6) < 1e-9, 'then the lava’s')
}

// Knock-up: spikes and mine launch, the mine floors a soldier, and nobody is shoved toward the wall from the middle.
assert.ok(TRAPS['wind-mine'].knock >= REACT.down.knock && TRAPS['stone-spikes'].knock < REACT.down.knock)
assert.ok(TRAPS['wind-mine'].launch > 0 && TRAPS['stone-spikes'].launch > 0)
{
  const { field } = lay('wind-mine')
  const [side, middle] = hitsOf(run(field, [body(1, 1, 0), body(2, 0, 0)], 1))
  assert.ok(1 - side.fromX > 0, 'away from the mine')
  assert.ok(middle.fromZ > 0, 'back toward the camp')
}

// How many, by base level.
{
  let last = 0
  for (let level = 1; level <= 10; level++) {
    const { total, each } = trapLimit(level)
    assert.ok(total >= last && each < total)
    last = total
  }
  assert.deepEqual(trapLimit(1), { total: 2, each: 1 })
  assert.deepEqual(trapLimit(10), { total: 8, each: 4 })
  assert.deepEqual([0, -3, NaN].map(trapLimit), [1, 1, 1].map(trapLimit))
  assert.deepEqual(trapLimit(99), trapLimit(10))

  const field = makeTrapField<number>(1)
  assert.ok(placeTrap(field, ground, 'lava-pit', 0, 0, true).ok)
  assert.deepEqual(placeTrap(field, ground, 'lava-pit', 0, 30), { ok: false, problem: 'kind-limit' })
  assert.ok(placeTrap(field, ground, 'wind-mine', 0, 30).ok)
  assert.deepEqual(placeTrap(field, ground, 'frost-snare', 0, 10), { ok: false, problem: 'limit' })
  assert.equal(removeTrap(field, 2), true)
  assert.ok(placeTrap(field, ground, 'frost-snare', 0, 10).ok, 'a trap taken up frees its place')
  assert.equal(removeTrap(field, 2), false, 'gone already')
  run(field, [body(1, 0, 0)], 20)
  assert.equal(removeTrap(field, 1), false, 'a sprung trap keeps its place')
  assert.equal(trapProblem(field, ground, 'wind-mine', 0, 30), 'limit')
}

// Where: outside the walls, on a road, clear of the camp, of rocks and of each other.
{
  const field = makeTrapField<number>(10)
  const why = (kind: TrapKind, x: number, z: number): string | null => trapProblem(field, ground, kind, x, z)
  assert.equal(why('stone-spikes', 0, 0), null)
  assert.equal(why('stone-spikes', 40, 0), null)
  assert.equal(why('stone-spikes', 0, 52), 'inside-walls')
  assert.equal(why('frost-snare', 0, 47), 'inside-walls')
  assert.equal(why('stone-spikes', 0, 47), null, 'a smaller blast may lie nearer')
  assert.equal(why('stone-spikes', 0, -58), 'in-camp')
  assert.equal(why('stone-spikes', 20, 0), 'off-lane')
  assert.equal(why('stone-spikes', 6.5, 0), 'off-lane', 'half off the road')
  assert.equal(why('stone-spikes', NaN, 0), 'off-lane')
  assert.equal(why('stone-spikes', 3, 19), 'blocked')
  assert.ok(placeTrap(field, ground, 'stone-spikes', 0, 0).ok)
  assert.equal(why('wind-mine', 0, 4), 'crowded')
  assert.equal(why('wind-mine', 0, 6), null)
  assert.ok(Object.values(TRAP_PROBLEM_TEXT).every((s) => s.length > 0))
}

// Looks: always within 0-1, a pit stays open while it burns, and everything has faded in the end.
for (const kind of TRAP_KINDS) {
  const { field, trap } = lay(kind, false)
  const look: TrapLook = { open: 0, glow: 0, opacity: 0, radius: 0 }
  let events = 0
  let drawn = 0
  let opened = false
  let was = 0
  for (let i = 0; i < 20 / DT; i++) {
    const out = stepTraps(field, [body(1, 0, 0)], enemy, DT)
    showTraps(field, out, { draw: () => { drawn++ }, event: () => { events++ } })
    trapLook(trap, look)
    for (const v of [look.open, look.glow, look.opacity]) assert.ok(v >= 0 && v <= 1, `${kind}: ${trap.phase} ${v}`)
    assert.ok(look.open >= was, `${kind}: never shuts again`)
    was = look.open
    if (look.open === 1) opened = true
  }
  assert.ok(opened && events > 4 && drawn > 0 && drawn < 20 / DT, `${kind}: shown, then gone`)
  assert.equal(look.opacity, 0)
}

console.log('siege traps: ok')
