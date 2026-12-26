import assert from 'node:assert/strict'
import * as THREE from 'three'
import motion from '../../features/astra-hero-motion-v7/register.ts'
import breathing from '../../features/hero-breathing-micro-motion/register.ts'
import polish from '../../features/hero-locomotion-polish/register.ts'
import telegraph from '../../features/hero-combat-telegraph-poses/register.ts'
import { TestHero, fighter } from '../../features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../../features/types.ts'
import { CityWalk } from './walk.ts'

// Local joint positions for the shared stride, seed 7, after two seconds at each successive speed.
const joints = ['lowerarm_l', 'hand_l', 'neck_01', 'calf_r', 'ball_r']
const trial = [
  [0.293018, 1.197597, -0.001562, 0.326567, 0.964637, 0.070097, -0.019986, 1.514440, 0.039060, -0.130336, 0.535855, 0.066069, -0.114578, 0.015352, 0.095835],
  [0.294485, 1.222986, -0.177475, 0.333879, 1.060067, 0.002626, -0.004334, 1.496671, 0.045228, -0.115856, 0.568955, -0.225614, -0.104298, 0.038570, -0.484993],
  [0.312221, 1.196336, -0.106262, 0.351899, 1.064275, 0.097494, 0.023778, 1.487787, 0.084167, -0.149802, 0.498721, 0.077347, -0.089561, 0.073496, -0.375064],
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
  const speeds = [0.35, 1, 2]
  for (const speed of speeds) {
    for (let i = 0; i < 120; i++) {
      bare.frame(Math.min(speed, 1), 0, speed > 1)
      expected.push(bare.turns())
    }
  }
  const off = [motion, breathing, telegraph, polish].map(p => p.mount?.(ctx))
  try {
    for (const [step, speed] of speeds.entries()) {
      for (let i = 0; i < 120; i++) {
        hero.frame(Math.min(speed, 1), 0, speed > 1)
        assert.equal(walk.update(1 / 60, hero.drive.body, hero.state), false)
        assert.equal(polish.layerOf(hero.drive), undefined)
        assert.deepEqual(hero.turns(), expected[step * 120 + i], name + ' stride ' + step + ' frame ' + i)
      }
      if (name === 'fire') {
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
