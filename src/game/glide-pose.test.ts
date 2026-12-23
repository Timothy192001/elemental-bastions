// Tests for glide-pose.ts (node --experimental-strip-types)
import assert from 'node:assert/strict'
import { GLIDE, GLIDE_BACK, GLIDE_BACK_WAYS, GLIDE_ENDS, GLIDE_LIMBS, glideBank, glideFlare, glideLimbs, glidePitch } from './glide-pose.ts'

const deg = (r: number) => (r * 180) / Math.PI

// flat on the wind, the chest still a little up into it: never past level, whatever the speed and the climb
for (let v = 0; v <= 14; v += 1) for (let vy = -6; vy <= 9; vy += 1) {
  const p = deg(glidePitch(v, vy))
  assert.ok(p > 50 && p < 88, `${v} m/s, ${vy}: ${p.toFixed(0)} deg`)
}
assert.ok(deg(glidePitch(13, -0.85)) > 78, 'at full speed nearly level')
assert.ok(glidePitch(13, 5) < glidePitch(13, 0), 'climbing lifts the chest')

// the limbs: unit vectors, arms out and swept back, legs behind with the knees a little bent
const l = new Float64Array(GLIDE_LIMBS.length * 3)
assert.equal(GLIDE_ENDS.length, GLIDE_LIMBS.length)
for (let t = 0; t < 3; t += 0.07) {
  glideLimbs(t, 0, l)
  for (let i = 0; i < GLIDE_LIMBS.length; i++) assert.ok(Math.abs(Math.hypot(l[i * 3], l[i * 3 + 1], l[i * 3 + 2]) - 1) < 1e-9)
  for (const [i, side] of [[0, 1], [2, -1]]) {
    assert.ok(l[i * 3] * side > 0.75, 'the arms reach out')
    assert.ok(l[i * 3 + 1] < -0.35, 'and are swept back')
  }
  for (const i of [4, 6]) {
    const knee = l[i * 3] * l[i * 3 + 3] + l[i * 3 + 1] * l[i * 3 + 4] + l[i * 3 + 2] * l[i * 3 + 5]
    assert.ok(deg(Math.acos(knee)) > 12 && deg(Math.acos(knee)) < 50, `a soft bend of the knee (${deg(Math.acos(knee)).toFixed(0)})`)
    assert.ok(l[i * 3 + 5] < l[i * 3 + 2], 'the heels go up, not down')
  }
}

// the back: a long line that lifts toward the head, never a stoop
for (let i = 0; i < GLIDE_BACK.length; i++) {
  const [x, y, z] = GLIDE_BACK_WAYS.slice(i * 3, i * 3 + 3)
  assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 2e-3)
  assert.ok(i === 0 || z < GLIDE_BACK_WAYS[i * 3 - 1], 'each joint a little higher than the last')
}

// into the turn, both ways alike, never far
assert.equal(glideBank(0, 13), 0)
assert.ok(glideBank(1.5, 13) > 0.1 && glideBank(1.5, 13) === -glideBank(-1.5, 13))
assert.equal(glideBank(20, 13), GLIDE.bankMax)
assert.ok(glideBank(1.5, 2) < glideBank(1.5, 10), 'less of it when slow')
// (rolled to the right the right hand goes down: out of the chest)
glideLimbs(0, GLIDE.bankMax, l)
const right = l[2 * 3 + 2]
glideLimbs(0, -GLIDE.bankMax, l)
assert.ok(right > l[2 * 3 + 2])

// upright again before the ground, smoothly, but not on the way up off it
assert.equal(glideFlare(3, -1), 1)
assert.equal(glideFlare(0, -1), 0)
assert.equal(glideFlare(0.5, 6), 1)
for (let h = 0; h < 2; h += 0.02) assert.ok(glideFlare(h + 0.02, -1) >= glideFlare(h, -1) && glideFlare(h + 0.02, -1) - glideFlare(h, -1) < 0.04)

console.log('glide-pose tests passed')
