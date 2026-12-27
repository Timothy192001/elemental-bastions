import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { newBasesSave } from '../../factions/save/index.ts'
import { BASE_THEMES, LAYOUT, inPolygon, isWalkable, starterBaseLayout, zoneOf } from '../../layout/index.ts'
import { INTERACT, noInput } from '../../walker/index.ts'
import {
  HOME_NOTES, NEIGHBOURS, createVisitSession, neighbourSource, readBaseSnapshot, returnPoint, snapshotLayout,
  takeBaseSnapshot, visitorSpawn, visitorWalker, type HomeReason, type VisitSource, type VisitState,
} from './index.ts'

const sent = { version: 1, id: 'kaede-1', owner: 'Kaede', faction: 'tide', seed: 7, level: 3, hero: { level: 4, outfit: 'robes' } }
const from = (value: unknown): VisitSource => ({ load: async () => value })
const reasonOf = (s: VisitState): HomeReason | null => (s.phase === 'home' ? s.reason : null)

// ---- the snapshot: safe, frozen, a copy, and nothing private ----
{
  const s = readBaseSnapshot(sent)
  assert.ok(s)
  assert.deepEqual(s, { ...sent, underSiege: false })
  assert.throws(() => { (s as { level: number }).level = 99 })
  assert.throws(() => { (s!.hero as { level: number }).level = 99 })
  assert.ok(!Object.isFrozen(sent.hero), 'what was received is left alone')
  for (const bad of [null, 'x', [], {}, { ...sent, version: 2 }, { ...sent, id: '../x' }, { ...sent, faction: 'moon' }, { ...sent, seed: 0.5 }, { ...sent, seed: '7' }])
    assert.equal(readBaseSnapshot(bad), null, JSON.stringify(bad))
  const odd = readBaseSnapshot({ ...sent, owner: '<img src=x>', level: -4, hero: 'none' })
  assert.equal(odd?.owner, 'Ronin')
  assert.equal(odd?.level, 1)
  assert.equal(odd?.hero.level, 1)

  const save = newBasesSave('gale')
  const mine = takeBaseSnapshot(save, { id: 'me', owner: 'Tim', seed: 5 })
  assert.equal(mine?.faction, 'gale')
  assert.ok(!/gold|essence|resources/.test(JSON.stringify(mine)), 'the purse stays private')
  assert.ok(!Object.isFrozen(save.hero))
  assert.equal(takeBaseSnapshot(newBasesSave(), { id: 'me', owner: 'Tim', seed: 5 }), null)

  const layout = snapshotLayout(s!)
  assert.deepEqual(layout, starterBaseLayout('tide', 7), 'the same base as the owner has')
  assert.throws(() => { (layout.solids[0] as { height: number }).height = 0 })
  assert.throws(() => { (layout.solids as unknown[]).pop() })
  assert.ok(!Object.isFrozen(BASE_THEMES.tide), 'the theme all bases share is not touched')
}

// ---- every base: in by the gate, all its places can be walked to, and nothing changes ----
for (const faction of FACTION_IDS) for (let seed = 1; seed <= 6; seed++) {
  const what = `${faction} ${seed}`
  const base = readBaseSnapshot({ ...sent, faction, seed })!
  const layout = snapshotLayout(base)
  const before = JSON.stringify([base, layout])
  const spawn = visitorSpawn(layout)
  assert.ok(isWalkable(layout, spawn.x, spawn.z), what)
  assert.ok(inPolygon(zoneOf(layout, 'war-gate').area, spawn.x, spawn.z), what)

  let home = 0
  const w = visitorWalker(layout, () => home++)
  assert.equal(w.state.x, spawn.x)
  assert.equal(w.state.z, spawn.z)
  w.update(1 / 60, { ...noInput(), interact: true })
  assert.equal(home, 0, `${what}: no prompt on arrival`)

  /** Walks straight to a spot, pressing the button all the way. */
  const walkTo = (x: number, z: number, near: number): void => {
    for (let i = 0; i < 4000 && Math.hypot(x - w.state.x, z - w.state.z) > near; i++) {
      const to = Math.atan2(x - w.state.x, z - w.state.z) - w.orbit.yaw
      w.update(1 / 60, { ...noInput(), moveX: -Math.sin(to) * 0.7, moveY: Math.cos(to) * 0.7, interact: true })
    }
    assert.ok(Math.hypot(x - w.state.x, z - w.state.z) <= near, `${what}: reaches ${x}, ${z}`)
  }
  // down each street and back, stopping in each zone and at a counter, a door, a board
  for (const p of layout.paths) {
    if (p.to === 'war-gate') continue
    walkTo(p.start.x, p.start.z, 0.5)
    walkTo(p.end.x, p.end.z, 0.5)
    assert.ok(inPolygon(zoneOf(layout, p.to).area, w.state.x, w.state.z), `${what}: in ${p.to}`)
    const use = layout.interactions.find((i) => i.zone === p.to)
    if (use) walkTo(use.x, use.z, 1.5)
    walkTo(p.end.x, p.end.z, 0.5)
    walkTo(p.start.x, p.start.z, 0.5)
  }
  assert.equal(home, 0, `${what}: no building answers a visitor`)
  assert.equal(JSON.stringify([base, layout]), before, `${what}: unchanged`)

  // back at the gate: it is shut, and using it goes home
  const gate = returnPoint(layout)
  walkTo(gate.x, gate.z, INTERACT.range - 0.1)
  w.update(1 / 60, { ...noInput(), interact: true })
  assert.ok(home > 0, `${what}: the gate goes home`)
  w.orbit.yaw = 0
  for (let i = 0; i < 180; i++) w.update(1 / 60, { ...noInput(), moveY: 1, sprint: true })
  assert.ok(w.state.z < LAYOUT.halfDepth, `${what}: not out through the gate`)
}

