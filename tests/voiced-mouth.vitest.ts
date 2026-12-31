import { readFileSync } from 'node:fs'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioBus } from '../src/game/audio.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { SOUND_FILES } from '../src/game/sound-files.ts'
import { VOICE_LINES, barkSound, gruntSound } from '../src/game/voice-lines.ts'
import { COMMANDERS } from '../src/bases/siege/audio/index.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/voiced-mouth/register.ts'
import { MOUTH, NOBODY, heldAt, mouthOf, openAt, wide } from '../src/features/voiced-mouth/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const RATE = 24000
/** A made-up recording: [seconds, loudness, Hz] one after the other. */
function speech(...parts: [number, number, number][]): Float32Array {
  const out: number[] = []
  for (const [s, loud, hz] of parts) for (let i = 0; i < s * RATE; i++) out.push(loud * Math.sin((i / RATE) * hz * Math.PI * 2))
  return Float32Array.from(out)
}
const TWO = speech([0.2, 0.8, 200], [0.16, 0.01, 200], [0.24, 0.6, 180], [0.3, 0, 1])

describe('a recording as a mouth', () => {
  it('opens on each syllable and shuts between and after them', () => {
    const m = mouthOf(TWO, RATE)
    expect(m.length).toBe(Math.ceil((TWO.length / RATE) * MOUTH.rate))
    expect(openAt(m, 0.17)).toBeGreaterThan(0.85)
    expect(openAt(m, 0.33)).toBeLessThan(0.1)
    expect(openAt(m, 0.55)).toBeGreaterThan(0.85)
    expect(openAt(m, 0.88)).toBeLessThan(0.02)
    expect(Math.max(...m)).toBeLessThanOrEqual(1)
  })
  it('is no wider for a louder recording, and never opens for silence', () => {
    const soft = mouthOf(TWO.map((v) => v * 0.05), RATE)
    mouthOf(TWO, RATE).forEach((v, i) => expect(soft[i]).toBeCloseTo(v, 3))
    expect(Math.max(...mouthOf(new Float32Array(RATE), RATE))).toBe(0)
    expect(mouthOf(new Float32Array(0), RATE)[0]).toBe(0)
  })
  it('keeps the teeth together on a hiss', () => {
    const m = mouthOf(speech([0.3, 0.7, 5500], [0.3, 0.7, 200]), RATE)
    expect(openAt(m, 0.25)).toBeLessThan(0.45)
    expect(openAt(m, 0.55)).toBeGreaterThan(0.85)
  })
  it('is shut outside the recording, and handed over without a jump', () => {
    const m = mouthOf(TWO, RATE)
    expect(openAt(m, -0.01)).toBe(0)
    expect(openAt(m, 5)).toBe(0)
    expect(heldAt(0, 1)).toBe(0)
    expect(heldAt(0.5, 1)).toBe(1)
    expect(heldAt(1, 1)).toBe(0)
    expect(heldAt(-0.1, 1)).toBe(0)
  })
  it('knows every voice of the game, and no other sound', () => {
    for (const kind of ['hero', 'foe', 'soldier'] as const) {
      for (const line of VOICE_LINES) {
        const v = barkSound(line, { kind: kind as 'hero', seed: 2 })
        if (v && !['crowd', 'cheer'].includes(v.key)) expect(wide(v.key), v.key).toBeGreaterThan(0)
      }
      for (const g of ['effort', 'pain', 'cry'] as const) expect(wide(gruntSound(g, 1, { kind: kind as 'hero', seed: 2 })!.key)).toBeGreaterThan(0)
    }
    const spoken = Object.keys(SOUND_FILES).filter((k) => wide(k) > 0)
    expect(spoken.filter((k) => !/^(say-|yes$|effort|victory$|pain|cry$)/.test(k))).toEqual([])
    expect(Math.min(...Object.values(COMMANDERS).map((c) => c.seed))).toBeGreaterThanOrEqual(NOBODY)
  })
})

