// Tests for arc-path.ts and element-glsl.ts's noise (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { ARC, arcPath, arcRandom, arcStrands, halvings, strikeLevel } from './arc-path.ts'
import { flowNoiseBytes } from './element-glsl.ts'

const near = (a: number, b: number, e = 1e-9): boolean => Math.abs(a - b) < e

// the same seed is the same stroke, another seed another one
{
  const a = arcStrands(5, 0, 1, 0, 9, 1.5, 3, 0.03, 4)
  const b = arcStrands(5, 0, 1, 0, 9, 1.5, 3, 0.03, 4)
  const c = arcStrands(6, 0, 1, 0, 9, 1.5, 3, 0.03, 4)
  assert.deepEqual(a, b)
  assert.ok(JSON.stringify(a) !== JSON.stringify(c))
}

// a stroke starts and ends where it is told, is crooked, and never wanders far off
for (const len of [0.3, 1, 5, 13, 24]) {
  for (let seed = 0; seed < 20; seed++) {
    const p = arcPath(arcRandom(seed), 1, 2, 3, 1 + len, 2, 3)
    const n = p.length / 3
    assert.equal(n, 2 ** halvings(len) + 1)
    assert.ok(near(p[0], 1) && near(p[1], 2) && near(p[2], 3))
    assert.ok(near(p[p.length - 3], 1 + len) && near(p[p.length - 2], 2) && near(p[p.length - 1], 3))
    let off = 0
    for (let i = 0; i < p.length; i += 3) off = Math.max(off, Math.hypot(p[i + 1] - 2, p[i + 2] - 3))
    assert.ok(off > 0, 'crooked')
    assert.ok(off < (Math.min(ARC.most, len * ARC.stray) * Math.SQRT2) / (1 - ARC.keep), `strays ${off} at ${len} m`)
  }
}

// branches start on the stroke, are thinner than it, and the whole never gets out of hand
let twigs = 0
for (let seed = 0; seed < 60; seed++) {
  const s = arcStrands(seed, 0, 13, 0, 0, 0, 0, 0.05, 6)
  assert.ok(s.length >= 4 && s.length <= 13, `${s.length} strands`)
  const on = new Set<string>()
  for (let i = 0; i < s[0].pts.length; i += 3) on.add(s[0].pts.slice(i, i + 3).join())
  let points = 0
  for (const b of s) {
    points += b.pts.length / 3
    assert.ok(b.pts.every(Number.isFinite))
    if (b.order === 1) assert.ok(on.has(b.pts.slice(0, 3).join()), 'a branch leaves the stroke itself')
    if (b.order > 0) assert.ok(b.w0 <= 0.05 * ARC.branch.thick + 1e-9 && b.w1 < b.w0)
    if (b.order === 2) twigs++
  }
  assert.ok(points < 500, `${points} points`)
}
assert.ok(twigs > 5, 'some branches branch again')
assert.equal(arcStrands(1, 0, 0, 0, 1, 0, 0, 0.02, 0).length, 1)

// a strike is full at once, dies away and is gone
assert.equal(strikeLevel(0, 3), 1)
assert.equal(strikeLevel(1, 3), 0)
assert.equal(strikeLevel(-0.1, 3), 0)
for (let u = 0; u < 1; u += 0.01) assert.ok(strikeLevel(u, 3) > 0 && strikeLevel(u, 3) <= 1)
assert.ok(strikeLevel(0.95, 3) < 0.2)

// the noise: every channel uses its whole range and tiles (its two edges are neighbours)
{
  const n = 64
  const b = flowNoiseBytes(n, 8)
  assert.equal(b.length, n * n * 4)
  for (let c = 0; c < 4; c++) {
    let lo = 255, hi = 0, seam = 0, inner = 0
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = b[(y * n + x) * 4 + c]
        lo = Math.min(lo, v)
        hi = Math.max(hi, v)
        const d = Math.abs(v - b[(y * n + ((x + 1) % n)) * 4 + c])
        if (x === n - 1) seam = Math.max(seam, d)
        else inner = Math.max(inner, d)
      }
    }
    assert.ok(lo === 0 && hi === 255, `channel ${c}: ${lo}..${hi}`)
    assert.ok(seam <= inner, `channel ${c} jumps ${seam} at its seam (${inner} elsewhere)`)
  }
}

console.log('arc-path tests passed')
