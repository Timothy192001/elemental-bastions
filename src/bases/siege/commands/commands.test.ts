import assert from 'node:assert/strict'
import {
  COMMAND_IDS, COMMAND_RULES, COMMANDS, PROBLEM_TEXT, commandProblem, cooldownLeft, issueCommand, makeCommander, stepCommands,
  type CommandEvent, type CommandGround, type CommandProblem, type CommandRequest, type CommandScene, type CommandTarget, type Commander,
} from './index.ts'

// ---- a small siege: three roads up +z to a wall at z 50, joined at their second point and at the wall's foot ----

type Mutable<T> = { -readonly [K in keyof T]: T[K] }
interface Scene extends CommandScene {
  stage: CommandScene['stage']
  squads: { id: string; x: number; z: number; soldiers: number }[]
  sections: Mutable<CommandTarget>[]
  turrets: Mutable<CommandTarget>[]
  hero: { x: number; z: number; yaw: number; up: boolean } | null
}

const LANES = [['left', 36], ['center', 0], ['right', -36]] as const
const ZS = [-58, -30, 0, 26, 46]

function ground(): CommandGround {
  const nodes = [{ id: 'camp', lane: null as string | null, x: 0, z: -70 }]
  for (const [lane, x] of LANES) ZS.forEach((z, i) => nodes.push({ id: `${lane}-${i}`, lane, x, z }))
  const by = new Map(nodes.map((n) => [n.id, n]))
  const edges: { id: string; a: string; b: string; length: number }[] = []
  const join = (a: string, b: string): void => {
    const p = by.get(a)!
    const q = by.get(b)!
    edges.push({ id: `${a}>${b}`, a, b, length: Math.hypot(p.x - q.x, p.z - q.z) })
  }
  for (const [lane] of LANES) {
    join('camp', `${lane}-0`)
    for (let i = 1; i < ZS.length; i++) join(`${lane}-${i - 1}`, `${lane}-${i}`)
  }
  for (const i of [1, 4]) {
    join(`left-${i}`, `center-${i}`)
    join(`center-${i}`, `right-${i}`)
  }
  return {
    nodes,
    edges,
    lanes: [{ id: 'left', goal: 'weak-left' }, { id: 'center', goal: 'gate' }, { id: 'right', goal: 'weak-right' }],
    route(from, to, closed) {
      const best = new Map([[from, { length: 0, points: [from] }]])
      for (let round = 0; round < nodes.length; round++)
        for (const e of edges) {
          if (closed.includes(e.id)) continue
          for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) {
            const w = best.get(a)
            if (w && w.length + e.length < (best.get(b)?.length ?? Infinity) - 1e-9)
              best.set(b, { length: w.length + e.length, points: [...w.points, b] })
          }
        }
      return best.get(to) ?? null
    },
  }
}

const target = (id: string, x: number, z: number): Mutable<CommandTarget> => ({ id, x, z, outX: 0, outZ: -1, up: true })
function scene(n = 4): Scene {
  return {
    stage: 'outer',
    squads: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, x: 12 - i * 8, z: -70, soldiers: 6 })),
    sections: [target('weak-left', 36, 50), target('gate', 0, 50), target('weak-right', -36, 50)],
    turrets: [target('t-left', 22, 52), target('t-mid', 9, 52), target('t-right', -22, 52)],
    hero: { x: 0, z: -40, yaw: 0, up: true },
  }
}

