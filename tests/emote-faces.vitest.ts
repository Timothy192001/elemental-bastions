import { Group } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { FACES, layFace } from '../src/features/emote-faces/faces.ts'
import { NEAR, NearCamera } from '../src/features/emote-faces/near.ts'
import plugin from '../src/features/emote-faces/register.ts'
import * as settings from '../src/game/settings.ts'
import { ALL_EMOTES, emotesOf, type EmoteId } from '../src/features/hero-emotes/emotes.ts'
import { EMOTE, Performer } from '../src/features/hero-emotes/performer.ts'
import emotes from '../src/features/hero-emotes/register.ts'
import { CHANNELS, restWeights } from '../src/features/hero-facial-expressions/face-shape.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = FaceClock.prototype.step
const { update, cameraSpot } = BaseWalker.prototype
const played = ALL_EMOTES.filter(e => !e.stay)

afterEach(() => {
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(original)
  expect(BaseWalker.prototype.update).toBe(update)
  expect(BaseWalker.prototype.cameraSpot).toBe(cameraSpot)
})

function setup(mode = 'city') {
  const state = Object.assign(makeCaptainState(), { calm: true })
  const performer = new Performer({ state, root: new Group(), captain: { root: new Group() }, stance: { update: () => false } })
  vi.spyOn(emotes, 'stage', 'get').mockReturnValue({ performer, wheel: null })
  const face = new FaceClock(42)
  const idle = new FaceClock(42)
  const off = plugin.mount!({ mode } as FeatureContext)
  const frame = (dt: number) => {
    performer.before(dt)
    original.call(idle, dt, state)
    return face.step(dt, state)
  }
  return { state, performer, face, idle, frame, dispose() { off?.(); performer.dispose() } }
}

it('has a face for each emote that ends by itself, in time with it', () => {
  expect(Object.keys(FACES).sort()).toEqual(played.map(e => e.id).sort())
  for (const e of played) {
    const keys = FACES[e.id]!
    expect(keys[0][0]).toBe(0)
    expect(keys[keys.length - 1][0]).toBe(e.seconds)
    for (let i = 1; i < keys.length; i++) expect(keys[i][0]).toBeGreaterThan(keys[i - 1][0])
  }
})

it.each(played.map(e => [e.id, e.seconds] as const))('%s: stays within what a face can do, and never jumps', (id, seconds) => {
  const w = restWeights()
  let was: number[] | null = null
  for (let t = 0; t <= seconds; t += 1 / 60) {
    layFace(w, id, t, 1, 0)
    for (const c of CHANNELS) {
      const most = c === 'yaw' ? 0.17 : c === 'pitch' ? 0.08 : 1
      expect(Math.abs(w[c])).toBeLessThanOrEqual(most + 1e-6)
    }
    expect(w.lid + w.lower).toBeLessThanOrEqual(1 + 1e-6)
    const now = CHANNELS.map(c => w[c])
    if (was) for (let i = 0; i < now.length; i++) expect(Math.abs(now[i] - was[i])).toBeLessThan(0.11)
    was = now
  }
})

const at = (id: EmoteId, t: number, blink = 0) => {
  const w = restWeights()
  layFace(w, id, t, 1, blink)
  return w
}

it('shows what each one is about', () => {
  expect(at('bow', 1.2).pitch).toBeLessThan(-0.05)
  expect(at('bow', 1.2).lid).toBeGreaterThan(0.6)
  expect(at('salute', 0.55).jaw).toBeGreaterThan(0.4)
  expect(at('salute', 2.4).smileR).toBeGreaterThan(0.5)
  expect(at('flex', 1.8).knit).toBeGreaterThan(0.9)
  expect(at('flex', 1.25).knit).toBeLessThan(0.3)
  expect(at('flex', 2.6).smileR).toBeGreaterThan(0.9)
  expect(at('tidal-sweep', 0.65).yaw).toBeGreaterThan(0.1)
  expect(at('tidal-sweep', 1.65).yaw).toBeLessThan(-0.1)
  expect(at('open-sky', 1.8).lid).toBe(1)
  expect(at('open-sky', 1.8).lower).toBe(0)
  // a blink in the middle of one still shuts the eye
  expect(at('flex', 1.25, 1).lid).toBe(1)
})

it.each([30, 60, 120])('comes and goes with the emote at %i Hz, and leaves the calm face as it was', hz => {
  for (const faction of ['flame', 'tide', 'stone', 'gale'] as const) for (const e of emotesOf(faction)) {
    if (e.stay) continue
    const { performer, face, idle, frame, dispose } = setup()
    try {
      performer.play(e)
      expect(frame(1 / hz)).toEqual(idle.weights)
      let most = 0
      for (let i = 0; i < hz * (e.seconds + 1.5); i++) {
        const w = frame(1 / hz)
        for (const c of CHANNELS) most = Math.max(most, Math.abs(w[c] - idle.weights[c]))
      }
      expect(most).toBeGreaterThan(0.4)
      expect(performer.clock.active).toBe(false)
      expect(face.weights).toEqual(idle.weights)
      expect(face.blinks).toBe(idle.blinks)
    } finally { dispose() }
  }
})

