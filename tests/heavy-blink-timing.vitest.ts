import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { heavyMove } from '../src/game/heavy.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'
import timing from '../src/features/heavy-blink-timing/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { NO_CUE } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'

const lib = fighter('fire')
const ctx = { phase: 'play', paused: false } as FeatureContext
const update = MotionDrive.prototype.update
const draw = HeroFace.prototype.update
let stop: () => void
beforeEach(() => { stop = timing.mount!(ctx) as () => void })
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(HeroFace.prototype.update).toBe(draw)
})

function strike(move = heavyMove('fire', 'neutral')) {
  const hero = new TestHero(lib, false)
  const s = hero.state
  // Use the real face clock and drive without uploading any vertices.
  const face: HeroFace = Reflect.construct(HeroFace, [hero.drive.body.root, [], 14])
  const clock = face.clock
  const cue = { ...NO_CUE }
  face.update(1 / 60, s)
  s.cast = move.clip
  s.castLead = move.startup
  function tick(dt = 1 / 60) {
    hero.frame(0, 0, false, dt)
    face.update(dt, s, cue)
    s.cast = ''
  }
  clock['nextBlink'] = 0
  return { hero, clock, tick, s, face, cue }
}

it.each([24, 30, 60, 120])('waits through the displayed contact then blinks once at %i Hz', hz => {
  for (const kind of ['neutral', 'rising', 'breaker', 'ender', 'surge'] as const) {
    const move = heavyMove(kind === 'neutral' ? 'earth' : 'fire', kind)
    const { tick, clock, hero } = strike(move)
    const dt = 1 / hz
    clock['nextBlink'] = move.startup - 0.12
    for (let i = 0; i <= Math.floor(move.startup * hz); i++) tick(dt)
    expect(hero.drive.casting).toBe(true)
    expect(clock.blinks).toBe(0)
    tick(dt)
    expect(clock.blinks).toBe(1)
    for (let i = 0; i < hz / 2; i++) tick(dt)
    expect(clock.blinks).toBe(1)
    expect(clock.blink).toBe(0)
  }
})

it('allows a full pair early in a long wind-up and leaves a blink in progress alone', () => {
  const { tick, clock } = strike(heavyMove('earth', 'neutral'))
  for (let i = 0; i < 8; i++) tick()
  expect(clock.blinks).toBe(1)
  expect(clock.blink).toBeGreaterThan(0.9)
})

it('uses the current drive, even with shared input, a frozen frame and a cancelled strike', () => {
  const { tick, clock, face, s } = strike()
  tick()
  face.update(0, s)
  expect(clock.blinks).toBe(0)
  const other = strike()
  other.face.update(1 / 60, s)
  expect(other.clock.blinks).toBe(1)
  s.dodged = true
  tick()
  expect(clock.blinks).toBe(1)
})

it('lets a hit spend the pending blink immediately', () => {
  const { tick, cue, clock } = strike()
  tick()
  cue.blows++
  tick()
  expect(clock.mood).toBe('flinch')
  expect(clock.blinks).toBe(1)
  for (let i = 0; i < 40; i++) tick()
  expect(clock.blinks).toBe(1)
})

it('ignores other uses of the clip, victory, previews and reduced motion', () => {
  const skill = strike({ ...heavyMove('fire', 'neutral'), startup: 0.1 })
  skill.tick()
  expect(skill.clock.blinks).toBe(1)
  const victory = strike()
  victory.cue.won = true
  victory.tick()
  expect(victory.clock.blinks).toBe(1)
  stop()
  stop = timing.mount!({ ...ctx, phase: 'menu' }) as () => void
  const preview = strike()
  preview.tick()
  expect(preview.clock.blinks).toBe(1)
  stop()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  stop = timing.mount!(ctx) as () => void
  const quiet = strike()
  quiet.tick()
  expect(quiet.clock.blinks).toBe(1)
})
