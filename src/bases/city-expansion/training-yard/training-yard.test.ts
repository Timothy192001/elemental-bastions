import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout, zoneOf } from '../../layout/index.ts'
import { queueTraining, soldiersOf, tickTraining } from '../../training/index.ts'
import { YARD_SIZE, evenTravel, makePlan, musterTime, newPose, poseAt, throwsAt, type Program, type SoldierPose } from './choreography.ts'
import { CLIPS, CLIP_IDS, LAUNCH, clipSeconds } from './clips.ts'
import { Muster, joinTime } from './muster.ts'
import {
  DRILLS, DRILL_IDS, YARD, drillBlock, drillCost, drillLeft, drillPay, drillRank, drillScore, drillShare, newYardBook, normalizeYardState,
  recruitSquad, squadCost, startDrill, stopDrill, tickCamp, tickDrill, troopsReady, type YardBook,
} from './rules.ts'
import { SURFACE_IDS, paintSurface, surfaceSets, takeSurfaces } from './surfaces.ts'
import { buildYardSet } from './yard-set.ts'
import { createTrainingYard, yardPlacement } from './yard.ts'

const PROGRAMS: readonly Program[] = [...DRILL_IDS, 'off-duty']
const gap = (a: SoldierPose, b: SoldierPose): number => Math.hypot(a.x - b.x, a.z - b.z)

/** A book with this many trained guards. */
function withTroops(n: number, gold = 1000, essence = 500): YardBook {
  let b = newYardBook('stone', { gold, essence })
  for (let i = 0; i < n; i++) {
    const r = queueTraining(b.ground, 'stone-guard', { gold: 1e4, essence: 1e4 })
    assert.ok(r.ok)
    if (r.ok) b = { ...b, ground: tickTraining(r.ground, 99).ground }
  }
  return b
}

// ---- recruiting ----
{
  const b = newYardBook('tide', { gold: 200, essence: 0 })
  const r = recruitSquad(b, 'tide-guard')
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.book.ground.queue.length, YARD.squad)
    assert.equal(r.book.resources.gold, 200 - squadCost('tide-guard').gold)
    assert.equal(b.ground.queue.length, 0, 'the old book is untouched')
    const done = tickCamp(r.book, 1000)
    assert.equal(done.trained.length, YARD.squad)
    assert.equal(troopsReady(done.book.ground), YARD.squad)
    const again = recruitSquad(r.book, 'tide-guard')
    assert.ok(!again.ok, 'all of a squad or none')
  }
  const poor = recruitSquad(newYardBook('tide', { gold: 100, essence: 0 }), 'tide-guard')
  assert.ok(!poor.ok && poor.reason === 'gold')
  const wrong = recruitSquad(newYardBook('tide', { gold: 900, essence: 90 }), 'flame-guard')
  assert.ok(!wrong.ok && wrong.reason === 'faction')
}

