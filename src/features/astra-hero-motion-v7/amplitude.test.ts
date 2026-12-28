import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWalk } from '../../bases/hero/walk.ts'
import { BaseWalker, WALKER } from '../../bases/walker/walker.ts'
import stride from './register.ts'
import breath from '../hero-breathing-micro-motion/register.ts'
import polish from '../hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { ELEMENTS } from '../../game/elements.ts'
import type { FullGraph } from '../../game/motion-graph.ts'
import { MOVE_FEEL } from '../../game/move-feel.ts'

// Compare the final written bones after two seconds of settling. Pelvis ranges and foot separation in cm, stride in m,
// angles in degrees from vertical (elbow relative to the upper arm).
const degrees = 180 / Math.PI
const span = (a: number[]) => Math.max(...a) - Math.min(...a)
for (const name of ['fire', 'earth', 'water', 'air', 'stone'] as const) {
  const lib = fighter(name)
  for (const mode of ['city', 'duel', 'trial2', 'siege', 'assault']) {
    const city = mode === 'city'
    const element = name === 'stone' ? 'earth' : name
    const full = city ? WALKER.run : ELEMENTS[element].playerSpeed
    const speeds = {
      slow: .8, walk: 1.5, jog: city ? full : 4,
      // This isolated layer has no sprint plant correction. Keep its recorded
      // match paces here. The skinned flight tests cover the faster contacts.
      run: full * (city ? MOVE_FEEL.sprint : 1.32),
    }
    const jogCadence = new Map<number, number>()
    for (const [gait, speed] of Object.entries(city ? speeds : { ...speeds, full })) {
      let reference: number[] | undefined
      for (const fps of [60, 30]) {
        const dt = 1 / fps
        const sprint = gait === 'run'
        const h = new TestHero(lib, city)
        const scene = new THREE.Scene()
        const ctx = { mode, scene, camera: new THREE.PerspectiveCamera(),
          player: () => h.holder.position, element, hook: () => [] } as unknown as FeatureContext
        const clean = [stride, breath, polish].map(p => p.mount!(ctx))
        const walk = new CityWalk()
        const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
        if (city) {
          h.holder.name = 'base-hero-flame'
          const district = new THREE.Group()
          district.name = 'city'
          scene.add(h.holder, district)
        }
        const heights: number[] = [], lateral: number[] = []
        let swing = 0, flex = 0, pitch = 0, bank = 0, split = 0
        let rear = Infinity, front = -Infinity, opposition = 0
        const high = [0, 0]
        const behind = [Infinity, Infinity], ahead = [-Infinity, -Infinity]
        let leastFlex = Infinity
        const cycles: number[] = []
        let last = 0, slide = 0, contacts = 0
        const anchors = new Map<string, THREE.Vector3>()
        const legs = (h.drive.body.graph as FullGraph).legs
        const at = (bone: string) => h.at(bone, true)
        for (let i = 0; i < 5 * fps; i++) {
          if (city) {
            walker.update(dt, { moveX: 0, moveY: Math.min(1, speed / (WALKER.speed * WALKER.sprint)), sprint: true, lookX: 0, lookY: 0, wheel: 0, interact: false })
            h.holder.position.z = walker.state.z
            walker.locomotion(h.state)
          } else {
            h.holder.position.z += speed * dt
            h.state.speed = speed
            h.drive.wish(0, 1, sprint)
          }
          ctx.camera.position.z = h.holder.position.z - 4
          h.holder.updateMatrixWorld(true)
          h.drive.follow(h.holder.matrixWorld.elements, dt)
          h.drive.update(dt, h.state)
          if (city) walk.update(dt, h.drive.body, h.state)
          if (i < 2 * fps) continue
          h.holder.updateMatrixWorld(true)
          const hip = at('pelvis')
          heights.push(hip.y)
          lateral.push(hip.x)
          const trunk = at('neck_01').sub(hip)
          pitch = Math.max(pitch, Math.abs(Math.atan2(trunk.z, trunk.y)) * degrees)
          bank = Math.max(bank, Math.abs(Math.atan2(trunk.x, trunk.y)) * degrees)
          // Distance travelled between successive advances of the same knee.
          const lead = at('calf_r').z - at('calf_l').z
          if (i > 2 * fps && last <= 0 && lead > 0) cycles.push(h.holder.position.z - speed * dt * lead / (lead - last))
          last = lead
          split = Math.max(split, Math.abs(at('foot_l').z - at('foot_r').z))
          for (const side of ['l', 'r']) {
            const ball = h.at('ball_' + side)
            if (legs.stands(side === 'l' ? 0 : 1) && ball.y < lib.rest.ball + .03) {
              const start = anchors.get(side)
              if (start) {
                contacts++
                slide = Math.max(slide, Math.hypot(ball.x - start.x, ball.z - start.z))
              } else anchors.set(side, ball)
            } else anchors.delete(side)
            const upper = at('lowerarm_' + side).sub(at('upperarm_' + side))
            const fore = at('hand_' + side).sub(at('lowerarm_' + side))
            const angle = Math.atan2(upper.z, -upper.y) * degrees
            const index = side === 'l' ? 0 : 1
            const hand = at('hand_' + side)
            const wrist = hand.z - hip.z
            if (wrist > .2) high[index] = Math.max(high[index], hand.y - hip.y)
            behind[index] = Math.min(behind[index], wrist)
            ahead[index] = Math.max(ahead[index], wrist)
            const angleAtElbow = upper.angleTo(fore) * degrees
            leastFlex = Math.min(leastFlex, angleAtElbow)
            swing = Math.max(swing, Math.abs(angle))
            if (side === 'l') {
              rear = Math.min(rear, angle)
              front = Math.max(front, angle)
              opposition += lead * angle
            }
            flex = Math.max(flex, angleAtElbow)
          }
        }
        for (const off of clean.reverse()) off?.()
        const bob = span(heights), sway = span(lateral)
        const strideLength = (cycles[cycles.length - 1] - cycles[0]) / (cycles.length - 1)
        const msg = [name, mode, gait, fps, h.state.speed, swing, flex, pitch, bank, bob * 100, sway * 100,
          split * 100, strideLength, slide * 100, contacts, front - rear, opposition, ...behind, ...ahead, ...high, leastFlex]
          .map(x => typeof x === 'number' ? x.toFixed(2) : x).join(' ')
        if (name === 'fire') console.log(msg)
        const metrics = [swing, flex, pitch, bank, bob * 100, sway * 100, speed / strideLength]
        // Degrees, cm and cycles/s. Compare equal durations, including interpolated knee crossings.
        const tolerance = [speed >= 3 ? 2 : 1, 1, .3, .3, .95, .3, .02]
        if (reference) {
          for (const [i, value] of reference.entries()) assert.ok(Math.abs(value - metrics[i]) < tolerance[i], msg)
        }
        // A frozen arm angled back can still pass a peak-angle check.
        assert.ok(front - rear > (gait === 'slow' || gait === 'walk' ? 12 : 25) && opposition > 0, msg)
        assert.ok(contacts >= 10 && slide < .02, msg)
        const cadence = speed / strideLength
        if (gait === 'slow') assert.ok(cadence < .8, msg)
        if (gait === 'walk') assert.ok(cadence < 1.1, msg)
        // Full-stride cadence after the artificial jog/sprint turnover boost was reverted: a jog covers
        // about 1.27-1.52 cycles/s and a sprint stays above its jog, but a longer stride no longer turns over at 1.65+.
        if (gait === 'jog') {
          assert.ok(cadence > 1.2 && cadence < 1.6, msg)
          jogCadence.set(fps, cadence)
        }
        if (sprint) assert.ok(cadence > 1.45 && cadence > jogCadence.get(fps)! + .03, msg)
        reference = metrics
        const slow = gait === 'slow'
        const walkOnly = slow || gait === 'walk'
        // Both modes use a hanging pendulum at a walk and compact elbows at speed.
        if (walkOnly) assert.ok(swing > 9 && swing < 20 && flex < 35 && front - rear < 19 && Math.min(...ahead) > .04, msg)
        else {
          // A folded arm can swing in opposition while both hands stay in front.
          const fast = speed > 5
          assert.ok(Math.max(...behind) < -.12 && Math.min(...ahead) > .32, msg)
          assert.ok(Math.min(...high) > (fast ? .29 : .22), msg)
          assert.ok(front - rear > (fast ? 105 : 88) && swing < (fast ? 96 : 81) && leastFlex > 70 && flex < 92, msg)
          assert.ok(pitch > (fast ? 19 : 6) && pitch < (fast ? 24 : 9), msg)
        }
        assert.ok((!walkOnly || pitch < 3.5) && bank < (walkOnly ? 1.5 : 4.2), msg)
        assert.ok(bob > .005 && bob < (walkOnly ? .04 : city ? .065 : .058), msg)
        assert.ok(sway < (slow || (city && walkOnly) ? .06 : walkOnly ? .05 : sprint ? (city ? .02 : .017) : city ? .045 : .037), msg)
        assert.ok(cycles.length >= 2 && cadence > (slow ? .6 : .85) && cadence < 2.4 && Math.abs(h.state.speed - speed) < .01, msg)
      }
    }
  }
}
