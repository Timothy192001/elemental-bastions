import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Object3D } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { AudioBus } from '../src/game/audio.ts'
import type { Captain } from '../src/game/captain.ts'
import { MotionStage } from '../src/game/motion-stage.ts'
import foley, { matchBody } from '../src/features/astra-layered-procedural-foley/register.ts'
import fix from '../src/features/foley-alloc-budget-fix/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

function fighter() {
  const root = new Object3D()
  const boots = [0, 1].map(() => ({ foot: new Object3D(), ball: new Object3D() }))
  const parts = ['hand_l', 'hand_r'].map(name => ({ bone: Object.assign(new Object3D(), { name }) }))
  const rig = { boots, parts }
  const cap = { root, animator: { touching: () => rig } } as unknown as Captain
  return { cap, boots, parts }
}

// Exercise the real plugin's audioDebug discovery, voice pool and cloth loop.
class NodeStub {
  gain = this
  frequency = this
  Q = this
  pan = this
  playbackRate = this
  value = 0
  connect(target: NodeStub) { return target }
  setValueAtTime(value: number) { this.value = value }
  setTargetAtTime(value: number) { this.value = value }
  start() {}
  stop() {}
  disconnect() {}
}

const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  vi.restoreAllMocks()
})

function game() {
  const audio = {
    state: 'running', currentTime: 1,
    createBuffer(_channels: number, size: number, rate: number) {
      const data = new Float32Array(size)
      return { duration: size / rate, getChannelData: () => data }
    },
    createBufferSource: () => new NodeStub(),
    createGain: () => new NodeStub(),
    createStereoPanner: () => new NodeStub(),
    createBiquadFilter: () => new NodeStub(),
  }
  const out = new NodeStub()
  const bus = Object.assign(new AudioBus(), { muted: false, getContext: () => audio, output: () => out })
  const hero = fighter()
  const foe = fighter()
  const stage = Object.create(MotionStage.prototype) as MotionStage
  const state = { me: hero.cap as Captain | null | undefined, fail: false, reads: 0, inspect: false }
  const ctx = {
    mode: 'duel', phase: 'play', paused: false, element: 'fire',
    hook(name: string) {
      if (name === 'audioDebug') return bus.getMixer()
      if (name !== 'motionInfo' || state.fail) throw new Error('missing hook')
      state.reads++
      const rows = [{ name: 'foe', cap: foe.cap as Captain | null }]
      if (state.me !== undefined) rows.push({ name: 'me', cap: state.me })
      const report = stage.info(rows)
      if (state.inspect) {
        // A diagnostic consumer can keep a read-only snapshot or drop it.
        Object.freeze(report)
        return undefined
      }
      return report
    },
  } as unknown as FeatureContext
  cleanup.push(foley.mount!(ctx) as () => void)
  cleanup.push(fix.mount!(ctx) as () => void)
  foley.onModeChange!(ctx, ctx.mode)
  return { ctx, state, hero, audio, live: foley.now! }
}

it('keeps the player private when the host freezes and discards reports', () => {
  const { state, hero, live } = game()
  state.inspect = true
  expect(live['find']()).toBe(hero.cap)
  state.me = undefined
  expect(live['find']()).toBeNull()
  expect(state.reads).toBe(2)
})

it('uses only the player, refreshes on respawn and restores normal reports even on failure', () => {
  const info = vi.spyOn(MotionStage.prototype, 'info')
  const { ctx, state, hero, live } = game()
  live.update(1 / 60)
  expect(live.ear.wearing).toBe(hero.cap)
  expect(info).not.toHaveBeenCalled()
  expect(ctx.hook('motionInfo')).toHaveProperty('forge')
  expect(info).toHaveBeenCalledTimes(1)

  state.me = null
  for (let i = 0; i < 16; i++) live.update(0.1)
  expect(live.ear.wearing).toBeNull()
  state.fail = true
  for (let i = 0; i < 6; i++) live.update(0.1)
  expect(MotionStage.prototype.info).toBe(info)
  state.fail = false
  state.me = fighter().cap
  for (let i = 0; i < 6; i++) live.update(0.1)
  expect(live.ear.wearing).toBe(state.me)
  expect(live.info().broken).toBe(false)
  expect(info).toHaveBeenCalledTimes(1)

  cleanup.pop()!()
  live.onModeChange('duel')
  live.update(1 / 60)
  expect(info).toHaveBeenCalledTimes(2)
  expect(live.ear.wearing).toBe(state.me)
})

it('keeps the match under 2,000 bytes per tick with moving boots, audio and repeated body discovery', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const { ctx, state, hero, audio, live } = game()
  const dt = 1 / 60
  let frame = 0
  function walk() {
    const z = frame / 12
    hero.cap.root.matrixWorld.elements[14] = z
    for (let i = 0; i < 2; i++) {
      const phase = (frame + i * 20) % 40
      const lift = phase < 24 ? 0 : 0.14 * Math.sin((phase - 24) * Math.PI / 16)
      const foot = z - phase / 12 + (phase > 24 ? (phase - 24) * 40 / 192 : 0)
      const x = i ? -0.12 : 0.12
      const boot = hero.boots[i]
      boot.foot.matrixWorld.makeTranslation(x, 0.08 + lift, foot)
      boot.ball.matrixWorld.makeTranslation(x, 0.02 + lift + (phase < 3 ? 0.02 * (3 - phase) : 0), foot + 0.14)
      hero.parts[i].bone.matrixWorld.makeTranslation(2 * x, 1, z + 0.4 * Math.sin(phase * Math.PI / 20))
    }
    frame++
    audio.currentTime += dt
    foley.update!(ctx, dt)
  }
  function measure(step: () => void, warm: number) {
    for (let i = 0; i < warm; i++) step()
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const before = process.memoryUsage().heapUsed
      for (let i = 0; i < 400; i++) step()
      const delta = process.memoryUsage().heapUsed - before
      if (delta >= 0) least = Math.min(least, delta / 400)
    }
    return least
  }
  const find = () => live['find']()
  const before = measure(() => matchBody(ctx), 1000)
  const after = measure(find, 1000)
  const reads = state.reads
  const tick = measure(walk, 3000)
  console.info(`Foley lookup ${before} -> ${after} bytes per call, match ${tick} bytes per tick`)
  expect(after).toBeLessThan(before)
  expect(after).toBeLessThan(2000)
  expect(tick).toBeLessThan(2000)
  expect(state.reads - reads).toBeGreaterThan(40)
  expect(live.made.steps).toBeGreaterThan(200)
  expect(live.made.toes).toBeGreaterThan(200)
  expect(live.engine!.made.played).toBeGreaterThan(400)
  expect(live.engine!.looping).toBe(true)
  expect(live.info().broken).toBe(false)
})
