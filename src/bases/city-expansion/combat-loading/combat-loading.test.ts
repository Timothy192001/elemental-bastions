import assert from 'node:assert/strict'
import { framing } from './combatLoadingScene.ts'
import { FIGHT, PARTS_N, WARRIORS, fightAt, figureAt, placeOf, twoBone, type V3 } from './choreography.ts'
import { fortressMesh, noisePixels, splinterMesh, splinters, warriorMesh } from './sceneGeometry.ts'
import { STAGES, TIPS, nextShare, stageFor, tipAt } from './tips.ts'
import { canCarve, carve, faceColor } from './titleLockup.ts'

const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

// the bar: never backwards, never past the ends, nonsense ignored
assert.equal(nextShare(0.4, 0.2), 0.4)
assert.equal(nextShare(0.4, 7), 1)
assert.equal(nextShare(0.4, NaN), 0.4)
assert.equal(nextShare(0, -1), 0)
assert.equal(stageFor(0), STAGES[0][1])
assert.equal(stageFor(0.31), 'Laying the streets')
assert.equal(stageFor(1), 'The city stands')
STAGES.forEach(([from], i) => assert.ok(i === 0 || from > STAGES[i - 1][0], 'stages in order'))

// every tip comes round once, whatever it starts with, and fits two lines on a phone
for (const start of [0, 0.5, 0.999]) assert.equal(new Set(TIPS.map((_, i) => tipAt(TIPS, start, i))).size, TIPS.length)
assert.equal(tipAt([], 0.5, 3), '')
for (const t of TIPS) assert.ok(t.length <= 90, t)

// the fight closes on itself: nobody and nothing jumps, at the seam or anywhere else
for (const who of WARRIORS) {
  for (let t = 0; t < FIGHT.loop * 2; t += 1 / 60) {
    const a = figureAt(who, t)
    const b = figureAt(who, t + 1 / 60)
    for (const v of a.points) assert.ok(Number.isFinite(v))
    for (let i = 0; i < PARTS_N * 3; i++) {
      const d = far(a.points.subarray(i * 4), b.points.subarray(i * 4))
      assert.ok(d < 0.2, `${who} part ${i / 3} jumps ${d.toFixed(2)} m at ${t.toFixed(2)}`)
    }
  }
}
// (the bob in the air is the only thing that does not repeat, and nobody is in the air at the seam)
for (const who of WARRIORS) assert.ok(far(placeOf(who, 0.01), placeOf(who, FIGHT.loop - 0.01)) < 0.02, who)

// both leapers are off the ground when the elements meet, and the two on the wall never leave it
assert.ok(placeOf('flame', FIGHT.clash)[1] > 1.8 && placeOf('tide', FIGHT.clash)[1] > 1.8)
for (let t = 0; t < FIGHT.loop; t += 0.1) assert.ok(placeOf('stone', t)[1] < 0.05 && placeOf('gale', t)[1] < 0.05)
// nobody lands in the breach, also when an upright screen draws them together
for (let t = 0; t < FIGHT.loop; t += 0.05)
  for (const spread of [1, framing(390, 844).spread])
    for (const who of WARRIORS) {
      const p = placeOf(who, t, spread)
      if (p[1] < 0.05) assert.ok(Math.abs(p[0]) > 2, `${who} stands over the breach at ${t.toFixed(2)}`)
    }

// what the elements do, and when
assert.equal(fightAt(1).hit, 0)
assert.ok(fightAt(FIGHT.clash + 0.05).hit > 1)
assert.ok(fightAt(FIGHT.burst + 0.05).shock === 1)
assert.ok(fightAt(4).erupt > 0.99 && fightAt(1).erupt < 0.01)
assert.ok(fightAt(6.3).gale.power > 0.99 && fightAt(3).gale.power === 0)
// the first clash comes within a second of the screen opening
assert.ok(FIGHT.clash - FIGHT.open < 1)
// flashes: lightning strikes twice a loop, far under three a second
let strikes = 0
for (let t = 0, was = 0; t < FIGHT.loop; t += 0.02) {
  const b = fightAt(t).bolt
  if (b > 0.3 && was <= 0.3) strikes++
  was = b
}
assert.ok(strikes <= 3, `${strikes} flashes`)

// limbs keep their length and pull a far target in
const arm = twoBone([0, 0, 0], [5, 0, 0], 0.3, 0.29, [0, -1, 0])
assert.ok(Math.abs(far(arm.mid, [0, 0, 0]) - 0.3) < 1e-6 && Math.abs(far(arm.mid, arm.end) - 0.29) < 1e-6)

// shapes: all numbers good, every corner there is, small enough for 16-bit lists
for (const [name, m] of Object.entries({ warrior: warriorMesh(), fortress: fortressMesh(), splinter: splinterMesh() })) {
  const stride = m.sizes.reduce((a, b) => a + b, 0)
  const count = m.data.length / stride
  assert.ok(Number.isInteger(count) && count < 65536, name)
  assert.ok(m.data.every(Number.isFinite), name)
  assert.ok(m.index.every((i) => i < count), name)
}
assert.deepEqual(Array.from(splinters(1)), Array.from(splinters(1)))
assert.equal(splinters(0.7).length % 12, 0)
const noise = noisePixels(32)
assert.equal(noise.length, 32 * 32 * 4)
assert.ok(Math.max(...noise) === 255 && Math.min(...noise) === 0)

// framing: everybody in the picture, wide or upright
for (const [w, h] of [[1280, 800], [1920, 1080], [2560, 1080], [844, 390], [390, 844], [360, 640], [820, 1180], [1180, 820]]) {
  const f = framing(w, h)
  const half = f.back * f.tan
  for (const who of WARRIORS)
    for (let t = 0; t < FIGHT.loop; t += 0.25) {
      const p: V3 = placeOf(who, t, f.spread)
      const deep = f.back / (f.back - p[2])
      assert.ok(Math.abs(p[0]) * deep < half * f.aspect, `${who} is off a ${w}x${h} screen`)
      assert.ok(p[1] + 1.7 < 2.15 + half * (1 - f.up), `${who} is over the top of a ${w}x${h} screen`)
    }
}

// the title
assert.ok(canCarve('ELEMENTAL') && canCarve('BASES') && !canCarve('XYZ'))
assert.throws(() => carve('Q'))
for (const word of ['ELEMENTAL', 'BASES']) {
  const c = carve(word)
  assert.ok(!/NaN|undefined|Infinity/.test(c.svg + c.shape))
  assert.ok(c.width > 100)
}
const bright = (c: string) => parseInt(c.slice(1, 3), 16)
assert.ok(bright(faceColor([0, -1])) > bright(faceColor([0, 1])), 'lit from above')

// our own words only
const banned = new RegExp(['ava' + 'tar', 'ben' + 'ding', 'ben' + 'der'].join('|'), 'i')
for (const text of [...TIPS, ...STAGES.map(([, line]) => line)]) assert.ok(!banned.test(text), text)

console.log('combat-loading: ok')