// ---- drills: price, clock, pay ----
{
  assert.equal(drillBlock(withTroops(0), 'sparring'), 'soldiers')
  assert.equal(drillBlock(withTroops(4, 0), 'sparring'), 'gold')
  assert.equal(drillBlock(withTroops(4, 100, 0), 'volley'), 'essence')
  for (const id of DRILL_IDS) {
    const b = withTroops(DRILLS[id].full)
    const s = startDrill(b, id)
    assert.ok(s.ok)
    if (!s.ok) continue
    assert.equal(s.book.resources.gold, b.resources.gold - drillCost(b.yard, id).gold)
    assert.equal(drillBlock(s.book, id), 'busy')
    assert.deepEqual(stopDrill(s.book).resources, b.resources, 'called off before it began: all back')
    const half = tickDrill(s.book, DRILLS[id].seconds / 2, 0)
    assert.equal(half.report, null)
    assert.ok(Math.abs(drillShare(half.book.yard.drill) - 0.5) < 1e-9)
    assert.ok(Math.abs(drillLeft(half.book.yard.drill) - DRILLS[id].seconds / 2) < 1e-9)
    assert.equal(stopDrill(half.book).resources.gold, s.book.resources.gold, 'called off later: nothing back')
    const end = tickDrill(half.book, DRILLS[id].seconds, 0)
    assert.ok(end.report !== null && end.report.gain.xp > 0)
    assert.equal(end.report?.gain.xp, drillPay(b, id, 0).xp, 'pays what the panel said')
    assert.equal(end.book.yard.sessions[id], 1)
    assert.equal(end.book.yard.drill, null)
  }
  assert.equal(drillScore('sparring', 2), YARD.leastScore)
  assert.equal(drillScore('sparring', 99), 1)

  // ranks come with sessions, levels bring Skill Points
  let b = withTroops(10, 1e5, 1e5)
  let points = 0
  let ups = 0
  for (let i = 0; i < 40; i++) {
    const s = startDrill(b, 'shield-wall')
    assert.ok(s.ok)
    if (!s.ok) break
    const t = tickDrill(s.book, 60, i * 36e5)
    b = t.book
    points += t.report?.gain.skillPoints ?? 0
    if (t.report?.rankUp) ups++
  }
  assert.equal(drillRank(b.yard, 'shield-wall'), YARD.ranks)
  assert.equal(ups, YARD.ranks - 1)
  assert.ok(points > 0 && b.mastery.level > 1)
  assert.ok(drillCost(b.yard, 'shield-wall').gold > DRILLS['shield-wall'].cost.gold)
}

// ---- a stored yard ----
{
  const s = startDrill(withTroops(6), 'volley')
  assert.ok(s.ok)
  if (s.ok) assert.deepEqual(normalizeYardState(JSON.parse(JSON.stringify(s.book.yard))), s.book.yard)
  for (const bad of [null, 3, 'x', [], { sessions: { sparring: -4, volley: 'a' }, drill: { program: 'nap' } }, { drill: { program: 'volley', rank: 99, soldiers: NaN, elapsed: -1 } }]) {
    const n = normalizeYardState(bad)
    for (const id of DRILL_IDS) assert.equal(n.sessions[id], 0)
    if (n.drill) assert.ok(n.drill.rank <= YARD.ranks && n.drill.soldiers >= DRILLS.volley.min && n.drill.elapsed === 0)
  }
}