const SPEED = 4
type Seen = CommandEvent & { t: number }
/** Plays the siege's part: everyone walks as ordered. `each` looks in after every tick. */
function play(c: Commander, s: Scene, seconds: number, each?: (t: number) => void): Seen[] {
  const dt = 1 / 20
  const seen: Seen[] = []
  for (let i = 0; i < seconds / dt; i++) {
    for (const e of stepCommands(c, s, dt)) seen.push({ ...e, t: i * dt })
    for (const q of s.squads) {
      const o = c.orders.get(q.id)!
      const d = Math.hypot(o.x - q.x, o.z - q.z)
      assert.ok(Number.isFinite(d) && Number.isFinite(o.yaw) && o.pace > 0 && o.pace <= 1, `${q.id} has a sane order`)
      const step = Math.min(d, SPEED * o.pace * dt)
      if (d > 0 && q.soldiers > 0) {
        q.x += ((o.x - q.x) / d) * step
        q.z += ((o.z - q.z) / d) * step
      }
    }
    each?.(i * dt)
  }
  return seen
}
const start = (n = 4): [Commander, Scene] => [makeCommander(ground()), scene(n)]
const order = (c: Commander, id: string) => c.orders.get(id)!
const give = (c: Commander, s: Scene, r: CommandRequest): string[] => {
  const got = issueCommand(c, s, r)
  assert.ok(got.ok, `${r.command} is taken${got.ok ? '' : `: ${got.reason}`}`)
  return got.ok ? got.squads : []
}
const apart = (s: Scene): number => {
  let least = Infinity
  s.squads.forEach((a, i) => s.squads.slice(i + 1).forEach((b) => (least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z)))))
  return least
}
const types = (seen: Seen[], type: CommandEvent['type']): Seen[] => seen.filter((e) => e.type === type)

// ---- every command is there, with words and a wait ----
assert.deepEqual([...COMMAND_IDS].sort(), ['attack-wall', 'flank-left', 'flank-right', 'focus-turrets', 'follow-hero', 'regroup', 'scatter', 'shield-march'])
for (const id of COMMAND_IDS) assert.ok(COMMANDS[id].name && COMMANDS[id].text && COMMANDS[id].cooldown > 0)

// Before any order everyone stands still.
{
  const [c, s] = start()
  const was = JSON.stringify(s.squads)
  assert.equal(play(c, s, 2).length, 0)
  assert.equal(JSON.stringify(s.squads), was)
}

// ---- Shield March: come together, march as one with shields up, strike together ----
{
  const [c, s] = start()
  Object.assign(s.squads[3], { x: -36, z: -20 }) // one is well away from the rest
  give(c, s, { command: 'shield-march', lane: 'center' })
  let marching = false
  let widest = 0
  const seen = play(c, s, 90, () => {
    const os = s.squads.map((q) => order(c, q.id))
    if (os[0].task === 'gather') assert.ok(os.every((o) => o.task === 'gather' && !o.shield), 'no shields wasted on coming together')
    if (os.some((o) => o.task === 'march')) {
      marching = true
      assert.ok(os.every((o) => o.task === 'march' && o.shield), 'all shields up, all marching')
      const zs = s.squads.map((q) => q.z)
      widest = Math.max(widest, Math.max(...zs) - Math.min(...zs))
      assert.ok(s.squads.every((q) => Math.abs(q.x) < 7), 'all on the one road')
    }
  })
  assert.ok(marching)
  assert.equal(types(seen, 'march').length, 1)
  assert.ok(widest < 26, `the file stays together: ${widest.toFixed(1)} m`)
  assert.equal(types(seen, 'arrived').length, 4)
  for (const q of s.squads) {
    const o = order(c, q.id)
    assert.equal(o.task, 'attack')
    assert.equal(o.shield, false)
    assert.deepEqual(o.target, { kind: 'section', id: 'gate' })
  }
  assert.ok(apart(s) > 4, 'nobody stands on anybody')
}
// Left to choose, it takes the road they are on, but never one whose section is down.
{
  const [c, s] = start(2)
  for (const q of s.squads) Object.assign(q, { x: 36, z: -10 })
  give(c, s, { command: 'shield-march' })
  assert.equal(order(c, 's0').target?.id, 'weak-left')
  const [c2, s2] = start(2)
  s2.sections[1].up = false
  give(c2, s2, { command: 'shield-march' })
  assert.notEqual(order(c2, 's0').target?.id, 'gate')
}
// A squad that cannot keep up does not hold the others for ever.
{
  const [c, s] = start(2)
  give(c, s, { command: 'shield-march', lane: 'center' })
  const stuck = { x: -4, z: -70 }
  const seen = play(c, s, 90, () => Object.assign(s.squads[1], stuck))
  assert.equal(types(seen, 'march').length, 1)
  assert.equal(order(c, 's0').task, 'attack')
}