it('lets go when the hero walks off', () => {
  const { state, performer, idle, frame, dispose } = setup()
  try {
    performer.clock.play(emotesOf('stone')[3])
    for (let i = 0; i < 51; i++) frame(1 / 60)
    expect(frame(1 / 60).knit).toBeGreaterThan(0.8)
    state.speed = 1.6
    frame(EMOTE.cut / 2)
    expect(frame(EMOTE.cut / 2)).toEqual(idle.weights)
  } finally { dispose() }
})

it('leaves other people, blows, defeat and other modes alone', () => {
  const { state, performer, face, idle, frame, dispose } = setup()
  try {
    performer.clock.play(emotesOf('stone')[3])
    performer.before(0.85)
    expect(new FaceClock(42).step(0.02, { ...state })).toEqual(original.call(new FaceClock(42), 0.02, state))
    expect(frame(0.02).knit).toBeGreaterThan(0.8)
    state.hits++
    expect(frame(0.02)).toEqual(idle.weights)
    expect(face.mood).toBe('flinch')
    state.alive = false
    expect(frame(0.02)).toEqual(idle.weights)
  } finally { dispose() }
  const fight = setup('duel')
  try {
    fight.performer.clock.play(emotesOf('stone')[3])
    fight.performer.before(0.85)
    expect(fight.frame(0.02)).toEqual(fight.idle.weights)
  } finally { fight.dispose() }
})

const far = (c: { x: number; y: number; z: number; aimX: number; aimY: number; aimZ: number }) => Math.hypot(c.x - c.aimX, c.y - c.aimY, c.z - c.aimZ)
const walk = () => new BaseWalker({ colliders: [], points: [], spawn: { x: 3, z: -2, yaw: 0.4 } } as unknown as ConstructorParameters<typeof BaseWalker>[0])

it('the camera comes near for an emote, looks the same way, and goes back where it was', () => {
  const { performer, dispose } = setup()
  try {
    const walker = walk()
    const frame = () => {
      performer.before(1 / 60)
      walker.update(1 / 60, noInput())
      // (asked twice in a frame it says the same)
      expect(walker.cameraSpot()).toEqual(walker.cameraSpot())
      return [walker.cameraSpot(), cameraSpot.call(walker)] as const
    }
    for (let i = 0; i < 30; i++) { const [a, b] = frame(); expect(a).toEqual(b) }
    performer.play(emotesOf('gale')[3])
    const wide = far(frame()[1])
    expect(wide).toBeGreaterThan(5)
    let was = wide
    for (let i = 0; i < 90; i++) {
      const [a, b] = frame()
      // a glide, and always on the line from the hero to where the camera would be
      expect(Math.abs(far(a) - was)).toBeLessThan(0.16)
      was = far(a)
      expect((a.x - a.aimX) * (b.z - b.aimZ)).toBeCloseTo((a.z - a.aimZ) * (b.x - b.aimX), 6)
      expect(a.aimY).toBe(b.aimY)
    }
    expect(was).toBeCloseTo(NEAR.far, 1)
    for (let i = 0; i < 60 * 6; i++) frame()
    const [a, b] = frame()
    expect(a).toEqual(b)
  } finally { dispose() }
})

it('stays where it was with Reduce Motion', () => {
  const now = settings.getSettings()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...now, reduceMotion: true })
  const { performer, face, dispose } = setup()
  try {
    const walker = walk()
    performer.clock.play(emotesOf('flame')[3])
    for (let i = 0; i < 60; i++) walker.update(1 / 60, noInput())
    expect(walker.cameraSpot()).toEqual(cameraSpot.call(walker))
    performer.before(0.85)
    expect(face.step(0.02, performer.hero.state as Parameters<FaceClock['step']>[1]).knit).toBeGreaterThan(0.8)
  } finally { dispose() }
})

it('looks down at whoever kneels, and leaves a camera that is near already', () => {
  const near = new NearCamera()
  const spot = (r: number) => ({ x: 0, y: 1.45, z: r, aimX: 0, aimY: 1.45, aimZ: 0 })
  for (let i = 0; i < 120; i++) near.step(true, true, 1 / 60)
  const c = spot(5)
  near.apply(c)
  expect(c.z).toBeCloseTo(NEAR.far, 2)
  expect(c.aimY).toBeCloseTo(1.45 - NEAR.kneel, 2)
  const close = spot(1.2)
  near.apply(close)
  expect(close.z).toBe(1.2)
})
