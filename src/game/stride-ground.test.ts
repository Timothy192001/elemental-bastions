import assert from 'node:assert/strict'
import { fighter, TestHero } from '../features/hero-locomotion-polish/testing.ts'

const lib = fighter('fire')

// Drive by metres, independent of the stick mapping. A shorter cycle can have perfect
// locks while the runner takes too many steps, so measure both on the final skeleton.
function advance(hero: TestHero, speed: number, dt: number): void {
  const { holder, drive, state } = hero
  holder.position.z += speed * dt
  holder.updateMatrixWorld(true)
  state.speed = speed
  drive.wish(0, 1, speed >= 5)
  drive.follow(holder.matrixWorld.elements, dt)
  drive.update(dt, state)
  holder.updateMatrixWorld(true)
}

interface Sample { y: number; z: number }

function checkStance(foot: Sample[], step: number, limit: number, label: string): void {
  const low = Math.min(...foot.map(p => p.y)) + 0.015
  let contacts = 0
  let slip = 0
  let travel = 0
  for (let i = 0; i < foot.length;) {
    if (foot[i].y >= low) {
      i++
      continue
    }
    const start = i
    while (i < foot.length && foot[i].y < low) i++
    const n = i - start
    if (start === 0 || i === foot.length || n < 4) continue
    contacts++
    // Middle half of each complete contact. Absolute travel keeps opposite slips from cancelling.
    for (let j = start + Math.floor(n / 4) + 1; j <= start + Math.floor(3 * n / 4); j++) {
      slip += Math.abs(foot[j].z - foot[j - 1].z)
      travel += step
    }
  }
  assert.ok(contacts >= 3, label + ' only ' + contacts + ' full contacts')
  assert.ok(slip / travel <= limit, label + ' mid-stance slip ' + slip / travel)
}

for (const hz of [30, 60]) {
  const dt = 1 / hz
  // Keep moving across both clip blends and change modes mid-stride in each direction.
  const runner = new TestHero(lib, true)
  const clock = runner.drive.body.graph as unknown as { phase: number }
  for (let i = 0; i < hz; i++) advance(runner, 1.4, dt) // establish the initial footprint before testing transitions
  for (let i = 0; i < 6 * hz; i++) {
    const t = i * dt
    runner.state.calm = t < 2 || t >= 4
    const previous = clock.phase
    advance(runner, 1.4 + (5.148 - 1.4) * (1 - Math.abs(t / 3 - 1)), dt)
    const delta = (clock.phase - previous + 1) % 1
    assert.ok(delta > 0 && delta < 2 * dt, hz + ' Hz phase jump at ' + t)
  }

  for (const calm of [true, false]) {
    for (const [speed, base, match, limit] of [[1.4, 1.389, 1.479, 0.15], [3.9, 2.45, 2.9, 0.05], [5.148, 3.2, 3.4, 0.05]]) {
      const hero = new TestHero(lib, calm)
      const label = (calm ? 'Base' : 'Match') + ' ' + speed + ' m/s at ' + hz + ' Hz'
      for (let i = 0; i < 3 * hz; i++) advance(hero, speed, dt)
      const feet: Sample[][] = [[], []]
      const cycles: number[] = []
      let last = 0
      for (let i = 0; i < 6 * hz; i++) {
        advance(hero, speed, dt)
        // Interpolate successive leads of the same knee, one full cycle apart.
        const lead = hero.at('calf_r').z - hero.at('calf_l').z
        if (i && last <= 0 && lead > 0) cycles.push(hero.holder.position.z - speed * dt * lead / (lead - last))
        last = lead
        for (const side of ['l', 'r']) {
          const toe = hero.at('ball_' + side)
          feet[side === 'l' ? 0 : 1].push({ y: Math.min(toe.y, hero.at('foot_' + side).y), z: toe.z })
        }
      }
      assert.ok(cycles.length >= 4, label + ' too few strides')
      const stride = (cycles[cycles.length - 1] - cycles[0]) / (cycles.length - 1)
      const target = calm ? base : match
      if (speed === 1.4) assert.ok(Math.abs(stride - target) < 0.02, label + ' walk ' + stride)
      else assert.ok(stride >= target, label + ' metres per cycle ' + stride)
      checkStance(feet[0], speed * dt, limit, label + ' left')
      checkStance(feet[1], speed * dt, limit, label + ' right')
    }
  }
}
