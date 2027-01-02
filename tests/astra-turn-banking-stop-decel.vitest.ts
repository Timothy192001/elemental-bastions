import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Carriage } from '../src/features/astra-turn-banking-stop-decel/carriage.ts'
import { expect, it, vi } from 'vitest'
import { Scene } from 'three'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import effort from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-sprint-flight-knee/register.ts'
import { Balance } from '../src/features/astra-turn-banking-stop-decel/balance.ts'
import plugin from '../src/features/astra-turn-banking-stop-decel/register.ts'
import feet from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')

it('follows signed travel through the yaw seam at different frame rates and settles without drift', () => {
  const p = new TestHero(lib, false).drive.place
  for (const hz of [30, 60, 120]) for (const sign of [-1, 1]) {
    const b = new Balance()
    for (let i = 0; i < hz; i++) {
      p.yaw = Math.PI + sign * (i / hz - 0.5) * 3
      p.vx = 6 * Math.sin(p.yaw)
      p.vz = 6 * Math.cos(p.yaw)
      b.step(p, 1 / hz, true, true)
    }
    expect(sign * b.bank).toBeCloseTo(0.344, 2)
    for (let i = 0; i < hz; i++) {
      p.yaw += 0.01
      b.step(p, 1 / hz, true, true)
    }
    expect(b.bank).toBe(0)
    p.vx *= -1
    p.vz *= -1
    p.yaw += Math.PI
    b.step(p, 1 / hz, true, true)
    expect(b.bank).toBe(0)
  }
})

it('separates easing down, running into a wall, and letting go of the stick', () => {
  const b = new Balance()
  const p = new TestHero(lib, false).drive.place
  const step = (v: number, moving: boolean, sprint: boolean) => {
    p.vz = v
    b.step(p, 0.05, moving, sprint)
  }
  step(1.6, true, false)
  step(2, true, true)
  step(3, true, true)
  expect(b.transition).toBe(1)
  for (let i = 0; i < 20; i++) step(6, true, true)
  expect(b.transition).toBe(0)
  step(5, true, false)
  step(4, true, false)
  expect(b.transition).toBe(1)
  expect(b.brake).toBe(0)
  step(0, true, true)
  step(0, false, false)
  expect(b.brake).toBe(0)
  step(6, true, true)
  step(4, false, false)
  step(2, false, false)
  expect(b.brake).toBeGreaterThan(0.8)
  step(1, true, false)
  expect(b.brake).toBe(0)
  b.reset()
  step(0, false, false)
  expect(b.brake).toBe(0)
})

