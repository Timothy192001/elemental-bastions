import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import flight from '../src/features/astra-sprint-flight-knee/register.ts'
import { createStrike } from '../src/features/astra-strike-follow-through-recovery/register.ts'
import { reach, Strike } from '../src/features/astra-strike-follow-through-recovery/strike.ts'
import { createRunCastBlend } from '../src/features/claude-run-cast-blend/register.ts'
import { createTelegraphPoses } from '../src/features/hero-combat-telegraph-poses/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext, FeaturePlugin } from '../src/features/types.ts'
import { COMBOS } from '../src/game/combo.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')
const dt = 1 / 60

function actor(mode: string, element: keyof typeof COMBOS = 'fire') {
  const h = new TestHero(element === 'fire' ? lib : fighter(element), false)
  h.drive.element = element
  const scene = new THREE.Scene()
  if (mode === 'city') h.holder.name = 'base-hero-flame'
  scene.add(h.holder)
  const ctx = { scene, mode, phase: 'play', player: () => mode === 'city' ? null : h.holder.position } as unknown as FeatureContext
  return { h, ctx }
}

function tick(h: TestHero, i: number, speed: number, step = 0): void {
  const { state, holder, drive } = h
  const hit = COMBOS[drive.element][step]
  state.comboStep = i >= 0 && i * dt < hit.dur ? step : -1
  state.comboT = state.comboStep < 0 ? 0 : i * dt
  state.comboDur = hit.dur
  state.speed = speed
  holder.position.z += speed * dt
  holder.updateMatrixWorld(true)
  drive.wish(0, speed > 3 ? 1 : 0, speed > 5)
  drive.follow(holder.matrixWorld.elements, dt)
  drive.update(dt, state)
}

function play(mode: string, enabled: boolean, speed = 0, calm = false, action = 'jab') {
  const { h, ctx } = actor(mode)
  const features: FeaturePlugin[] = [createRunCastBlend(), createTelegraphPoses()]
  if (enabled) features.unshift(createStrike())
  const prefs = settings.getSettings()
  const spy = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...prefs, reduceMotion: calm })
  const cleanup = features.map(p => p.mount?.(ctx))
  try {
    for (const p of features) p.onModeChange?.(ctx, mode)
    for (const p of features) p.update?.(ctx, dt)
    const frames = []
    for (let i = -80; i < 65; i++) {
      const second = action === 'chain' && i >= 24
      h.state.blocking = action === 'guard' && i >= 14
      // Opening push and drag measured independently of the player's stick.
      if (action === 'lunge' && i > 0) h.holder.position.z += 3.2 * COMBOS.fire[0].lunge * Math.exp(-3.2 * i * dt) * dt
      if (action === 'step' && i > 0 && i < 10) {
        h.holder.position.x += 0.005
        h.holder.rotation.y += 0.012
      }
      tick(h, second ? i - 24 : h.state.blocking ? -1 : i, action === 'run' && i >= 20 ? 6 : speed,
        second ? 1 : action === 'kick' ? 2 : 0)
      h.holder.updateMatrixWorld(true)
      if (i >= 0) frames.push({
        other: h.at('hand_r', true), hand: h.at('hand_l', true), lead: h.at('ball_l'), rear: h.at('ball_r'),
        heel: h.at('foot_r'), front: h.at('foot_l'), hips: h.at('pelvis'),
        belt: h.holder.getObjectByName('pelvis')!.quaternion.clone(),
        elbow: h.holder.getObjectByName('lowerarm_l')!.quaternion.clone(),
      })
    }
    return frames
  } finally {
    // The run hand-over installed its hook last, on the first frame.
    cleanup[enabled ? 1 : 0]?.()
    if (enabled) cleanup[0]?.()
    cleanup[cleanup.length - 1]?.()
    spy.mockRestore()
  }
}

it.each(['city', 'duel'])('%s carries a jab through contact, pivots on the rear toe and eases back to guard', mode => {
  const old = play(mode, false)
  const f = play(mode, true)
  const small = play(mode, true, 0, true)
  expect(f[5].hips.z).toBeLessThan(old[5].hips.z - 0.007)
  expect(f[11].hips.z).toBeGreaterThan(old[11].hips.z + 0.017)
  expect(f[11].belt.angleTo(old[11].belt)).toBeGreaterThan(0.09)
  expect(f[6].hand.z).toBeLessThan(f[0].hand.z - 0.2)
  expect(f[10].hand.z - f[8].hand.z).toBeGreaterThan(0.3)
  expect(f[13].hand.z).toBeGreaterThan(f[10].hand.z + 0.025)
  expect(f[16].hand.z).toBeGreaterThan(old[16].hand.z + 0.13)
  expect(small[16].hand.z).toBeLessThan(f[16].hand.z - 0.08)
  expect(small[20].hand.distanceTo(old[20].hand)).toBeLessThan(0.005)
  expect(f[14].heel.distanceTo(f[0].heel)).toBeGreaterThan(0.02)
  for (let i = 1; i < 24; i++) {
    for (const key of ['lead', 'front', 'rear'] as const) expect(f[i][key].distanceTo(f[0][key])).toBeLessThan(0.006)
  }
  for (let i = 15; i < 45; i++) {
    expect(f[i].hand.distanceTo(f[i - 1].hand)).toBeLessThan(0.105)
    expect(f[i].elbow.angleTo(f[i - 1].elbow)).toBeLessThan(0.41)
  }
  for (const key of ['lead', 'rear', 'hand', 'hips'] as const) expect(f[55][key].distanceTo(old[55][key])).toBeLessThan(0.001)
})

