import assert from 'node:assert/strict'
import { featuresOf, fortLines, fortressFeatures, FORT } from './fortress.ts'
import { HORDE } from './horde.ts'
import {
  ASSAULT, assaultDeath, assaultGoal, assaultLine, bandSpawn, captureRate, garrisonSpawns, linePips, lineZones, newAssault,
  SPAWN_INFO, frontPoint, lineBonus, openSpawns, playerSpawn, spawnDetails, spawnTone, suggestSpawn, postAwake, postDefenders, postSize, spawnName, spawnOpen, stepAssault, throneBroken, throneOpen, zoneName, zoneOpen, type AssaultState, type ZoneState,
} from './assault.ts'

const fs = fortressFeatures({ seed: 11 })
const zone = (s: AssaultState, id: string) => s.zones.find((z) => z.id === id)!

// a world where the war band stands in `on` zones (n attackers each) and the garrison in `held` ones
const counts = (on: Record<string, number>, held: Record<string, number> = {}) => (z: ZoneState) => ({ att: on[z.id] ?? 0, def: held[z.id] ?? 0 })
const run = (s: AssaultState, secs: number, c: (z: ZoneState) => { att: number; def: number }) => {
  const ev = []
  for (let t = 0; t < secs; t += 0.1) ev.push(...stepAssault(s, 0.1, c))
  return ev
}

// the start
{
  const s = newAssault(fs)
  assert.equal(s.line, 1)
  assert.equal(s.tickets, ASSAULT.tickets)
  assert.equal(s.phase, 'play')
  assert.equal(assaultLine(s), 'Take the watch forts 0/2')
  assert.deepEqual(linePips(s), ['now', 'ahead', 'ahead', 'ahead', 'ahead'])
  assert.equal(bandSpawn(s, fs).id, 'camp', 'everyone starts in the camp')
  assert.equal(throneOpen(s), false)
  assert.equal(throneBroken(s), false, 'the Throne cannot be broken from the camp')
  for (const z of s.zones) assert.equal(zoneOpen(s, z), z.line === 1 && z.kind !== 'throne', `only line 1 is open (${z.id})`)
}

// capture pace: one attacker 10 s; more go faster up to twice as fast
{
  assert.equal(captureRate(0), 0)
  assert.equal(captureRate(1), 1)
  assert.ok(captureRate(3) > captureRate(2))
  assert.equal(captureRate(40), ASSAULT.most)
  const s = newAssault(fs)
  run(s, 9.5, counts({ 'fort-west': 1 }))
  assert.equal(zone(s, 'fort-west').taken, false)
  run(s, 1, counts({ 'fort-west': 1 }))
  assert.equal(zone(s, 'fort-west').taken, true, 'one attacker takes a fort in 10 s')
  assert.equal(s.line, 1, 'the line needs both forts')
  assert.equal(assaultLine(s), 'Take the watch forts 1/2')
  assert.equal(spawnOpen(s, 'fort-west'), true, 'the taken fort is a forward spawn')
  assert.equal(spawnOpen(s, 'fort-east'), false)
  assert.equal(bandSpawn(s, fs).id, 'fort-west')
}

// contested zones hold still; the garrison drains what is not yet taken
{
  const s = newAssault(fs)
  run(s, 5, counts({ 'fort-east': 1 }))
  const half = zone(s, 'fort-east').progress
  assert.ok(half > 0.45 && half < 0.55)
  run(s, 5, counts({ 'fort-east': 3 }, { 'fort-east': 1 }))
  assert.equal(zone(s, 'fort-east').progress, half, 'contested: nothing moves')
  assert.equal(zone(s, 'fort-east').contested, true)
  run(s, 3, counts({}, { 'fort-east': 2 }))
  assert.ok(zone(s, 'fort-east').progress < half - 0.2, 'the garrison drains it back')
  run(s, 20, counts({}, { 'fort-east': 2 }))
  assert.equal(zone(s, 'fort-east').progress, 0)
}

// line order: line 2's redoubt cannot be taken before line 1 falls
{
  const s = newAssault(fs)
  run(s, 30, counts({ redoubt: 6, 'gate-yard': 6, 'inner-yard': 6 }))
  assert.equal(zone(s, 'redoubt').progress, 0, 'the redoubt waits for the Outer Works')
  assert.equal(s.line, 1)
  const ev = run(s, 12, counts({ 'fort-west': 2, 'fort-east': 2 }))
  assert.equal(s.line, 2)
  assert.equal(s.tickets, ASSAULT.tickets + ASSAULT.line, 'a line taken pays 20 tickets')
  assert.ok(ev.some((e) => e.type === 'line' && e.line === 1))
  assert.deepEqual(linePips(s), ['taken', 'now', 'ahead', 'ahead', 'ahead'])
  assert.equal(assaultLine(s), 'Take the redoubt.')
}

