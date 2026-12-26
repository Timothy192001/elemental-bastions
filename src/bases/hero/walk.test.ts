import assert from 'node:assert/strict'
import * as THREE from 'three'
import motion from '../../features/astra-hero-motion-v7/register.ts'
import breathing from '../../features/hero-breathing-micro-motion/register.ts'
import polish from '../../features/hero-locomotion-polish/register.ts'
import telegraph from '../../features/hero-combat-telegraph-poses/register.ts'
import { TestHero, fighter } from '../../features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../../features/types.ts'
import { CityWalk } from './walk.ts'

// Local joint positions from 193be0ee, seed 7, after two seconds at each successive speed.
const joints = ['lowerarm_l', 'hand_l', 'neck_01', 'calf_r', 'ball_r']
const trial = [
  [0.287366, 1.194446, 0.011422, 0.321282, 1.016563, 0.17797, -0.020135, 1.514516, 0.03906, -0.13032, 0.536231, 0.068788, -0.114242, 0.015352, 0.100167],
  [0.295079, 1.246958, -0.224727, 0.326501, 1.01741, -0.141955, -0.004334, 1.497356, 0.024714, -0.116258, 0.565875, -0.22829, -0.105089, 0.031774, -0.480289],
  [0.312246, 1.206884, -0.136255, 0.351627, 1.03669, 0.036991, 0.023778, 1.489017, 0.070969, -0.150239, 0.499892, 0.076901, -0.089561, 0.073197, -0.374068],
]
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
console.log('Base walk, jog and sprint match Trial 2')