/** The game's own bus over a made-up sound card with a clock the test turns. */
function makeBus() {
  const clock = { currentTime: 10, outputLatency: 0 }
  const node = () => ({
    connect() {}, start() {}, buffer: null, onended: null, playbackRate: { value: 1 }, frequency: { value: 0, setValueAtTime() {} }, Q: { value: 0 },
    gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} }, pan: { setValueAtTime() {} },
  })
  const ctx = Object.assign(clock, { destination: {}, createBufferSource: node, createGain: node, createBiquadFilter: node, createStereoPanner: node })
  const bus = new AudioBus()
  const buf = { duration: TWO.length / RATE, sampleRate: RATE, length: TWO.length, getChannelData: () => TWO }
  Object.assign(bus, { ctx })
  const b = bus as unknown as { buffers: Map<string, unknown[]>; muted: boolean; ear: object; lastLen: number }
  b.buffers = new Map(['say-charge', 'say-forward', 'say-helpMe', 'pain', 'pain-crowd', 'effort', 'effort-big', 'cry', 'crowd', 'thud'].map((k) => [k, [buf, buf, buf]]))
  b.muted = false
  b.ear = { x: 0, y: 1, z: 0, fx: 0, fz: 1, yaw: 0 }
  return { bus, clock, b }
}

const me = { x: 3, y: 0, z: 4, yaw: 0, hp: 1, maxHp: 1 }
const ctx = { phase: 'play', paused: false, mode: 'duel', player: () => me } as unknown as FeatureContext
const before = { step: Performance.prototype.step, update: MotionDrive.prototype.update, bus: Object.getOwnPropertyDescriptors(AudioBus.prototype) as Record<string, PropertyDescriptor> }
let off: () => void

beforeEach(() => {
  vi.spyOn(MotionDrive.prototype, 'update').mockImplementation(() => {})
  vi.stubGlobal('window', { setTimeout: () => 0 })
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  off = plugin.mount!(ctx) as () => void
})
afterEach(() => {
  off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(Performance.prototype.step).toBe(before.step)
  expect(MotionDrive.prototype.update).toBe(before.update)
  const now = Object.getOwnPropertyDescriptors(AudioBus.prototype) as Record<string, PropertyDescriptor>
  for (const k of ['voice', 'sample']) expect(now[k].value, k).toBe(before.bus[k].value)
})

function fighter(x: number, z: number, set: Partial<ReturnType<typeof makeCaptainState>> = {}) {
  const root = new Object3D()
  root.position.set(x, 0, z)
  root.updateMatrixWorld()
  const graph = {}
  const s = Object.assign(makeCaptainState(), { foeDist: 2 }, set)
  MotionDrive.prototype.update.call({ body: { graph, root } } as unknown as MotionDrive, 0.016, s)
  const clock = new FaceClock(5)
  const plain = new FaceClock(5)
  const face = new Performance()
  const control = new Performance()
  return {
    face, control, s,
    tick(dt: number, quiet = false) {
      face.step(dt, s, clock.mood, clock.step(dt, s), false, graph, quiet, true)
      before.step.call(control, dt, s, plain.mood, plain.step(dt, s), false, graph, quiet, true)
      return face.open
    },
  }
}
const run = (clock: { currentTime: number }, f: { tick(dt: number, quiet?: boolean): number }, seconds: number, hz = 60, quiet = false): number[] => {
  const rows: number[] = []
  for (let i = 0; i < seconds * hz; i++) {
    clock.currentTime += 1 / hz
    rows.push(f.tick(1 / hz, quiet))
  }
  return rows
}
const HERO = { kind: 'hero', seed: 1 } as const

