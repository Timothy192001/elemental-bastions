import assert from 'node:assert/strict'
import * as THREE from 'three'
import motion from '../../features/astra-hero-motion-v7/register.ts'
import breathing from '../../features/hero-breathing-micro-motion/register.ts'
import polish from '../../features/hero-locomotion-polish/register.ts'
import telegraph from '../../features/hero-combat-telegraph-poses/register.ts'
import { TestHero, fighter } from '../../features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../../features/types.ts'
import { MOVE_FEEL } from '../../game/move-feel.ts'
import { CityWalk } from './walk.ts'

// Local joint positions for the shared stride, seed 7, after two seconds at each successive speed.
// Jog and sprint are the restored full-stride phases (longer ground per cycle, higher toe lift), not the faster turnover.
const joints = ['lowerarm_l', 'hand_l', 'neck_01', 'calf_r', 'ball_r']
const trial = [
  [0.294651, 1.199046, -0.008089, 0.326423, 0.961995, 0.049601, -0.019986, 1.514440, 0.039060, -0.130336, 0.535855, 0.066069, -0.114578, 0.015352, 0.095835],
  [0.289837, 1.193656, -0.132400, 0.329565, 1.027241, 0.044402, -0.015947, 1.448746, 0.086517, -0.137004, 0.467274, 0.057152, -0.106684, 0.015698, -0.075056],
  [0.292139, 1.377526, -0.133613, 0.312817, 1.134218, -0.163691, 0.028696, 1.451095, 0.234748, -0.143420, 0.512157, -0.124349, -0.092765, 0.056995, -0.529115],
]
// Below the old wish cutoff both feet must take turns carrying weight.
for (const calm of [true, false]) {
  const hero = new TestHero(fighter('stone'), calm)
  for (const side of ['l', 'r']) {
    let planted = 0
    let lifted = 0
    let last = NaN
    let rear = Infinity
    let front = -Infinity
    for (let i = 0; i < 240; i++) {
      hero.frame(0.1)
      if (i < 45) continue
      assert.equal(hero.drive.body.graph.state, 'loco')
      const toe = hero.at('ball_' + side)
      if (toe.y < 0.03 && Math.abs(toe.z - last) < 0.001) planted++
      if (toe.y > 0.06) lifted++
      last = toe.z
      const hand = hero.at('hand_' + side, true).z
      rear = Math.min(rear, hand)
      front = Math.max(front, hand)
    }
    assert.ok(planted > 45 && lifted > 15 && front - rear > 0.15, 'slow step and arm swing')
  }
}

const scene = new THREE.Scene()
const district = new THREE.Group()
district.name = 'city'
scene.add(district)
const ctx = { scene, element: 'fire', mode: 'city', phase: 'menu', player: () => null, hook: () => [] } as unknown as FeatureContext
for (const name of ['fire', 'stone', 'earth', 'air', 'water']) {
  const lib = fighter(name)
  const bare = new TestHero(lib, true)
  const hero = new TestHero(lib, true)
  hero.holder.name = 'base-hero-flame'
  scene.add(hero.holder)
  const walk = new CityWalk()
  const expected: number[][] = []
  // Replay the recorded sprint at 5.148 m/s, then compare the new full sprint too.
  const speeds = [0.35, 1, 1.32, MOVE_FEEL.sprint]
  for (const speed of speeds) {
    for (let i = 0; i < 120; i++) {
      bare.frame(speed > 1 ? speed / MOVE_FEEL.sprint : speed, 0, speed > 1)
      expected.push(bare.turns())
    }
  }
  const off = [motion, breathing, telegraph, polish].map(p => p.mount?.(ctx))
  try {
    for (const [step, speed] of speeds.entries()) {
      for (let i = 0; i < 120; i++) {
        hero.frame(speed > 1 ? speed / MOVE_FEEL.sprint : speed, 0, speed > 1)
        assert.equal(walk.update(1 / 60, hero.drive.body, hero.state), false)
        assert.equal(polish.layerOf(hero.drive), undefined)
        assert.deepEqual(hero.turns(), expected[step * 120 + i], name + ' stride ' + step + ' frame ' + i)
      }
      if (name === 'fire' && step < trial.length) {
        const actual = joints.flatMap(n => hero.at(n, true).toArray())
        actual.forEach((x, i) => assert.ok(Math.abs(x - trial[step][i]) < 1e-5, joints[Math.floor(i / 3)] + ' at ' + speed))
      }
    }
  } finally {
    for (const dispose of off.reverse()) dispose?.()
    scene.remove(hero.holder)
  }
}
console.log('Base walk, jog and sprint match the shared graph')
