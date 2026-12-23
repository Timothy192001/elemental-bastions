// Tests for wind-lines.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { WIND_LINES, coilPoint, gustPoint, lineAlpha, lineTaper, trimTrail, wingStrength, wingSwirl } from './wind-lines.ts'

const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

// brightness: fades in fast, holds while moving, fades out over its life, never past 0..1
assert.equal(lineAlpha(-1, 0.5, 0.3), 0)
assert.ok(lineAlpha(0.01, 0.5, 0.3) < 0.5, 'fades in')
assert.equal(lineAlpha(0.3, 0.5, 0.3), 1)
assert.ok(near(lineAlpha(0.65, 0.5, 0.3), 0.5), 'half way out')
assert.equal(lineAlpha(0.9, 0.5, 0.3), 0)

// taper: thin at the head and the tail, full just behind the head
assert.equal(lineTaper(0), 0)
assert.equal(lineTaper(1), 0)
assert.ok(lineTaper(0.2) > 0.8)

// a coil stays at its radius round the shot, across the way it flies
for (const [dx, dy, dz] of [[0, 0, 1], [1, 0, 0], [0.6, 0.0, 0.8], [0, 1, 0]]) {
  for (const t of [0, 0.13, 0.4]) {
    const [x, y, z] = coilPoint(10, 2, -4, dx, dy, dz, 0.7, 0.25, t)
    const ox = x - 10, oy = y - 2, oz = z + 4
    assert.ok(near(Math.hypot(ox, oy, oz), 0.7, 1e-9), 'on its radius')
    assert.ok(near(ox * dx + oy * dy + oz * dz, 0, 1e-9), 'across the travel')
  }
}
// and it turns round over time
{
  const a = coilPoint(0, 0, 0, 0, 0, 1, 1, 0, 0)
  const b = coilPoint(0, 0, 0, 0, 0, 1, 1, 0, 0.1)
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5, 'it spins')
}

// a gust sweeps out from near the middle to its reach, rising a little, the lines spread round
{
  const G = WIND_LINES.gust
  const p0 = gustPoint(0, 1, 0, 0, 6, 0)
  const p1 = gustPoint(0, 1, 0, 0, 6, G.time)
  assert.ok(near(Math.hypot(p0[0], p0[2]), G.r0), 'starts near the middle')
  assert.ok(near(Math.hypot(p1[0], p1[2]), G.reach), 'ends at its reach')
  assert.ok(p1[1] > 1.3, 'rises')
  const q = gustPoint(0, 1, 0, 3, 6, G.time)
  assert.ok(Math.hypot(p1[0] - q[0], p1[2] - q[2]) > G.reach, 'opposite lines end on opposite sides')
  assert.ok(Math.hypot(...gustPoint(0, 0, 0, 0, 6, G.time, 1.5).filter((_, i) => i !== 1)) > G.reach, 'a stronger gust reaches further')
}

assert.ok(WIND_LINES.max.low < WIND_LINES.max.medium && WIND_LINES.max.medium < WIND_LINES.max.high)

// a trail is cut to its length, the last piece shortened to fit; a short one is left alone
{
  const pts = [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0]
  trimTrail(pts, 2.5)
  assert.equal(pts.length, 12)
  assert.ok(near(pts[9], 2.5))
  const short = [0, 0, 0, 0, 1, 0]
  trimTrail(short, 2.5)
  assert.equal(short.length, 6)
}

// the glider's currents: always under the body, close by, the two of a pair mirrored and turning against each other
for (let i = 0; i < WIND_LINES.wing.swirls; i++) for (let t = 0; t < 2; t += 0.05) {
  const [x, y, z] = wingSwirl(10, 5, 20, 0, 1, i, t)
  assert.ok(y < 4.8 && y > 3.8, `under the body (${y})`)
  assert.ok(Math.abs(x - 10) < 1.2 && Math.abs(z - 20) < 1e-9, 'beside the line of flight, not ahead or behind')
}
const [lx, ly] = wingSwirl(0, 0, 0, 0, 1, 0, 0.3)
const [rx, ry] = wingSwirl(0, 0, 0, 0, 1, 1, 0.3)
assert.ok(Math.abs(lx + rx) < 1e-9 && ly === ry && lx > 0, 'left and right alike')
assert.ok(wingStrength(0) > 0 && wingStrength(0) < wingStrength(6) && wingStrength(6) < wingStrength(12) && wingStrength(30) <= 1)

console.log('wind-lines tests passed')