// a whole match: forward spawns move up line by line; the armoury once; the Throne wins
{
  const s = newAssault(fs)
  const order = [['fort-west', 'fort-east'], ['redoubt'], ['gate-yard'], ['inner-yard']]
  let lastZ = -Infinity
  for (const ids of order) {
    const line = s.line
    run(s, 25, counts(Object.fromEntries(ids.map((id) => [id, 2]))))
    assert.equal(s.line, line + 1, `line ${line} falls`)
    const sp = bandSpawn(s, fs)
    assert.ok(sp.z > lastZ, `the spawn moves up after line ${line} (${sp.id})`)
    lastZ = sp.z
  }
  assert.equal(s.line, 5)
  assert.equal(bandSpawn(s, fs).id, 'inner-gate', 'inside the inner ward once the ramp is held')
  assert.equal(s.tickets, ASSAULT.tickets + 4 * ASSAULT.line)
  assert.equal(assaultLine(s), 'Break the Hollow Throne.')
  run(s, 60, counts({ throne: 5 }))
  assert.equal(s.phase, 'play', 'standing at the Throne does not win: it must be broken')
  // the armoury: open in the bailey and after, pays once
  const arm = zone(s, 'armoury')
  assert.equal(zoneOpen(s, arm), true)
  const ev = run(s, 12, counts({ armoury: 1 }))
  assert.equal(ev.filter((e) => e.type === 'armoury').length, 1)
  run(s, 12, counts({ armoury: 1 }))
  assert.equal(s.tickets, ASSAULT.tickets + 4 * ASSAULT.line + ASSAULT.armoury, 'the armoury pays 15 once')
  assert.equal(throneOpen(s), true)
  assert.equal(throneBroken(s), true)
  assert.equal(s.phase, 'won')
  assert.equal(s.why, 'throne')
  assert.deepEqual(linePips(s), ['taken', 'taken', 'taken', 'taken', 'taken'])
  assert.equal(stepAssault(s, 1, counts({})).length, 0, 'nothing moves after the end')
}

// the armoury is shut before the bailey
{
  const s = newAssault(fs)
  run(s, 20, counts({ armoury: 3 }))
  assert.equal(zone(s, 'armoury').progress, 0)
}

// tickets: a death costs one; at 0 the war band has lost
{
  const s = newAssault(fs)
  for (let i = 0; i < ASSAULT.tickets - 1; i++) assert.equal(assaultDeath(s), false)
  assert.equal(s.tickets, 1)
  assert.equal(assaultDeath(s), true)
  assert.equal(s.phase, 'lost')
  assert.equal(s.why, 'tickets')
  assert.equal(assaultDeath(s), false, 'counted once')
  assert.equal(assaultLine(s), 'Out of tickets. The war band is spent.')
}

// time: 25 minutes
{
  const s = newAssault(fs)
  run(s, ASSAULT.timeLimit - 1, counts({}))
  assert.equal(s.phase, 'play')
  const ev = run(s, 2, counts({}))
  assert.equal(s.phase, 'lost')
  assert.equal(s.why, 'time')
  assert.equal(ev.filter((e) => e.type === 'lost').length, 1)
}

// forward spawns: among equals, the one nearest where you fell
{
  const s = newAssault(fs)
  zone(s, 'fort-west').taken = true
  zone(s, 'fort-east').taken = true
  assert.equal(bandSpawn(s, fs, { x: 140, z: -120 }).id, 'fort-east')
  assert.equal(bandSpawn(s, fs, { x: -140, z: -120 }).id, 'fort-west')
}

// the garrison's spawns: the lines behind the one being fought for drop out as they fall
{
  const s = newAssault(fs)
  const all = garrisonSpawns(s, fs)
  assert.ok(all.some((g) => g.line === 1) && all.some((g) => g.line === 5))
  s.line = 3
  assert.ok(garrisonSpawns(s, fs).every((g) => g.line >= 3))
  assert.ok(garrisonSpawns(s, fs).length < all.length)
}