describe('whose mouth moves', () => {
  it.each([24, 30, 60, 120])('says two syllables with the recording at %i Hz, and is the plain face again after it', (hz) => {
    const { bus, clock } = makeBus()
    const f = fighter(3, 4)
    run(clock, f, 0.5, hz)
    expect(f.face.open).toBe(f.control.open)
    expect(bus.bark('charge', HERO)).toBe(true)
    const rows = run(clock, f, 0.9, hz)
    // (a hero of seed 1 speaks a little slower or faster: look for hill, valley, hill)
    const at = (s: number) => rows[Math.round(s * hz)]
    expect(Math.max(...rows.slice(0, Math.round(0.24 * hz)))).toBeGreaterThan(0.6)
    expect(Math.min(...rows.slice(Math.round(0.22 * hz), Math.round(0.42 * hz)))).toBeLessThan(0.15)
    expect(Math.max(...rows.slice(Math.round(0.4 * hz), Math.round(0.7 * hz)))).toBeGreaterThan(0.6)
    expect(at(0.88)).toBeLessThan(0.05)
    run(clock, f, 1, hz)
    expect(f.face.open).toBeCloseTo(f.control.open, 4)
    expect(f.face.weights).toEqual(f.control.weights)
  })

  it('only the one who speaks: the hero from their own place, a foe from theirs', () => {
    const { bus, clock } = makeBus()
    const hero = fighter(3, 4)
    const foe = fighter(3, 5)
    bus.grunt('pain', 1, { kind: 'foe', seed: 2 }, { x: 3, y: 1, z: 5 })
    let wideFoe = 0
    for (let i = 0; i < 20; i++) {
      clock.currentTime += 1 / 60
      hero.tick(1 / 60)
      wideFoe = Math.max(wideFoe, foe.tick(1 / 60))
      expect(hero.face.open).toBe(hero.control.open)
    }
    expect(wideFoe).toBeGreaterThan(0.8)
    run(clock, foe, 1)
    bus.grunt('effort', 0.5, HERO)
    for (let i = 0; i < 9; i++) {
      clock.currentTime += 1 / 60
      hero.tick(1 / 60)
      foe.tick(1 / 60)
    }
    expect(hero.face.open).toBeGreaterThan(0.4)
    expect(foe.face.open).toBeCloseTo(foe.control.open, 4)
  })

  it('leaves everybody shut for the commander, a crowd, a blow, and what is not heard', () => {
    const { bus, clock, b } = makeBus()
    const f = fighter(3, 4)
    const still = () => {
      run(clock, f, 0.2)
      expect(f.face.open).toBe(f.control.open)
    }
    expect(bus.bark('forward', COMMANDERS.attacker)).toBe(true)
    still()
    bus.bark('warCry', { kind: 'foe', seed: 7 }, { x: 3, y: 1, z: 4 })
    still()
    ;(bus as unknown as { sample(k: string, g: number): boolean }).sample('thud', 1)
    still()
    b.muted = true
    expect(bus.bark('charge', HERO)).toBe(false)
    still()
  })

  it('does not take a sound that was left out for one that plays', () => {
    const { bus, b, clock } = makeBus()
    const f = fighter(3, 4)
    const ends = (bus as unknown as { keyEnds: Map<string, number[]> }).keyEnds
    ends.set('say-charge', Array(40).fill(99))
    b.lastLen = 0.7
    expect(bus.bark('charge', HERO)).toBe(true)
    expect(b.lastLen).toBe(0.7)
    run(clock, f, 0.15)
    expect(f.face.open).toBe(f.control.open)
  })

  it('cries out as they fall, eyes shut', () => {
    const { bus, clock } = makeBus()
    const f = fighter(3, 4, { alive: false })
    run(clock, f, 1)
    bus.grunt('cry', 1, HERO)
    expect(Math.max(...run(clock, f, 0.2))).toBeGreaterThan(0.8)
    expect(f.face.weights.lid).toBeGreaterThan(0.99)
  })

  it('moves less with Reduce motion, holds still while time stands, and lets go of the set jaw', () => {
    const { bus, clock } = makeBus()
    const f = fighter(3, 4, { blocking: true })
    run(clock, f, 1, 60, true)
    bus.bark('charge', HERO)
    const top = Math.max(...run(clock, f, 0.18, 60, true))
    expect(top).toBeGreaterThan(0.2)
    expect(top).toBeLessThan(0.4)
    expect(f.face.weights.press).toBeLessThan(f.control.weights.press)
    expect(f.face.weights.jaw).toBeLessThan(f.control.weights.jaw)
    const was = f.face.open
    clock.currentTime += 0.1
    f.face.step(0, f.s, 'focus', f.control.weights, false, {}, true, true)
    expect(f.face.open).toBe(was)
  })
})

it('leaves next to nothing behind per picture', () => {
  const { bus, clock } = makeBus()
  const f = fighter(3, 4)
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) {
      clock.currentTime += 1 / 60
      f.tick(1 / 60)
    }
  }
  for (let i = 0; i < 300; i++) {
    bus.bark('charge', HERO)
    frames(60)
  }
  const cost = (speaks: boolean): number => {
    let least = Infinity
    for (let turn = 0; turn < 15; turn++) {
      if (speaks) bus.bark('charge', HERO)
      frames(3)
      gc()
      const was = process.memoryUsage().heapUsed
      frames(40)
      least = Math.min(least, Math.max(0, process.memoryUsage().heapUsed - was) / 40)
      frames(80)
    }
    return least
  }
  const more = cost(true) - cost(false)
  if (process.env.SAY) console.log('bytes a picture more while somebody speaks:', more)
  expect(more).toBeLessThan(200)
})

it('has a mouth for recordings that are there', () => {
  for (const k of ['say-charge', 'say-helpMe', 'effort', 'effort-big', 'pain', 'cry', 'yes'] as const) {
    expect(wide(k)).toBeGreaterThan(0)
    for (let i = 0; i < SOUND_FILES[k]; i++) expect(readFileSync(`public/sfx/${k}-${i}.mp3`).length).toBeGreaterThan(1000)
  }
})