// ---- Scatter: every section gets its share, and roads do not cross ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'scatter' })
  assert.deepEqual(['s0', 's1', 's2'].map((id) => order(c, id).target?.id), ['weak-left', 'gate', 'weak-right'])
  play(c, s, 60)
  s.squads.forEach((q, i) => {
    assert.equal(order(c, q.id).task, 'attack')
    assert.ok(Math.hypot(q.x - s.sections[i].x, q.z - s.sections[i].z) < COMMAND_RULES.reach.wall + 2, `${q.id} is at its section`)
  })
}
for (const n of [2, 4, 5, 7]) {
  const [c, s] = start(n)
  give(c, s, { command: 'scatter' })
  const count = new Map<string, number>()
  for (const o of c.orders.values()) count.set(o.target!.id, (count.get(o.target!.id) ?? 0) + 1)
  assert.equal(count.size, Math.min(n, 3), `${n} squads use as many sections as they can`)
  assert.ok(Math.max(...count.values()) - Math.min(...count.values()) <= 1, 'evenly')
}

// ---- Flanks: round by the outer road, even from the middle one ----
for (const [command, sign, goal] of [['flank-left', 1, 'weak-left'], ['flank-right', -1, 'weak-right']] as const) {
  const [c, s] = start(2)
  Object.assign(s.squads[1], { x: 0, z: -40 })
  give(c, s, { command })
  play(c, s, 70, () => {
    for (const q of s.squads) if (q.z > -25) assert.ok(q.x * sign > 28, `${command}: off the other roads`)
  })
  for (const q of s.squads) {
    assert.equal(order(c, q.id).task, 'attack')
    assert.equal(order(c, q.id).target?.id, goal)
  }
}

// ---- Focus Turrets: all on one, then together on to the next, until none is left ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'focus-turrets' })
  const after: string[] = []
  const seen = play(c, s, 120, (t) => {
    const aims = new Set([...c.orders.values()].flatMap((o) => o.target?.id ?? []))
    assert.ok(aims.size <= 1, 'one turret at a time')
    if ([...c.orders.values()].every((o) => o.task === 'attack')) {
      const hit = s.turrets.find((q) => aims.has(q.id))!
      assert.equal(order(c, 's0').target?.kind, 'turret')
      after.push(hit.id)
      hit.up = false
    }
    assert.ok(t < 119 || after.length === 3)
  })
  assert.deepEqual([...after].sort(), ['t-left', 't-mid', 't-right'])
  assert.equal(after[0], 't-mid', 'the nearest first')
  assert.equal(types(seen, 'retarget').length, 6)
  assert.equal(types(seen, 'done').length, 3)
  for (const o of c.orders.values()) assert.deepEqual([o.command, o.task, o.target], [null, 'hold', null])
}
{
  const [c, s] = start(2)
  give(c, s, { command: 'focus-turrets', target: 't-right' })
  assert.equal(order(c, 's1').target?.id, 't-right')
}

// ---- Attack Wall: the nearest section, or the one asked for; done once it falls ----
{
  const [c, s] = start(2)
  Object.assign(s.squads[0], { x: 36, z: 10 })
  Object.assign(s.squads[1], { x: -36, z: 10 })
  give(c, s, { command: 'attack-wall' })
  assert.deepEqual([order(c, 's0').target?.id, order(c, 's1').target?.id], ['weak-left', 'weak-right'])
  play(c, s, 15)
  assert.equal(order(c, 's0').task, 'attack')
  assert.ok(Math.abs(order(c, 's0').yaw) < 0.1, 'facing the wall')
  // shoved away, it walks back before it strikes again
  s.squads[0].z -= 10
  stepCommands(c, s, 0.05)
  assert.equal(order(c, 's0').task, 'advance')
  play(c, s, 5)
  assert.equal(order(c, 's0').task, 'attack')
  s.sections[0].up = false
  const seen = play(c, s, 1)
  assert.deepEqual(seen.map((e) => e.type), ['done'])
  assert.equal(order(c, 's0').task, 'hold')
  assert.equal(order(c, 's1').task, 'attack', 'the other section still stands')
}
{
  // a second order to the same section finds a free place
  const [c, s] = start(2)
  give(c, s, { command: 'attack-wall', target: 'gate', squads: ['s0'] })
  play(c, s, 40)
  assert.equal(order(c, 's1').command, null, 'only the squads named')
  give(c, s, { command: 'attack-wall', target: 'gate', squads: ['s1'] })
  play(c, s, 40)
  assert.ok(apart(s) > 4)
}

