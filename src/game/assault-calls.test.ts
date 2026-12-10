import assert from 'node:assert/strict'
import {
  CALLS_AT, FLYOVER, assaultMood, flyoverAt, flyoverDone, flyoverPath, flyoverShare, lineCall, lineKind, newAssaultCalls,
  throneCall, ticketCall, wantsFlyover, flyoverTime,
} from './assault-calls.ts'
import { ROAD_LINES } from './outposts.ts'
import { FORT_LINES, fortressFeatures } from './fortress.ts'

const fs = fortressFeatures({ seed: 11 })

// the flyover: camp to keep, south to north, smooth and in time
{
  const path = flyoverPath(fs)
  assert.ok(path.length >= 4, 'camp, the lines, the gate, the keep')
  const camp = fs.find((f) => f.k === 'camp')!
  const keep = fs.find((f) => f.k === 'keep')!
  if (camp.k !== 'camp' || keep.k !== 'keep') throw new Error('features')
  const start = flyoverAt(path, 0)
  const end = flyoverAt(path, FLYOVER.time)
  assert.ok(Math.hypot(start.pos.x - camp.x, start.pos.z - camp.z) < 50, 'starts over the camp')
  assert.ok(Math.abs(end.look.x - keep.x) < 1 && Math.abs(end.look.z - keep.z) < 1, 'ends looking at the keep')
  for (let i = 1; i < path.length; i++) assert.ok(path[i].pos.z > path[i - 1].pos.z, 'keys go north')
  // no jumps: the camera moves a bounded distance each 1/30 s, and it starts and ends slowly
  let last = start.pos
  let fastest = 0
  for (let t = 1 / 30; t <= FLYOVER.time; t += 1 / 30) {
    const p = flyoverAt(path, t).pos
    fastest = Math.max(fastest, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z))
    last = p
    assert.ok(p.y > 8, 'stays above the ground and walls')
  }
  assert.ok(fastest < 6, `smooth (${fastest.toFixed(2)} m a frame)`)
  assert.ok(flyoverShare(0.1) < 0.1 / FLYOVER.time, 'eases in')
  assert.equal(flyoverShare(0), 0)
  assert.ok(Math.abs(flyoverShare(FLYOVER.time) - 1) < 1e-9)
  for (let t = 0; t < FLYOVER.time; t += 0.1) assert.ok(flyoverShare(t + 0.1) >= flyoverShare(t), 'never goes back')
  assert.ok(flyoverDone(FLYOVER.time) && !flyoverDone(FLYOVER.time - 0.01))
  assert.equal(wantsFlyover(false, false, path), true)
  assert.equal(wantsFlyover(true, false, path), false, 'never with Reduce Motion')
  assert.equal(wantsFlyover(false, true, path), false, 'once a match')
  assert.equal(wantsFlyover(false, false, path.slice(0, 1)), false, 'nowhere to go')
  assert.equal(flyoverPath([]).length, 0)
}

// the announcer: each line by its zones
{
  const kinds = FORT_LINES.map((l) => lineKind(l.zones))
  assert.deepEqual(kinds, ['other', 'forts', 'redoubt', 'gate', 'bailey', 'throne'])
  assert.equal(lineCall(FORT_LINES[1], FORT_LINES[2]), 'The watch forts have fallen. On to the redoubt!')
  assert.equal(lineCall(FORT_LINES[2], FORT_LINES[3]), 'The redoubt is ours. To the walls!')
  assert.equal(lineCall(FORT_LINES[3], FORT_LINES[4]), 'We are through the gate! Into the bailey!')
  assert.equal(lineCall(FORT_LINES[4], FORT_LINES[5]), 'The bailey is ours. Up to the keep. Break the Throne!')
  assert.equal(lineCall(FORT_LINES[5], null), 'The Hollow Throne is broken!')
  // a line this file does not know (the Long Road) still reads well
  assert.equal(lineCall({ name: 'The Long Road', zones: ['road-1'] }, FORT_LINES[1]), 'The Long Road taken. Take the watch forts!')
  assert.equal(lineCall(FORT_LINES[2], { name: 'The Toll Bridge', zones: ['bridge'] }), 'The redoubt is ours. On to the Toll Bridge!')
}