// ---- the plans: everybody on the floor, nobody inside anybody, the same seed the same yard ----
for (const f of FACTION_IDS) {
  const travel = evenTravel(f)
  for (const id of CLIP_IDS) assert.ok(clipSeconds(id, f) > 0)
  assert.ok(LAUNCH[f] < clipSeconds('cast', f))
  for (const program of PROGRAMS) for (const seed of [1, 2, 9]) for (const count of [0, 1, 2, 3, 5, 8, 10, 12]) {
    const plan = makePlan(program, count, f, seed)
    const name = `${f} ${program} ${count} seed ${seed}`
    assert.equal(plan.slots.length, count, name)
    assert.equal(JSON.stringify(plan), JSON.stringify(makePlan(program, count, f, seed)), `${name}: repeatable`)
    for (const s of plan.slots) {
      const last = s.track.beats[s.track.beats.length - 1]
      assert.ok(Math.abs(last.at + last.seconds - s.track.length) < 1e-6 && Number.isFinite(s.track.length), `${name}: no gap in the loop`)
    }
    const poses = plan.slots.map(newPose)
    const was = plan.slots.map(newPose)
    for (let t = 0; t < 14; t += 0.1) {
      plan.slots.forEach((s, i) => {
        const p = poseAt(s, t, travel, poses[i])
        const limit = YARD_SIZE.half - 0.8
        assert.ok(Math.abs(p.x) < limit && Math.abs(p.z) < limit, `${name}: in the yard at ${t.toFixed(1)}`)
        assert.ok(Math.hypot(p.x - YARD_SIZE.master.x, p.z - YARD_SIZE.master.z) > 0.8, `${name}: clear of the drill master`)
        assert.ok(p.y >= 0 && p.y < 2 && p.blend >= 0 && p.blend <= 1)
        if (t > 0) assert.ok(Math.hypot(p.x - was[i].x, p.z - was[i].z) < 0.6, `${name}: no jumps at ${t.toFixed(1)}`)
        Object.assign(was[i], p)
      })
      for (let i = 0; i < count; i++) for (let j = 0; j < i; j++) {
        assert.ok(gap(poses[i], poses[j]) > 0.62, `${name}: ${i} and ${j} are ${gap(poses[i], poses[j]).toFixed(2)} m apart at ${t.toFixed(1)}`)
      }
    }
  }
  // a pair is always in step: while one cuts, the other wards
  const pair = makePlan('sparring', 2, f, 4)
  assert.ok(Math.abs(pair.slots[0].track.length - pair.slots[1].track.length) < 1e-9)
  let cuts = 0
  for (let t = 0; t < pair.slots[0].track.length; t += 0.05) {
    const [a, b] = pair.slots.map((s) => poseAt(s, t, travel, newPose()).clip)
    if (/^cut/.test(a)) cuts++
    assert.ok(!(/^cut/.test(a) && /^cut/.test(b)), 'never both at once')
  }
  assert.ok(cuts > 0)
  // throws leave the hands, reach a butt, and there are never any from before the drill
  const volley = makePlan('volley', 8, f, 3)
  assert.equal(throwsAt(volley, f, 0).length, 0)
  let struck = 0
  for (let t = 0; t < 12; t += 0.05) for (const w of throwsAt(volley, f, t)) {
    assert.ok(w.flight >= 0 && w.flight <= 1 && w.to.z < -6)
    if (w.struck > 0) struck++
  }
  assert.ok(struck > 0)
}
assert.ok(CLIP_IDS.every((id) => CLIPS[id].source))

// ---- from one formation to the next ----
{
  const travel = evenTravel('gale')
  let plan = makePlan('off-duty', 6, 'gale', 1)
  let m = new Muster(plan, [], [], true)
  assert.equal(m.seconds, 0)
  let time = 3
  for (const [program, count] of [['sparring', 6], ['acrobatics', 9], ['volley', 9], ['shield-wall', 10], ['off-duty', 7]] as const) {
    const now = plan.slots.map((_, i) => ({ ...m.pose(i, time, travel, newPose()) }))
    const who = now.map((_, i) => m.who(i))
    plan = makePlan(program, count, 'gale', 1)
    m = new Muster(plan, now, who, false)
    const all = plan.slots.map((_, i) => m.who(i))
    assert.equal(new Set(all).size, count, 'nobody twice')
    if (count >= who.length) for (const w of who) assert.ok(all.includes(w), 'everybody who was there stays')
    assert.ok(m.seconds > 0 && m.seconds < 9 && m.seconds >= musterTime([], plan))
    const was = plan.slots.map((_, i) => ({ ...m.pose(i, 0, travel, newPose()) }))
    for (let i = 0; i < count; i++) {
      const old = who.indexOf(m.who(i))
      if (old >= 0) assert.ok(gap(was[i], now[old]) < 1e-6, 'sets off from where it stood')
      assert.ok(joinTime(plan, i) >= 0 && joinTime(plan, i) <= plan.slots[i].track.length)
    }
    for (time = 0; time < m.seconds + 16; time += 0.05) for (let i = 0; i < count; i++) {
      const p = m.pose(i, time, travel, newPose())
      assert.ok(gap(p, was[i]) < 0.35, `${program}: soldier ${i} jumps ${gap(p, was[i]).toFixed(2)} m at ${time.toFixed(2)}`)
      Object.assign(was[i], p)
    }
  }
}