it.each(['city', 'duel'])('%s keeps a sprinting strike on the original stride', mode => {
  const before = play(mode, false, 6)
  const after = play(mode, true, 6)
  expect(after[16].hand.distanceTo(before[16].hand)).toBeGreaterThan(0.06)
  for (let i = 0; i < after.length; i++) {
    for (const key of ['lead', 'rear', 'hips'] as const) expect(after[i][key].distanceTo(before[i][key])).toBeLessThan(0.0001)
  }
  expect(after[54].hand.distanceTo(before[54].hand)).toBeLessThan(0.001)
})

it.each(['city', 'duel'])('%s leaves every bone unchanged during a sprint without a strike', mode => {
  const speed = mode === 'city' ? 7.21 : 9.76
  function sprint(enabled: boolean) {
    const { h, ctx } = actor(mode)
    h.state.calm = mode === 'city'
    const { update, reset } = h.drive
    const stopFlight = flight.mount!(ctx)
    const plugin = enabled ? createStrike() : null
    const off = plugin?.mount?.(ctx)
    try {
      flight.onModeChange!(ctx, mode)
      plugin?.onModeChange?.(ctx, mode)
      plugin?.update?.(ctx, dt)
      const frames = []
      const { legs } = h.drive.body.graph as FullGraph
      const planted: (THREE.Vector3 | null)[] = [null, null]
      let peakKnee = -Infinity, peakThigh = -Infinity, slide = 0, intervals = 0
      for (let i = 0; i < 120; i++) {
        tick(h, -1, speed)
        h.holder.updateMatrixWorld(true)
        frames.push({ pelvis: h.at('pelvis'), turns: h.turns() })
        if (i < 60) continue
        for (const side of [0, 1] as const) {
          const suffix = side ? '_r' : '_l'
          const thigh = h.at('calf' + suffix).sub(h.at('thigh' + suffix))
          peakKnee = Math.max(peakKnee, thigh.y)
          peakThigh = Math.max(peakThigh, THREE.MathUtils.radToDeg(Math.atan2(thigh.z, -thigh.y)))
          // Measure horizontal travel in world space across consecutive support ticks.
          const last = planted[side]
          const toe = planted[side] = legs.stands(side) ? h.at('ball' + suffix).setY(0) : null
          if (toe && last) {
            slide += toe.distanceTo(last)
            intervals++
          }
        }
      }
      expect(peakKnee).toBeGreaterThanOrEqual(0)
      expect(peakThigh).toBeGreaterThanOrEqual(88)
      expect(intervals).toBeGreaterThan(0)
      expect(slide).toBeLessThanOrEqual(0.005)
      return frames
    } finally {
      off?.()
      stopFlight?.()
      expect(h.drive.update).toBe(update)
      expect(h.drive.reset).toBe(reset)
    }
  }
  const before = sprint(false)
  const after = sprint(true)
  for (let i = 0; i < before.length; i++) expect(after[i]).toEqual(before[i])
})

it('keeps the toe marks through a second fist and a small turning step', () => {
  const chain = play('duel', true, 0, false, 'chain')
  const old = play('duel', false, 0, false, 'chain')
  expect(chain[40].other.distanceTo(old[40].other)).toBeGreaterThan(0.05)
  const step = play('duel', true, 0, false, 'step')
  for (const frames of [chain, step]) {
    for (const f of frames.slice(0, frames === chain ? 46 : 24)) {
      expect(f.lead.distanceTo(frames[0].lead)).toBeLessThan(0.005)
      expect(f.rear.distanceTo(frames[0].rear)).toBeLessThan(0.005)
    }
  }
})

