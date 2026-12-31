import { Group } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { emotesOf } from '../src/features/hero-emotes/emotes.ts'
import { EMOTE, Performer } from '../src/features/hero-emotes/performer.ts'
import emotes from '../src/features/hero-emotes/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import meditation from '../src/features/town-meditation/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const [bow, , sit] = emotesOf('stone')
const original = FaceClock.prototype.step
const ctx = { mode: 'city' } as FeatureContext

afterEach(() => {
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
})

function setup() {
  const state = Object.assign(makeCaptainState(), { calm: true })
  const performer = new Performer({
    state, root: new Group(), captain: { root: new Group() }, stance: { update: () => false },
  })
  vi.spyOn(emotes, 'stage', 'get').mockReturnValue({ performer, wheel: null })
  const face = new FaceClock(42)
  const idle = new FaceClock(42)
  const off = meditation.mount!(ctx)
  function frame(dt: number) {
    performer.before(dt)
    original.call(idle, dt, state)
    return face.step(dt, state)
  }
  return { state, performer, face, idle, frame, dispose() { off?.(); performer.dispose() } }
}

it.each([24, 60, 120])('settles after the turn and holds through natural blinks at %i Hz', hz => {
  const { performer, face, idle, frame, dispose } = setup()
  try {
    performer.play(sit)
    const dt = 1 / hz
    expect(frame(dt)).toEqual(idle.weights)
    expect(performer.clock.active).toBe(false)
    for (let i = 0; i < 2 * hz && performer.clock.t < 1.1; i++) frame(dt)
    expect(face.weights.lid).toBeGreaterThan(idle.weights.lid + 0.2)
    expect(face.weights.lid).toBeLessThan(0.95)
    for (let i = 0; i < hz && performer.clock.t < sit.seconds; i++) frame(dt)
    for (let i = 0; i < hz * 10; i++) {
      const w = frame(dt)
      if (w.lid !== 1 || w.lower !== 0 || w.yaw !== 0 || w.pitch !== 0) throw Error('Lost the seated pose')
    }
    expect(face.blinks).toBeGreaterThan(0)
    expect(face.blinks).toBe(idle.blinks)
    expect(frame(0).lid).toBe(1)
    performer.play(bow)
    expect(performer.playing).toBe(bow)
    expect(frame(dt).lid).toBe(1)
    for (let i = 1; i < hz; i++) frame(dt)
    expect(performer.clock.emote).toBe(sit)
    expect(face.weights).toEqual(idle.weights)
    for (let i = 0; i < hz && performer.clock.emote === sit; i++) frame(dt)
    expect(performer.clock.emote).toBe(bow)
    expect(face.weights).toEqual(idle.weights)
  } finally { dispose() }
})

it('reopens with the short walk-off fade', () => {
  const { state, performer, idle, frame, dispose } = setup()
  try {
    performer.clock.play(sit)
    for (let i = 0; i < 108; i++) frame(1 / 60)
    state.speed = 1.6
    const half = frame(EMOTE.cut / 2)
    expect(half.lid).toBeCloseTo((1 + idle.weights.lid) / 2)
    expect(frame(EMOTE.cut / 2)).toEqual(idle.weights)
    expect(performer.clock.active).toBe(false)
  } finally { dispose() }
})

it('reverses from a partial close when Meditate is tapped again mid-kneel', () => {
  const { performer, face, idle, frame, dispose } = setup()
  try {
    performer.clock.play(sit)
    for (let i = 0; i < 69; i++) frame(1 / 60)
    const partial = face.weights.lid
    performer.play(sit)
    expect(frame(1 / 60).lid).toBeLessThan(partial)
    for (let i = 0; i < 24; i++) frame(1 / 60)
    expect(face.weights).toEqual(idle.weights)
  } finally { dispose() }
})

it('leaves other heroes and combat reactions alone', () => {
  const { state, performer, face, idle, frame, dispose } = setup()
  try {
    performer.clock.play(sit)
    performer.before(2)
    const other = new FaceClock(42)
    expect(other.step(0.02, { ...state })).toEqual(original.call(new FaceClock(42), 0.02, state))
    expect(frame(0.02).lid).toBe(1)
    state.hits++
    expect(frame(0.02)).toEqual(idle.weights)
    expect(face.mood).toBe('flinch')
    state.alive = false
    expect(frame(0.02)).toEqual(idle.weights)
  } finally { dispose() }
})