// ---- the materials: painted alike every time, given back when the last yard goes ----
for (const id of SURFACE_IDS) {
  const bytes = (seed: number): Uint8Array => paintSurface(id, 'flame', seed, 32).map.image.data as Uint8Array
  const a = bytes(1)
  assert.deepEqual([...a], [...bytes(1)])
  assert.ok(new Set(a).size > 8, `${id} has some life in it`)
}
{
  const a = takeSurfaces('gale', 1, 32)
  const b = takeSurfaces('gale', 3, 32)
  assert.equal(a.surfaces, b.surfaces, 'two yards share one set')
  a.release()
  a.release()
  assert.equal(surfaceSets(), 1)
  b.release()
  assert.equal(surfaceSets(), 0)
}

// ---- the scenery: light enough for a phone, the way in open ----
for (const f of FACTION_IDS) for (const seed of [1, 2, 7]) {
  const set = buildYardSet(f, seed)
  assert.ok(set.triangles < 45000, `${f}: ${set.triangles} triangles`)
  assert.ok(set.shapes.size <= 9, 'one mesh a material')
  for (const g of set.shapes.values()) assert.ok([...g.getAttribute('position').array].every(Number.isFinite))
  const clear = (x: number, z: number, r: number): boolean => set.solids.every((s) => Math.abs(x - s.x) > s.halfX + r || Math.abs(z - s.z) > s.halfZ + r)
  for (let z = YARD_SIZE.half + 1; z > 5; z -= 0.25) assert.ok(clear(0, z, 0.4), `${f}: the gate is open at ${z}`)
  assert.ok(clear(YARD_SIZE.use.x, YARD_SIZE.use.z, 0.35), 'room to stand at the board')
  for (const p of PROGRAMS) for (const s of makePlan(p, 12, f, seed).slots) assert.ok(clear(s.x, s.z, 0.2), `${f} ${p}: nobody stands in the furniture`)
  assert.equal(buildYardSet(f, seed).triangles, set.triangles)
  for (const g of [...set.shapes.values(), set.mats]) g.dispose()
}

// ---- where it goes in a base, and the whole thing without a page ----
const warn = console.warn
console.warn = () => {} // (no server here: the soldiers' files cannot be had, and the yard has to live with that)
for (const f of FACTION_IDS) {
  const layout = starterBaseLayout(f, 5)
  const { position, yaw } = yardPlacement(layout)
  let book = { ...newYardBook(f, { gold: 500, essence: 100 }) }
  const yard = createTrainingYard({ faction: f, seed: 5, position, yaw, quality: 'low', tickCamp: true, host: { read: () => book, write: (b) => void (book = b) } })
  const spot = yard.interactionPoint()
  assert.ok(Math.abs(spot.x) < Math.abs(position.x), 'its entrance looks at the street')
  const zone = zoneOf(layout, 'training-ground').bounds
  for (const c of yard.colliders()) for (const [x, z] of c.points) assert.ok(x > zone.minX - 0.6 && x < zone.maxX + 0.6 && z > zone.minZ - 0.6 && z < zone.maxZ + 0.6, 'inside its zone')
  yard.update(0.1, { x: 0, z: 40 })
  assert.equal(yard.info().prompt, false)
  yard.update(0.1, { x: spot.x, z: spot.z })
  assert.equal(yard.info().prompt, true)
  assert.ok(!yard.startDrill('sparring').ok)
  assert.ok(yard.recruitSquad(soldiersOf(f)[0].id).ok)
  yard.update(200)
  assert.equal(yard.info().soldiers, 4)
  assert.ok(yard.startDrill('sparring').ok)
  yard.update(1)
  assert.equal(yard.info().program, 'sparring')
  yard.update(60)
  assert.equal(yard.info().program, 'off-duty')
  assert.ok(book.mastery.xp > 0)
  assert.equal(await yard.ready, false)
  yard.dispose()
  yard.dispose()
  assert.equal(surfaceSets(), 0)
}
console.warn = warn

console.log('training yard: ok')