// Run through the same final pose hook as the two renderers. No skinned
// mesh is needed here, so the original sole height sampler has no work.
function sequence(home: boolean, enabled: boolean, local = true, hz = 60, matchSpeed = 6) {
  const hero = new TestHero(lib, home)
  const { drive, state, holder } = hero
  const scene = new Scene()
  scene.add(holder)
  if (home && local) holder.name = 'base-hero-flame'
  const ctx = { mode: home ? 'city' : 'duel', phase: 'play', scene,
    player: () => local ? holder.position : null } as unknown as FeatureContext
  const animator = Object.assign(Object.create(CaptainAnimator.prototype), { motion: drive, soles: [] }) as CaptainAnimator
  const other = Object.assign(Object.create(CaptainAnimator.prototype), {
    motion: new TestHero(lib, false).drive, soles: [], lite: true,
  }) as CaptainAnimator
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = noInput()
  const layers: FeaturePlugin[] = [inertia, effort, flight, ...(enabled ? [plugin] : []), feet]
  const off = layers.map(f => f.mount!(ctx))
  const dt = 1 / hz
  const frames = []
  const stance = (drive.body.graph as FullGraph).legs
  const leg = (side: 0 | 1, suffix: string) => ({
    planted: stance.stands(side), toe: hero.at('ball_' + suffix),
    knee: hero.at('calf_' + suffix), hip: hero.at('thigh_' + suffix),
  })
  try {
    for (const layer of layers) layer.onModeChange?.(ctx, ctx.mode)
    // Keep the input timeline in sixtieths for both phone sampling rates.
    for (let i = 0; i < 360; i += 60 / hz) {
      const yaw = Math.min(1.4, Math.max(0, i - 180) * 0.04)
      const go = i < 280
      const sprint = go && i >= 75 && (i < 215 || i >= 251)
      if (home) {
        walker.orbit.yaw = yaw
        input.moveY = go ? 1 : 0
        input.sprint = sprint
        walker.update(dt, input)
        holder.position.set(walker.state.x, 0, walker.state.z)
        holder.rotation.y = walker.state.yaw
        walker.locomotion(state)
      } else {
        const speed = go ? sprint ? matchSpeed : 1.6 : Math.max(0, matchSpeed - (i - 279) * 0.6)
        holder.rotation.y = yaw
        holder.position.x += speed * dt * Math.sin(yaw)
        holder.position.z += speed * dt * Math.cos(yaw)
        state.speed = speed
        drive.wish(go ? Math.sin(yaw) : 0, go ? Math.cos(yaw) : 0, sprint)
      }
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.update(dt, state)
      // Distant opponents can receive a large accumulated tick.
      if (!home && i % 12 === 0) other.groundBoots(0.2, state)
      animator.groundBoots(dt, state)
      holder.updateMatrixWorld(true)
      const trunk = hero.at('neck_01', true).sub(hero.at('pelvis', true))
      frames.push({ roll: Math.atan2(trunk.x, trunk.y), pitch: Math.atan2(trunk.z, trunk.y),
        legs: [leg(0, 'l'), leg(1, 'r')] })
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
  return frames
}

// Measure the final bones during the straight +Z sprint, after the handoff
// and before the turn. Count only consecutive loaded samples of the same toe.
function checkSprint(frames: ReturnType<typeof sequence>) {
  let peak = -Infinity, height = -Infinity, slide = 0, intervals = 0
  for (let i = 0; i < frames.length; i++) {
    for (const side of [0, 1]) {
      const { toe, knee, hip, planted } = frames[i].legs[side]
      const dy = knee.y - hip.y
      height = Math.max(height, dy)
      peak = Math.max(peak, Math.atan2(knee.z - hip.z, -dy) * 180 / Math.PI)
      const previous = frames[i - 1]?.legs[side]
      if (!planted || !previous?.planted) continue
      const dx = toe.x - previous.toe.x, dz = toe.z - previous.toe.z
      slide += Math.sqrt(dx * dx + dz * dz)
      intervals++
    }
  }
  expect(peak).toBeGreaterThanOrEqual(88)
  expect(height).toBeGreaterThanOrEqual(0)
  expect(intervals).toBeGreaterThan(0)
  expect(slide).toBeLessThanOrEqual(0.005)
  return { peakThighDeg: peak, peakKneeAboveHipM: height, slideM: slide, intervals }
}

for (const home of [true, false]) {
  const mode = home ? 'Base' : 'Combat'
  it('preserves ' + mode + ' knee drive and stance at the live audit rate', () => {
    // The same fast Duel sample as the flight layer. Base uses the walker.
    const before = sequence(home, false, true, 30, 9.74)
    const after = sequence(home, true, true, 30, 9.74)
    const sprint = after.slice(60, 90)
    const measures = checkSprint(sprint)
    expect(sprint.map(f => f.legs)).toEqual(before.slice(60, 90).map(f => f.legs))
    console.info(mode, 'skeleton at 30 Hz', measures)
  })

  it('balances the final ' + (home ? 'Base' : 'match') + ' pose without changing any stride or swing knee', () => {
    const original = CaptainAnimator.prototype.groundBoots
    const reset = MotionDrive.prototype.reset
    const walker = BaseWalker.prototype.update
    const before = sequence(home, false)
    const after = sequence(home, true)
    checkSprint(after.slice(120, 180))
    expect(after.slice(0, 280).map(f => f.legs)).toEqual(before.slice(0, 280).map(f => f.legs))
    for (let i = 280; i < 330; i++) {
      const legs = after[i].legs, originalLegs = before[i].legs
      // Only the foot that catches the stop may have a correction.
      expect(legs.some((leg, side) => leg.toe.equals(originalLegs[side].toe) &&
        leg.knee.equals(originalLegs[side].knee))).toBe(true)
    }
    expect(after.slice(0, 75)).toEqual(before.slice(0, 75))
    expect(after.slice(150, 180)).toEqual(before.slice(150, 180))
    expect(after.slice(330)).toEqual(before.slice(330))
    const change = (start: number, end: number) => Math.max(...after.slice(start, end).map((f, i) =>
      Math.abs(f.pitch - before[start + i].pitch)))
    expect(change(75, 115)).toBeGreaterThan(0.035)
    expect(change(215, 250)).toBeGreaterThan(0.035)
    expect(change(280, 310)).toBeGreaterThan(0.035)
    expect(after[205].roll).toBeGreaterThan(0.16)
    expect(Math.abs(after[205].roll - before[205].roll)).toBeGreaterThan(0.01)
    expect(CaptainAnimator.prototype.groundBoots).toBe(original)
    expect(MotionDrive.prototype.reset).toBe(reset)
    expect(BaseWalker.prototype.update).toBe(walker)
  })
}

it('leaves other fighters and reduced motion alone', () => {
  expect(sequence(false, true, false)).toEqual(sequence(false, false, false))
  const spy = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  try { expect(sequence(true, true)).toEqual(sequence(true, false)) }
  finally { spy.mockRestore() }
})

it('keeps the active correction within the allocation budget on a sustained curve', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const hero = new TestHero(lib, false)
  for (let i = 0; i < 90; i++) hero.frame(1, 0, true)
  const { place, body } = hero.drive
  const c = new Carriage()
  c.bind(body)
  const arm = body.root.getObjectByName('upperarm_r')!.quaternion
  const initial = arm.clone()
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      arm.copy(initial)
      place.yaw = i * 0.04
      place.vx = 6 * Math.sin(place.yaw)
      place.vz = 6 * Math.cos(place.yaw)
      c.balance.step(place, 1 / 60, true, true)
      c.apply(hero.drive, 1 / 60, false)
    }
  }
  run(4000)
  let least = Infinity
  for (let i = 0; i < 4; i++) {
    gc()
    const used = process.memoryUsage().heapUsed
    run(500)
    least = Math.min(least, (process.memoryUsage().heapUsed - used) / 500)
  }
  expect(c.balance.bank).toBeGreaterThan(0.2)
  console.info('Turn correction', least.toFixed(0), 'bytes per tick')
  expect(least).toBeLessThan(2000)
})