// the goal the war band marches on: the nearest open zone, then the Throne
{
  const s = newAssault(fs)
  assert.equal(assaultGoal(s, { x: -100, z: -200 }).id, 'fort-west')
  assert.equal(assaultGoal(s, { x: 100, z: -200 }).id, 'fort-east')
  zone(s, 'fort-west').taken = true
  assert.equal(assaultGoal(s, { x: -100, z: -200 }).id, 'fort-east', 'a taken zone is no goal')
  s.line = 5
  const g = assaultGoal(s, { x: 0, z: 0 })
  assert.equal(g.id, 'throne')
  assert.equal(g.z, FORT.keep.z - FORT.keep.w / 2 - FORT.throne.steps)
}

// every line before the Throne has something to take
{
  const s = newAssault(fs)
  for (let l = 1; l <= 4; l++) assert.ok(lineZones(s, l as 1).length > 0, `line ${l} has zones`)
  assert.equal(lineZones(s, 5).length, 0, 'the last line is the Throne itself')
}

// every zone has a name for its banner and the calls
{
  const s = newAssault(fs)
  for (const z of s.zones) assert.notEqual(zoneName(z.id), z.id, `${z.id} has a name`)
}

// ---- the Long Road (10.16-10.17): five small bases, then the citadel's five lines ----
{
  const rdef = { seed: 11, road: true }
  const rfs = fortressFeatures(rdef)
  const s = newAssault(rfs, fortLines(rdef))
  assert.equal(s.lastLine, 10)
  assert.equal(s.tickets, ASSAULT.road.tickets)
  assert.equal(s.startTickets, ASSAULT.road.tickets)
  assert.equal(s.timeLimit, ASSAULT.road.timeLimit)
  assert.equal(linePips(s).length, 10)
  assert.equal(assaultLine(s), 'Take the border tower.')
  assert.equal(bandSpawn(s, rfs).id, 'camp')
  for (const z of s.zones) assert.equal(zoneOpen(s, z), z.line === 1 && z.kind !== 'throne', `only the border tower is open (${z.id})`)
  // every zone has a name; every line before the Throne has something to take
  for (const z of s.zones) assert.notEqual(zoneName(z.id), z.id, `${z.id} has a name`)
  for (let l = 1; l < 10; l++) assert.ok(lineZones(s, l).length > 0, `line ${l} has zones`)
  // only the line being fought for and the next have their garrison awake
  assert.ok(postAwake(s, 1) && postAwake(s, 2) && !postAwake(s, 3) && !postAwake(s, 9))
  assert.ok(postSize(s, 1) > 0 && postSize(s, 3) > 0)
  // take every line in order: each opens only once the one before has fallen; small bases pay 15, citadel lines 20
  let tickets = s.tickets
  for (let l = 1; l < 10; l++) {
    assert.equal(s.line, l)
    const on: Record<string, number> = {}
    for (const z of lineZones(s, l)) on[z.id] = 3
    // the line after this one cannot be started early
    for (const z of lineZones(s, l + 1)) assert.equal(zoneOpen(s, z), false, `${z.id} waits for line ${l}`)
    const ev = run(s, ASSAULT.take.hold + 1, counts(on))
    const line = ev.find((e) => e.type === 'line')
    assert.ok(line && line.type === 'line' && line.line === l, `line ${l} falls`)
    const bonus = l <= 5 ? ASSAULT.road.base : ASSAULT.line
    assert.equal(lineBonus(s, l), bonus)
    tickets += bonus + (ev.some((e) => e.type === 'armoury') ? ASSAULT.armoury : 0)
    assert.equal(s.tickets, tickets, `tickets after line ${l}`)
    // the forward spawn moves up with every base taken
    assert.ok(bandSpawn(s, rfs).line >= l, `the war band spawns at line ${l} or further`)
    // a garrison post behind the war band never wakes again
    assert.equal(postAwake(s, l), false)
  }
  assert.equal(s.line, 10)
  assert.ok(throneOpen(s))
  assert.ok(throneBroken(s))
  assert.equal(s.linesTaken, 10)
  // the time limit is the road's
  const t = newAssault(rfs, fortLines(rdef))
  run(t, ASSAULT.timeLimit + 5, counts({}))
  assert.equal(t.phase, 'play', 'the citadel alone would be out of time; the road is not')
  run(t, ASSAULT.road.timeLimit - ASSAULT.timeLimit, counts({}))
  assert.equal(t.phase, 'lost')
}

