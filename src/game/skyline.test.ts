import assert from 'node:assert/strict'
import { FAR_RIDGES, ridgeHeight, ridgeShape } from './skyline.ts'

for (let l = 0; l < FAR_RIDGES.length; l++) {
  const L = FAR_RIDGES[l]
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < 720; i++) {
    const h = ridgeHeight(l, (i / 720) * Math.PI * 2)
    lo = Math.min(lo, h)
    hi = Math.max(hi, h)
  }
  assert.ok(lo >= L.lo - 1e-9 && hi <= L.hi + 1e-9, `layer ${l} in range`)
  assert.ok(hi - lo > (L.hi - L.lo) * 0.5, `layer ${l} has real peaks`)
  // meets itself all the way round
  assert.ok(Math.abs(ridgeShape(L.seed, 0) - ridgeShape(L.seed, Math.PI * 2)) < 1e-9)
}
// farther layers stand taller, so each shows over the one in front from the middle of the field
for (let i = 0; i < 360; i += 7) {
  const a = (i * Math.PI) / 180
  const elev = (l: number) => Math.atan2(ridgeHeight(l, a), FAR_RIDGES[l].r)
  assert.ok(FAR_RIDGES.every((L, l) => l === 0 || L.r > FAR_RIDGES[l - 1].r))
  assert.ok(Math.max(elev(1), elev(2)) > elev(0) * 0.8, `back layers show at ${i}`)
}
console.log('skyline tests passed')
import { TREELINE, treeTip } from './skyline.ts'
// tree tips: within 0..tall, pointed (zero between crowns), and many along the ridge
let zeros = 0
for (let i = 0; i < 4000; i++) {
  const t = treeTip((i / 4000) * Math.PI * 2, 330)
  assert.ok(t >= 0 && t <= TREELINE.tall)
  if (t < 0.3) zeros++
}
assert.ok(zeros > 50, 'gaps between crowns')
console.log('treeline tests passed')
