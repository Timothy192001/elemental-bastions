import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CityWalk } from '../../bases/hero/walk.ts'
import { BaseWalker, WALKER } from '../../bases/walker/walker.ts'
import stride from '../astra-hero-motion-v7/register.ts'
import breath from '../hero-breathing-micro-motion/register.ts'
import polish from '../hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../types.ts'
import { ELEMENTS } from '../../game/elements.ts'
import { MOVE_FEEL } from '../../game/move-feel.ts'

import plugin from './register.ts'

// Compare the final written bones after two seconds of settling. Pelvis ranges and foot separation in cm, stride in m,
// angles in degrees from vertical (elbow relative to the upper arm).
const degrees = 180 / Math.PI
const dt = 1 / 60
const span = (a: number[]) => Math.max(...a) - Math.min(...a)
for (const name of ['fire', 'earth', 'water', 'air', 'stone'] as const) {
  const lib = fighter(name)
  for (const mode of ['city', 'duel', 'siege', 'assault']) {
    const city = mode === 'city'
    for (const gait of ['walk', 'jog', 'run']) {
      const sprint = gait === 'run'
      const element = name === 'stone' ? 'earth' : name
      const runSpeed = city ? WALKER.speed * WALKER.sprint : ELEMENTS[element].playerSpeed * MOVE_FEEL.sprint
      const speed = sprint ? runSpeed : gait === 'walk' ? 1.5 : city ? WALKER.speed : 4
      const h = new TestHero(lib, city)
      const scene = new THREE.Scene()
      const ctx = { mode, scene, camera: new THREE.PerspectiveCamera(),
        player: () => h.holder.position, element, hook: () => [] } as unknown as FeatureContext
      const clean = [plugin, stride, breath, polish].map(p => p.mount!(ctx))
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
      const cycles: number[] = []
      let last = 0
      const at = (bone: string) => h.at(bone, true)
      for (let i = 0; i < 300; i++) {
        if (city) {
          walker.update(dt, { moveX: 0, moveY: Math.min(1, speed / WALKER.speed), sprint, lookX: 0, lookY: 0, wheel: 0, interact: false })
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
        if (i < 120) continue
        h.holder.updateMatrixWorld(true)
        const hip = at('pelvis')
        heights.push(hip.y)
        lateral.push(hip.x)
        const trunk = at('neck_01').sub(hip)
        pitch = Math.max(pitch, Math.abs(Math.atan2(trunk.z, trunk.y)) * degrees)
        bank = Math.max(bank, Math.abs(Math.atan2(trunk.x, trunk.y)) * degrees)
        // Distance travelled between successive advances of the same knee.
        const lead = at('calf_r').z - at('calf_l').z
        if (i > 120 && last <= 0 && lead > 0) cycles.push(h.holder.position.z - speed * dt * lead / (lead - last))
        last = lead
        split = Math.max(split, Math.abs(at('foot_l').z - at('foot_r').z))
        for (const side of ['l', 'r']) {
          const upper = at('lowerarm_' + side).sub(at('upperarm_' + side))
          const fore = at('hand_' + side).sub(at('lowerarm_' + side))
          swing = Math.max(swing, Math.abs(Math.atan2(upper.z, -upper.y)) * degrees)
          flex = Math.max(flex, upper.angleTo(fore) * degrees)
        }
      }
      for (const off of clean.reverse()) off?.()
      const bob = span(heights), sway = span(lateral)
      const strideLength = (cycles[cycles.length - 1] - cycles[0]) / (cycles.length - 1)
      const msg = [name, mode, gait, h.state.speed, swing, flex, pitch, bank, bob * 100, sway * 100, split * 100, strideLength].map(x => typeof x === 'number' ? x.toFixed(2) : x).join(' ')
      if (name === 'fire') console.log(msg)
      const walkOnly = gait === 'walk'
      const armLimit = city ? (walkOnly ? 15 : sprint ? 37 : 31) : (walkOnly ? 27 : 47)
      const elbowLimit = walkOnly ? (city ? 31 : 44) : city && !sprint ? 81 : 91
      assert.ok(swing > 8 && swing < armLimit && flex < elbowLimit, msg)
      assert.ok(pitch < (walkOnly ? 3.5 : city && !sprint ? 4.6 : 7) && bank < (walkOnly ? 1.5 : 3.8), msg)
      assert.ok(bob > .005 && bob < (walkOnly ? .04 : .058), msg)
      assert.ok(sway < (walkOnly ? .05 : sprint ? .017 : .037), msg)
      assert.ok(cycles.length >= 2 && strideLength > 0 && Math.abs(h.state.speed - speed) < .01, msg)
    }
  }
}
