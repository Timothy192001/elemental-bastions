import assert from 'node:assert/strict'
import { BODY, landingDepth, landingTime, posture, runFacing, slopeLean, softCap } from './body-physics.ts'
import { mapList, useMap } from './maps.ts'
import { FOOT_GROUND, footGround, heightAt, surfaceAt } from './terrain.ts'

const close = (a: number | null, b: number, what: string): void => assert.ok(a !== null && Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-6, `${what}: ${a} for ${b}`)

// ---- which way a runner faces
close(runFacing(0, 6, 0, 6), 0, 'straight on')
close(runFacing(0, 6, 0, 0), 0, 'no wish: the way it slides')
assert.equal(runFacing(0.1, 0, 0, 0), null, 'standing with no wish it keeps its facing')
close(runFacing(0, 0.1, 5, 0), Math.PI / 2, 'off the mark it turns to the wish')
close(runFacing(0, 6, 0.0001, -6), Math.atan2(0.0001, -6), 'turning back it faces back at once')
const bend = runFacing(0, 6, 6, 0)!
assert.ok(bend > 0.3 && bend < Math.PI / 2, `in a bend a little ahead of the run (${bend})`)
// no jump anywhere on the way round
let was = 0
for (let a = 0; a < 3.1; a += 0.01) {
  const y = runFacing(0, 6, Math.sin(a) * 6, Math.cos(a) * 6)!
  assert.ok(y >= was - 1e-6 && y - was < 0.05, `even at ${a}`)
  was = y
}

// ---- lean
assert.ok(Math.abs(softCap(0.01, 0.2) - 0.01) < 1e-4 && softCap(9, 0.2) <= 0.2 && softCap(-9, 0.2) >= -0.2)
assert.ok(posture(5, 0) < 0 && posture(7, 1) > 0 && posture(0, 0) === 0, 'a jog sits up, a sprint lies into it')
assert.ok(slopeLean(0.4) > 0.05 && slopeLean(-0.4) < -0.04 && Math.abs(slopeLean(5)) <= BODY.slope.most)

// ---- landing
assert.ok(landingDepth(0) === BODY.land.least && landingDepth(30) === 1)
for (let v = 4; v < 15; v++) assert.ok(landingDepth(v + 1) > landingDepth(v) && landingTime(v + 1) > landingTime(v))

// ---- boots on the ground as it is drawn
for (const m of mapList()) {
  useMap(m.id)
  let far = 0
  let off = 0
  let n = 0
  for (let x = -60; x <= 60; x += 1.7)
    for (let z = -60; z <= 60; z += 1.7) {
      const h = heightAt(x, z)
      const d = surfaceAt(x, z) - h
      far = Math.max(far, Math.abs(footGround(x, z) - h))
      if (Math.abs(d) > FOOT_GROUND[0] || (m.fortress && d < 0)) continue
      n++
      off = Math.max(off, Math.abs(footGround(x, z) - surfaceAt(x, z)))
    }
  assert.ok(n > 500 && off < 1e-6, `${m.id}: on the drawn ground`)
  assert.ok(far <= FOOT_GROUND[0] + 0.005, `${m.id}: never further than a leg gives (${far})`)
}
console.log('body-physics tests passed')