it('steps into a Duel lunge with only one boot in flight at a time', () => {
  const f = play('duel', true, 0, false, 'lunge')
  expect(f[5].lead.y - f[0].lead.y).toBeGreaterThan(0.035)
  expect(f[10].lead.z - f[0].lead.z).toBeGreaterThan(0.4)
  expect(f[15].rear.y - f[0].rear.y).toBeGreaterThan(0.035)
  for (let i = 1; i <= 10; i++) expect(f[i].rear.distanceTo(f[0].rear)).toBeLessThan(0.006)
  for (let i = 11; i <= 24; i++) expect(f[i].lead.distanceTo(f[10].lead)).toBeLessThan(0.006)
  for (let i = 1; i < 38; i++) expect(f[i].hips.distanceTo(f[i - 1].hips)).toBeLessThan(0.085)
})

it('releases an extended arm into guard and lets the running legs take over', () => {
  for (const action of ['guard', 'run']) {
    const f = play('duel', true, 0, false, action)
    const old = play('duel', false, 0, false, action)
    expect(f[14].elbow.angleTo(f[13].elbow)).toBeLessThan(0.3)
    for (const key of ['lead', 'rear', 'hand', 'hips'] as const) {
      expect(f[50][key].distanceTo(old[50][key])).toBeLessThan(0.001)
    }
  }
})

it('leaves a kick entirely to its own clip', () => {
  const plain = play('duel', false, 0, false, 'kick')
  const f = play('duel', true, 0, false, 'kick')
  for (let i = 0; i < f.length; i++) {
    for (const key of ['lead', 'rear', 'hand', 'other', 'hips'] as const) expect(f[i][key]).toEqual(plain[i][key])
  }
})

it.each(['water', 'earth', 'air'] as const)('%s follows the clip through its own contact time', element => {
  const { h, ctx } = actor('city', element)
  const plugin = createStrike()
  const off = plugin.mount?.(ctx)
  try {
    plugin.update?.(ctx, dt)
    const hit = COMBOS[element][0]
    const frame = Math.round((hit.hitAt + 0.07) / dt)
    const hand = element === 'water' ? 'hand_r' : 'hand_l'
    for (let i = -45; i <= frame; i++) {
      tick(h, i, 0)
      h.holder.updateMatrixWorld(true)
    }
    const at = h.at(hand)
    expect(at.z).toBeGreaterThan(0.28)
    const posed = h.turns()
    h.drive.update(0, h.state)
    expect(h.turns()).toEqual(posed)
  } finally {
    off?.()
  }
})

it('ignores other fighters and tears down both motion hooks', () => {
  const a = actor('duel')
  const b = actor('duel')
  b.h.holder.position.set(3, 0, 4)
  a.ctx.scene.add(b.h.holder)
  const plugin = createStrike()
  const { update, reset } = a.h.drive
  const off = plugin.mount?.(a.ctx)
  const reference = actor('duel')
  reference.h.holder.position.copy(b.h.holder.position)
  try {
    plugin.update?.(a.ctx, dt)
    for (let i = -25; i < 17; i++) {
      tick(b.h, i, 0)
      tick(a.h, i, 0)
    }
  } finally {
    off?.()
  }
  expect(a.h.drive.update).toBe(update)
  expect(a.h.drive.reset).toBe(reset)
  for (let i = -25; i < 17; i++) tick(reference.h, i, 0)
  expect(b.h.turns()).toEqual(reference.h.turns())
  expect(a.h.turns()).not.toEqual(reference.h.turns())
})

it('has flat endpoints and a shorter, smaller arc with reduced motion', () => {
  expect(reach(-0.04, false)).toBe(0)
  expect(reach(0.072, false)).toBeGreaterThan(reach(0, false))
  expect(reach(0.269, false)).toBeLessThan(0.0001)
  expect(reach(0.27, false)).toBe(0)
  expect(reach(0.036, true)).toBeLessThan(reach(0.072, false))
  expect(reach(0.16, true)).toBe(0)
})

it.each([0, 6])('bounds incremental heap use at %d m/s including acquisition and recovery', speed => {
  const { h } = actor('duel')
  const layer = new Strike()
  for (let i = -30; i <= 12; i++) tick(h, i, 0)
  // Isolate the overlay. Feed it a fresh attack and release every 48 ticks.
  // Separate runs matter because the frame *before* a blow determines support.
  h.drive.place.vz = speed
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      const f = i % 48
      h.state.comboT = f * dt
      h.drive.casting = f < 24
      layer.update(h.drive, h.state, dt, false, false)
    }
  }
  run(48000)
  const samples = Array.from({ length: 31 }, () => {
    const start = process.memoryUsage().heapUsed
    run(480)
    return (process.memoryUsage().heapUsed - start) / 480
  }).sort((a, b) => a - b)
  console.log('Strike layer bytes/tick', speed, samples[15])
  expect(samples[15]).toBeGreaterThanOrEqual(0)
  expect(samples[15]).toBeLessThan(speed ? 128 : 512)
}, 30000)