// ---- Regroup: break off, and all end up in one place ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'scatter' })
  play(c, s, 60)
  give(c, s, { command: 'regroup' })
  assert.ok([...c.orders.values()].every((o) => o.target === null && o.task === 'advance'))
  const seen = play(c, s, 60)
  assert.equal(types(seen, 'done').length, 3)
  for (const a of s.squads) for (const b of s.squads) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 16)
  assert.ok(apart(s) > 3)
}
{
  const c = makeCommander({ ...ground(), rally: ['camp'] })
  const s = scene(2)
  for (const q of s.squads) Object.assign(q, { x: 0, z: 40 })
  give(c, s, { command: 'regroup' })
  play(c, s, 60)
  assert.ok(s.squads.every((q) => q.z < -55), 'back to a place meant for it')
}

// ---- Follow Hero: by road from afar, then close behind wherever they go ----
{
  const [c, s] = start(3)
  Object.assign(s.hero!, { x: 36, z: 0 })
  give(c, s, { command: 'follow-hero' })
  play(c, s, 45)
  for (const q of s.squads) assert.ok(Math.hypot(q.x - 36, q.z) < 18, 'caught up')
  assert.ok(apart(s) > 4)
  play(c, s, 10, () => (s.hero!.z += 0.1))
  for (const q of s.squads) {
    assert.ok(q.z < s.hero!.z && s.hero!.z - q.z < 22, 'behind the hero')
    assert.equal(order(c, q.id).task, 'follow')
  }
  // the hero falls: they stay, and go on when the hero is back
  s.hero!.up = false
  play(c, s, 10)
  const was = s.squads.map((q) => q.z)
  play(c, s, 5)
  assert.deepEqual(s.squads.map((q) => q.z), was)
  Object.assign(s.hero!, { up: true, z: -10 })
  play(c, s, 20)
  assert.ok(s.squads.every((q) => q.z < -10))
}

// ---- refusals: a reason with words, and nothing changes ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'attack-wall', target: 'gate' })
  play(c, s, 5)
  const print = (): string => JSON.stringify([[...c.orders.values()], [...c.plans.values()].map((p) => [p.road, p.at, p.end, p.readyAt]), c.clock])
  const refused = (r: unknown, reason: CommandProblem, note = ''): void => {
    const was = print()
    const scn = JSON.stringify(s)
    assert.equal(commandProblem(c, s, r as CommandRequest) ?? 'none', reason, `${JSON.stringify(r)} ${note}`)
    const got = issueCommand(c, s, r as CommandRequest)
    assert.ok(!got.ok && got.reason === reason)
    assert.ok(PROBLEM_TEXT[reason].length > 0)
    assert.equal(print(), was, 'the squads go on as before')
    assert.equal(JSON.stringify(s), scn)
  }
  for (const bad of [null, undefined, 7, 'scatter', {}, { command: 'charge' }, { command: 'toString' }, { command: '__proto__' }, { command: 'scatter', squads: 's0' }])
    refused(bad, 'bad-request')
  refused({ command: 'scatter', squads: ['s0', 'nobody'] }, 'unknown-squad')
  refused({ command: 'scatter', squads: [] }, 'no-squads')
  refused({ command: 'scatter', squads: ['s0', 's0'] }, 'needs-two')
  refused({ command: 'shield-march', lane: 'sky' }, 'unknown-lane')
  refused({ command: 'attack-wall', target: 't-mid' }, 'unknown-target', 'a turret is no wall')
  s.turrets[0].up = false
  refused({ command: 'focus-turrets', target: 't-left' }, 'target-down')
  for (const t of s.turrets) t.up = false
  refused({ command: 'focus-turrets' }, 'no-target')
  s.sections[0].up = false
  refused({ command: 'flank-left' }, 'target-down')
  refused({ command: 'shield-march', lane: 'left' }, 'target-down')
  s.hero!.up = false
  refused({ command: 'follow-hero' }, 'no-hero')
  s.hero = null
  refused({ command: 'follow-hero' }, 'no-hero')
  s.stage = 'inner'
  refused({ command: 'attack-wall' }, 'not-now')
  s.stage = 'closed'
  for (const command of COMMAND_IDS) refused({ command }, 'not-now')
  s.stage = 'outer'
  for (const q of s.squads) q.soldiers = 0
  refused({ command: 'regroup' }, 'no-squads')
}
{
  // no road at all
  const c = makeCommander({ ...ground(), route: () => null })
  const s = scene(2)
  assert.deepEqual(issueCommand(c, s, { command: 'flank-left' }), { ok: false, reason: 'no-way', wait: 0 })
  assert.equal(c.plans.size, 0)
}