it('holds a loaded toe through travel and yaw without editing the graph or free leg', () => {
  const hero = new TestHero(lib, false)
  const { drive, holder } = hero
  const { body, place } = drive
  for (let i = 0; i < 60; i++) hero.frame(0)
  const c = new Carriage()
  c.bind(body)
  const pose = body.graph.pose
  const original = pose.rot.slice()
  const left = hero.at('ball_l').z > hero.at('ball_r').z
  const toe = left ? 'ball_l' : 'ball_r'
  const other = left ? 'ball_r' : 'ball_l'
  const start = hero.at(toe)
  c.balance.brake = 1
  c.balance.stop = 0.18
  c.apply(drive, 1 / 60, true)
  for (let i = 1; i <= 7; i++) {
    place.z = holder.position.z = i * 0.005
    place.yaw = holder.rotation.y = i * 0.008
    body.write(pose)
    holder.updateMatrixWorld(true)
    const free = hero.at(other)
    c.balance.stop += 1 / 60
    c.apply(drive, 1 / 60, true)
    holder.updateMatrixWorld(true)
    const at = hero.at(toe)
    expect(at.x).toBeCloseTo(start.x, 4)
    expect(at.z).toBeCloseTo(start.z, 4)
    expect(hero.at(other)).toEqual(free)
    expect(pose.rot).toEqual(original)
  }
})