// the Long Road (10.16): its bases have their own calls, the flyover goes up the road and takes longer
{
  const kinds = ROAD_LINES.map((l) => lineKind(l.zones))
  assert.deepEqual(kinds, ['other', 'border', 'ford', 'hills', 'village', 'vanguard'])
  assert.equal(lineCall(ROAD_LINES[1], ROAD_LINES[2]), 'The border tower is ours. Across the ford!')
  assert.equal(lineCall(ROAD_LINES[3], ROAD_LINES[4]), 'Both hill forts have fallen. Into the village!')
  assert.equal(lineCall(ROAD_LINES[5], FORT_LINES[1]), 'Their vanguard is broken. Take the watch forts!')
  const rfs = fortressFeatures({ seed: 11, road: true })
  const path = flyoverPath(rfs)
  for (let i = 1; i < path.length; i++) assert.ok(path[i].pos.z > path[i - 1].pos.z, 'road keys go north')
  const time = flyoverTime(path)
  assert.ok(time > FLYOVER.time && time <= FLYOVER.maxTime, `longer up the road (${time.toFixed(1)} s)`)
  assert.equal(flyoverTime(flyoverPath(fs)), FLYOVER.time, 'the citadel alone keeps its 8 s')
  let last = flyoverAt(path, 0, time).pos
  let fastest = 0
  for (let t = 1 / 30; t <= time; t += 1 / 30) {
    const p = flyoverAt(path, t, time).pos
    fastest = Math.max(fastest, Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z))
    last = p
  }
  assert.ok(fastest < 6, `smooth up the road (${fastest.toFixed(2)} m a frame)`)
  assert.ok(flyoverDone(time, time) && !flyoverDone(time - 0.01, time))
  assert.equal(assaultMood({ zones: ROAD_LINES[2].zones, fight: 0, threat: false, tickets: 1 }).state, 'march')
}

// tickets and the Throne: each call once, a big drop says only the lowest
{
  const c = newAssaultCalls()
  assert.equal(ticketCall(c, 0.8), null)
  assert.equal(ticketCall(c, 0.5), 'Half the war band is spent.')
  assert.equal(ticketCall(c, 0.45), null, 'once')
  assert.equal(ticketCall(c, 0.08), 'Last of the war band. Everything on the Throne!', 'a drop past two marks says the lowest')
  assert.equal(ticketCall(c, 0.2), null)
  assert.deepEqual([...c.tickets].sort(), [...CALLS_AT.tickets].sort())
  assert.equal(throneCall(c, 0.9), null)
  assert.equal(throneCall(c, 0.49), 'The Throne cracks!')
  assert.equal(throneCall(c, 0.19), 'One more push. The Throne is breaking!')
  assert.equal(throneCall(c, 0.1), null)
  assert.equal(throneCall(newAssaultCalls(), 0), null, 'a broken Throne has its own call')
}

// the music: the march outside, the walls, the final at the keep
{
  const zones = (i: number) => FORT_LINES[i].zones
  const m = (i: number, fight = 0, tickets = 1, threat = false) => assaultMood({ zones: zones(i), fight, threat, tickets })
  assert.equal(m(1).state, 'march')
  assert.equal(m(2, 1).state, 'march')
  assert.ok(m(1).tension >= 0.3, 'the march never goes quiet')
  assert.equal(m(3).state, 'walls')
  assert.equal(m(4).state, 'walls')
  assert.ok(m(3).tension >= 0.6)
  assert.equal(m(5).state, 'final')
  assert.ok(m(5).tension >= 0.8)
  assert.equal(m(2, 0, 0.1).state, 'losing', 'nearly out of tickets')
  assert.equal(m(5, 0, 0.1).state, 'final', 'but never at the Throne')
  assert.equal(m(1, 0, 1, true).tension, 0.85)
  assert.equal(assaultMood({ zones: ['road-1'], fight: 0, threat: false, tickets: 1 }).state, 'march', 'unknown lines march')
}

console.log('assault-calls tests passed')