// ---- cooldowns: per squad and order ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'flank-left', squads: ['s0'] })
  play(c, s, 2)
  const again = issueCommand(c, s, { command: 'flank-left', squads: ['s0', 's1'] })
  assert.ok(!again.ok && again.reason === 'cooldown' && Math.abs(again.wait - 6) < 1e-6)
  give(c, s, { command: 'flank-left', squads: ['s1'] })
  give(c, s, { command: 'flank-right', squads: ['s0'] })
  play(c, s, 6.1)
  assert.equal(cooldownLeft(c, 'flank-left', ['s0']), 0)
  give(c, s, { command: 'flank-left', squads: ['s0'] })
}

// ---- losses and the next stage ----
{
  const [c, s] = start(3)
  give(c, s, { command: 'shield-march', lane: 'center' })
  play(c, s, 8)
  s.squads[0].soldiers = 0
  const seen = play(c, s, 70)
  assert.deepEqual(types(seen, 'lost').map((e) => e.type === 'lost' && e.squad), ['s0'])
  assert.ok(['s1', 's2'].every((id) => order(c, id).task === 'attack'), 'the rest finish the march')
  s.stage = 'inner'
  assert.equal(types(play(c, s, 0.1), 'stopped').length, 2, 'outside orders end at the breach')
  // inside, they follow and regroup straight
  Object.assign(s.hero!, { x: 0, z: 80 })
  give(c, s, { command: 'follow-hero' })
  play(c, s, 15)
  assert.ok(s.squads.slice(1).every((q) => q.z > 65 && q.z < 80))
  s.squads[2].x = 30
  assert.deepEqual(give(c, s, { command: 'regroup' }), ['s1', 's2'].filter((id) => c.plans.get(id)))
  assert.equal(types(play(c, s, 15), 'done').length, 2)
  assert.ok(Math.hypot(s.squads[1].x - s.squads[2].x, s.squads[1].z - s.squads[2].z) < 9)
}

// Bad time steps and positions do no harm.
{
  const [c, s] = start(2)
  give(c, s, { command: 'attack-wall' })
  for (const dt of [NaN, -5, Infinity, 0]) stepCommands(c, s, dt)
  assert.equal(c.clock, 0)
  s.squads[0].x = NaN
  play(c, { ...s, squads: [s.squads[1]] }, 1)
  assert.equal(commandProblem(c, s, { command: 'scatter' }), 'needs-two', 'a squad that is nowhere takes no orders')
}

// The same siege gives the same orders.
{
  const run = (): string => {
    const [c, s] = start(4)
    give(c, s, { command: 'shield-march' })
    play(c, s, 30)
    give(c, s, { command: 'scatter' })
    play(c, s, 30)
    return JSON.stringify([s.squads, [...c.orders.values()]])
  }
  assert.equal(run(), run())
}

console.log('siege commands: ok')
