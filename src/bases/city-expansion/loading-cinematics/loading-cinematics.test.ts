import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { BODY, JOINT, fighterAt, framing } from './choreography.ts'
import { CINEMATIC_SCENES, momentAt, stageFor } from './cinematicScenes.ts'
import { fragmentFor } from './cinematicShaders.ts'
import { CITY_TIPS, FACTION_TIPS, WALL_TIPS, tipsFor } from './cinematicTips.ts'
import { GLIDE, glide, nextShare } from './progressBarEpic.ts'

const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by

for (const id of FACTION_IDS) {
  const scene = CINEMATIC_SCENES[id]
  assert.equal(scene.faction, id)
  assert.ok(scene.foe !== id, 'somebody else to fight')

  // the beats come in the order the story is told in
  const b = scene.beats
  const order = [0, b.foeLoose, b.foeHit, b.gather, b.loose, b.hit, b.rest, b.loop]
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], `${id}: beat ${i}`)
  assert.ok(near(momentAt(scene, b.hit).head, 1, 1e-9))
  assert.ok(momentAt(scene, b.hit + 0.05).hit > 0.8 && momentAt(scene, b.loose - 0.5).hit < 0.05)
  assert.ok(momentAt(scene, b.foeHit).ward > 0.95, `${id}: the ward is up when the blow arrives`)

  // the loop closes, and nothing jumps
  for (const k of ['foePower', 'ward', 'gather', 'power', 'hit'] as const) assert.ok(near(momentAt(scene, b.loop - 1e-4)[k], momentAt(scene, 0)[k], 0.01), `${id}: ${k} at the seam`)
  for (const who of ['hero', 'foe'] as const) {
    let last = fighterAt(scene, who, 0, 0.7)
    for (let t = 1 / 60; t < b.loop * 2; t += 1 / 60) {
      const now = fighterAt(scene, who, t, 0.7)
      assert.ok(now.every(Number.isFinite), `${id} ${who} at ${t}`)
      const moved = Math.max(...now.map((v, i) => Math.abs(v - last[i])))
      assert.ok(moved < 0.075, `${id} ${who} jumps ${moved.toFixed(3)} at ${t.toFixed(2)}`)
      last = now
      const at = (j: number) => [now[j * 2], now[j * 2 + 1]]
      const far = (i: number, j: number) => Math.hypot(at(i)[0] - at(j)[0], at(i)[1] - at(j)[1]) / BODY.height
      assert.ok(far(JOINT.elbowA, JOINT.handA) <= BODY.arm + 0.001 && far(JOINT.kneeA, JOINT.footA) <= BODY.leg + 0.03, 'limbs keep their length')
    }
  }

  // everybody in the picture, wide or upright
  for (const [w, h] of [[1280, 800], [2560, 1080], [844, 390], [667, 375], [390, 844], [320, 568], [820, 1180]]) {
    const f = framing(w, h)
    for (const who of ['hero', 'foe'] as const)
      for (let t = 0; t < b.loop; t += 0.1) {
        const p = fighterAt(scene, who, t, f.spread)
        for (const j of [JOINT.head, JOINT.handA, JOINT.footA, JOINT.footB]) {
          assert.ok(Math.abs(p[j * 2]) < f.aspect * f.zoom, `${id} ${who} off the side of ${w}x${h} at ${t.toFixed(1)}`)
          const y = (p[j * 2 + 1] - f.y) / f.zoom
          assert.ok(y < 0.98 && y > -0.35, `${id} ${who} out of ${w}x${h} at ${t.toFixed(1)}`)
        }
      }
  }

  // the lines
  assert.equal(scene.stages[0][0], 0)
  assert.equal(scene.stages[scene.stages.length - 1][0], 1)
  for (let i = 1; i < scene.stages.length; i++) assert.ok(scene.stages[i][0] > scene.stages[i - 1][0])
  assert.equal(stageFor(scene, 0), scene.stages[0][1])
  assert.equal(stageFor(scene, 0.999), scene.stages[scene.stages.length - 2][1])
  assert.equal(stageFor(scene, 1), scene.stages[scene.stages.length - 1][1])

  // tips: the city and the walls by turns, the faction's own early, only what these hands can do, none twice
  for (const touch of [false, true])
    for (const roll of [0, 0.3, 0.5, 0.99, 1]) {
      const tips = tipsFor(id, touch, roll)
      assert.equal(new Set(tips.map((t) => t.text)).size, tips.length)
      assert.notEqual(tips[0].topic, tips[1].topic)
      assert.ok(tips.slice(0, 4).some((t) => FACTION_TIPS[id].includes(t)))
      assert.ok(tips.every((t) => t.hands !== (touch ? 'keys' : 'touch')))
      assert.ok(tips.every((t) => t.text.length <= 110), 'fits on a phone')
    }

  assert.ok(fragmentFor(id).startsWith('#version 300 es'), 'the version has to be the first line')
}
assert.equal(new Set(FACTION_IDS.map((f) => CINEMATIC_SCENES[f].title)).size, 4)

// the bar
assert.equal(nextShare(0.5, 0.3), 0.5)
assert.equal(nextShare(0.5, 7), 1)
assert.equal(nextShare(0.5, NaN), 0.5)
assert.equal(glide(0.2, 0.8, 0), 0.2)
assert.equal(glide(0.2, 0.8, GLIDE), 0.8)
assert.ok(glide(0.2, 0.8, GLIDE / 2) > 0.5)

// our own words only
const banned = new RegExp(['ava' + 'tar', 'ben' + 'ding', 'ben' + 'der'].join('|'), 'i')
const words = [...FACTION_IDS.flatMap((f) => [CINEMATIC_SCENES[f].title, ...CINEMATIC_SCENES[f].stages.map((s) => s[1]), ...FACTION_TIPS[f].map((t) => t.text)]), ...CITY_TIPS.map((t) => t.text), ...WALL_TIPS.map((t) => t.text)]
for (const w of words) assert.ok(!banned.test(w), w)

console.log('loading-cinematics: ok')
