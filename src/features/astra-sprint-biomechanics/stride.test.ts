import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import type { FullGraph } from '../../game/motion-graph.ts'
import type { FeatureContext } from '../types.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import plugin from './register.ts'

const deg = 180 / Math.PI
const off = plugin.mount!({} as FeatureContext)
try {
  for (const name of ['fire', 'stone', 'air', 'water', 'earth']) {
    const lib = fighter(name)
    for (const calm of [true, false]) for (const fps of [30, 60]) for (const speed of [3.9, 4.6, 5.148]) {
      const h = new TestHero(lib, calm)
      const { holder, drive, state } = h
      const graph = drive.body.graph as FullGraph
      const dt = 1 / fps
      const head = holder.getObjectByName('Head')!
      const bind = head.getWorldQuaternion(new Quaternion()).invert()
      const msg = name + (calm ? ' Base ' : ' Match ') + fps + ' Hz at ' + speed
      const forward = [0, 0], back = [0, 0], knee = [-1, -1], toe = [0, 0], wrist = [0, 0]
      let low = Infinity, high = -Infinity, tilt = 0, locked = 0
      for (let frame = 0; frame < fps * 5; frame++) {
        // Feed measured travel directly so remapping the Base stick cannot change these speeds.
        holder.position.z += speed * dt
        holder.updateMatrixWorld(true)
        state.speed = speed
        drive.wish(0, 1, speed >= 4.6)
        drive.follow(holder.matrixWorld.elements, dt)
        drive.update(dt, state)
        if (frame < fps * 2) continue
        holder.updateMatrixWorld(true)
        const hip = h.at('pelvis', true)
        const neck = h.at('neck_01', true).sub(hip)
        const lean = Math.atan2(neck.z, neck.y) * deg
        if (speed >= 4.6) assert.ok(lean >= 15 && lean <= 22.5, msg + ' lean ' + lean)
        const gaze = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Quaternion()).multiply(bind))
        tilt = Math.max(tilt, Math.abs(Math.asin(gaze.y)) * deg)
        const y = h.at('Head', true).y
        low = Math.min(low, y)
        high = Math.max(high, y)
        for (const i of [0, 1] as const) {
          const side = i ? '_r' : '_l'
          const thigh = h.at('thigh' + side, true)
          const calf = h.at('calf' + side, true)
          const ball = h.at('ball' + side, true)
          const ankle = h.at('foot' + side, true)
          const angle = Math.atan2(calf.z - thigh.z, thigh.y - calf.y) * deg
          forward[i] = Math.max(forward[i], angle)
          // Count extension near toe-off only. A high rear kick could otherwise pass.
          if (ball.y < 0.2 && ankle.y > ball.y + 0.08) back[i] = Math.max(back[i], -angle)
          knee[i] = Math.max(knee[i], calf.y - hip.y)
          toe[i] = Math.max(toe[i], Math.min(ball.y, ankle.y) - lib.rest.ball)
          wrist[i] = Math.min(wrist[i], h.at('hand' + side, true).z - hip.z)
          assert.ok(ball.y > 0, msg + ' toe below floor')
          if (graph.legs.stands(i)) {
            // The solver saved these in figure space before the layer ran.
            const target = new Vector3().fromArray(graph.legs.balls, i * 3)
            assert.ok(ball.distanceTo(target) < 0.00001, msg + ' plant moved')
            locked++
          }
        }
      }
      assert.ok(locked > fps, msg + ' too few contacts')
      if (speed === 3.9) {
        assert.ok(Math.min(...toe) > (calm ? 0.24 : 0.32) && Math.max(...toe) < 0.4, msg + ' jog lift ' + toe)
        continue
      }
      assert.ok(Math.min(...forward) >= 70 && Math.min(...knee) > -0.12, msg + ' knee ' + knee + ' thigh ' + forward)
      assert.ok(Math.min(...back) >= 25, msg + ' extension ' + back)
      assert.ok(Math.max(...wrist) < -0.12, msg + ' rear wrist ' + wrist)
      assert.ok(tilt < 2 && high - low < 0.07, msg + ' gaze ' + tilt + ' bob ' + (high - low))
    }
  }
} finally {
  off?.()
}
console.log('Running stride passed on five rigs at 30 and 60 Hz')