// ---- 10.7: each post holds the horde and a few elite benders ----
{
  const rdef = { seed: 11, road: true }
  const s = newAssault(fortressFeatures(rdef), fortLines(rdef))
  for (let l = 1; l <= s.lastLine; l++) {
    const d = postDefenders(s, l)
    assert.equal(d.horde + d.elite, postSize(s, l) * ASSAULT.horde.per, `line ${l} total`)
    if (d.horde + d.elite >= 20) assert.ok(d.elite >= 1, `line ${l} has a bender`)
    assert.ok(d.elite <= Math.ceil((d.horde + d.elite) * 0.05), `line ${l}: benders are few`)
  }
  // the two awake lines fit three quarters of a phone's horde (the rest for bodies and refills)
  let most = 0
  for (let l = 1; l < s.lastLine; l++) {
    const posts = (n: number) => featuresOf(fortressFeatures(rdef), 'spawn').filter((f) => f.side === 'garrison' && f.line === n).length
    most = Math.max(most, posts(l) * postDefenders(s, l).horde + posts(l + 1) * postDefenders(s, l + 1).horde)
  }
  assert.ok(most <= HORDE.cap.phone * 0.75, `two awake lines hold ${most} horde soldiers, a phone holds ${HORDE.cap.phone}`)
  assert.ok(most >= HORDE.cap.phone * 0.5, `two awake lines hold ${most}: room for more`)
}

// the spawn picker (Tim, 13 Dec): every open band spawn, camp first; a picked spawn holds while it is open
{
  const s = newAssault(fs)
  assert.deepEqual(openSpawns(s, fs).map((q) => q.id), ['camp'], 'only the camp at the start')
  assert.equal(spawnName('camp'), 'The camp')
  run(s, 11, counts({ 'fort-west': 1 }))
  const open = openSpawns(s, fs)
  assert.deepEqual(open.map((q) => q.id), ['camp', 'fort-west'], 'the taken fort joins the list, in road order')
  assert.ok(open[1].name.length > 3 && open[1].name[0] === open[1].name[0].toUpperCase(), `named: ${open[1].name}`)
  assert.equal(playerSpawn(s, fs, null).id, 'fort-west', 'no pick: the furthest')
  assert.equal(playerSpawn(s, fs, 'camp').id, 'camp', 'a pick holds')
  assert.equal(playerSpawn(s, fs, 'fort-east').id, 'fort-west', 'a spawn not yet open falls back to the furthest')
  assert.equal(playerSpawn(s, fs, 'nowhere').id, 'fort-west', 'an unknown pick falls back too')
  for (const q of open) assert.ok(Number.isFinite(q.x) && Number.isFinite(q.z))
}

// the picker's detail: how each base stands, how far it is from the fight, which one it suggests
{
  assert.equal(spawnTone(0, 0), 'quiet')
  assert.equal(spawnTone(0, 4), 'held')
  assert.equal(spawnTone(1, 4), 'contested', 'a foe or two near is a fight')
  assert.equal(spawnTone(5, 2), 'attack', 'more foes than friends, three or more: under attack')
  assert.equal(spawnTone(5, 6), 'contested', 'outnumbered foes are only a fight')
  const s = newAssault(fs)
  run(s, 11, counts({ 'fort-west': 1, 'fort-east': 1 }))
  assert.equal(s.line, 2, 'both forts taken: the redoubt is the fight')
  const front = frontPoint(s)!
  assert.ok(front, 'a front while the match runs')
  const open = openSpawns(s, fs)
  const quiet = spawnDetails(s, open, () => ({ foes: 0, allies: 0 }))
  const camp = quiet.find((d) => d.id === 'camp')!
  const fort = quiet.filter((d) => d.id !== 'camp')[0]
  const nearest = [...quiet].sort((a, b) => a.toFront - b.toFront)[0]
  for (const d of quiet) {
    const q = open.find((o) => o.id === d.id)!
    assert.equal(d.toFront, Math.round(Math.hypot(front.x - q.x, front.z - q.z)), `${d.id}: metres to the fight`)
    assert.equal(d.run, Math.round(d.toFront / SPAWN_INFO.run), `${d.id}: the run`)
  }
  assert.equal(camp.along, 0, 'the camp starts the strip')
  assert.ok(fort.along > 0 && fort.along <= 1, `the fort sits up the strip (${fort.along})`)
  assert.equal(suggestSpawn(quiet), nearest.id, 'quiet: the nearest to the fight')
  const hot = spawnDetails(s, open, (x, z) => (Math.hypot(x - open[0].x, z - open[0].z) > 1 ? { foes: 6, allies: 1 } : { foes: 0, allies: 3 }))
  for (const d of hot) if (d.id !== 'camp') assert.equal(d.tone, 'attack')
  assert.equal(suggestSpawn(hot), 'camp', 'every fort under attack: the camp')
  assert.equal(suggestSpawn([]), null)
}

console.log('assault tests passed')
