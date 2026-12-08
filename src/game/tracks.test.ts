import assert from 'node:assert/strict'
import { TRACKS, makeTrackState, markAlpha, stepTracks, type Mark } from './tracks.ts'

// Walking 10 m in small steps leaves one print per stride, alternating sides of the path.
{
  const s = makeTrackState()
  const out: Mark[] = []
  stepTracks(s, 0, 0, true, false, out)
  for (let i = 1; i <= 200; i++) stepTracks(s, 0, i * 0.05, true, false, out)
  assert.equal(out.length, Math.floor(10 / TRACKS.stride))
  assert.ok(out.every((m) => m.kind === 'foot'))
  // walking along +z: prints sit either side of x = 0, alternating
  for (let i = 1; i < out.length; i++) assert.ok(Math.sign(out[i].x) === -Math.sign(out[i - 1].x), 'alternating boots')
  assert.ok(out.every((m) => Math.abs(Math.abs(m.x) - TRACKS.side) < 1e-9))
  assert.ok(out.every((m) => Math.abs(m.yaw) < 1e-9), 'pointing along the walk')
}

// Standing still, flying, or a teleport leave nothing.
{
  const s = makeTrackState()
  const out: Mark[] = []
  stepTracks(s, 5, 5, true, false, out)
  for (let i = 0; i < 50; i++) stepTracks(s, 5, 5, true, false, out)
  for (let i = 1; i <= 100; i++) stepTracks(s, 5 + i * 0.1, 5, false, false, out)
  stepTracks(s, 60, 60, true, false, out)
  assert.equal(out.length, 0)
}

// Skidding 3 m leaves drag streaks covering the path, not footprints.
{
  const s = makeTrackState()
  const out: Mark[] = []
  stepTracks(s, 0, 0, true, true, out)
  for (let i = 1; i <= 60; i++) stepTracks(s, i * 0.05, 0, true, true, out)
  assert.ok(out.length >= 5 && out.length <= 7, `drag count ${out.length}`)
  assert.ok(out.every((m) => m.kind === 'drag'))
  const covered = out.reduce((a, m) => a + m.len, 0)
  assert.ok(covered > 2.5 && covered <= 3.0001, `covered ${covered}`)
  assert.ok(out.every((m) => Math.abs(m.yaw - Math.PI / 2) < 1e-9))
}

// Marks show fully, then fade smoothly and are gone at 20 s.
assert.equal(markAlpha(0), 1)
assert.equal(markAlpha(TRACKS.fadeFrom), 1)
assert.equal(TRACKS.life, 20)
assert.equal(markAlpha(20), 0)
assert.equal(markAlpha(25), 0)
let prev = 1
for (let a = TRACKS.fadeFrom; a <= TRACKS.life; a += 0.25) {
  const v = markAlpha(a)
  assert.ok(v <= prev + 1e-12 && v >= 0)
  prev = v
}
console.log('tracks tests ok')