// ---- the session ----
{
  const seen: string[] = []
  const s = createVisitSession({ source: neighbourSource, onChange: (v) => seen.push(v.phase) })
  assert.equal(s.returnHome(), false)
  for (const n of NEIGHBOURS) {
    const going = s.visit(n.id)
    assert.equal(s.state.phase, 'travelling')
    assert.equal(await s.visit(n.id), false, 'one trip at a time')
    assert.equal(await going, true)
    assert.ok(s.state.phase === 'visiting' && s.state.base.id === n.id && s.state.layout.faction === n.faction)
    assert.equal(s.returnHome(), true)
    assert.equal(reasonOf(s.state), 'returned')
  }
  assert.deepEqual(seen.slice(0, 3), ['travelling', 'visiting', 'home'])
}

// What stands in the way, each with words for it.
const never: VisitSource = { load: () => new Promise(() => {}) }
for (const [source, reason, id] of [
  [from(null), 'not-found', 'kaede-1'],
  [from(sent), 'not-found', 'No Such Id'],
  [from({ hello: 1 }), 'unreadable', 'kaede-1'],
  [from(sent), 'unreadable', 'somebody-else'],
  [from({ ...sent, underSiege: true }), 'under-siege', 'kaede-1'],
  [{ load: () => Promise.reject(new Error('no net')) }, 'offline', 'kaede-1'],
  [{ load: () => { throw new Error('no net') } }, 'offline', 'kaede-1'],
  [never, 'offline', 'kaede-1'],
] as [VisitSource, keyof typeof HOME_NOTES, string][]) {
  const s = createVisitSession({ source, patience: 20 })
  assert.equal(await s.visit(id), false)
  assert.equal(reasonOf(s.state), reason)
  assert.ok(HOME_NOTES[reason].length > 0)
}

// Only in peace: before, on the way, and during the visit.
{
  let peace = false
  const s = createVisitSession({ source: from(sent), atPeace: () => peace })
  assert.equal(await s.visit('kaede-1'), false)
  assert.equal(reasonOf(s.state), 'war')
  peace = true
  const going = s.visit('kaede-1')
  peace = false
  assert.equal(await going, false)
  assert.equal(reasonOf(s.state), 'war')
  peace = true
  assert.equal(await s.visit('kaede-1'), true)
  s.checkPeace()
  assert.equal(s.state.phase, 'visiting')
  peace = false
  s.checkPeace()
  assert.equal(reasonOf(s.state), 'war')
}

// Turning back halfway: the request is dropped, and its answer, if it still comes, does not count for the next trip.
{
  const answers: ((v: unknown) => void)[] = []
  let dropped = 0
  const s = createVisitSession({
    source: { load: (_id, signal) => new Promise((r) => { answers.push(r); signal.addEventListener('abort', () => dropped++) }) },
  })
  const first = s.visit('kaede-1')
  await Promise.resolve()
  assert.equal(s.returnHome(), true)
  assert.equal(dropped, 1)
  const second = s.visit('jun-2')
  await Promise.resolve()
  answers[0](sent)
  assert.equal(await first, false)
  assert.equal(s.state.phase, 'travelling')
  answers[1]({ ...sent, id: 'jun-2' })
  assert.equal(await second, true)
  assert.ok(s.state.phase === 'visiting' && s.state.base.id === 'jun-2')
}

console.log('bases visits: ok')
