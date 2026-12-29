import { readFileSync } from 'node:fs'
import type { Object3D, SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { DRIVE } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'
import { Eyes } from '../src/features/astra-face-realism/motion.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import coverage from '../src/features/eye-blink-frame-coverage/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import timing from '../src/features/strike-blink-timing/register.ts'
import pairs from '../src/features/strike-double-blink/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const clockStep = FaceClock.prototype.step, eyeStep = Eyes.prototype.step
const cleanup: (() => void)[] = []
let root: Object3D

beforeAll(async () => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const bytes = readFileSync('public/models/forge/fighters/air.glb')
  root = (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')).scene
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
})
afterAll(() => { vi.unstubAllGlobals() })

function mount(phase = 'play') {
  const ctx = { phase, mode: 'duel' } as FeatureContext
  for (const p of [realism, coverage, timing, pairs]) cleanup.push(p.mount!(ctx) as () => void)
}

afterEach(() => {
  for (const stop of cleanup.splice(0).reverse()) stop()
  vi.restoreAllMocks()
  expect(FaceClock.prototype.step).toBe(clockStep)
  expect(Eyes.prototype.step).toBe(eyeStep)
})

// Seed 1 naturally pairs the first blink. Start the next blow 180 ms
// later, in the open interval between sweeps.
function ready() {
  const face = HeroFace.find(root, 1)!
  cleanup.push(() => face.dispose())
  const clock = face.clock
  const s = makeCaptainState()
  const tick = (frame = dt) => clock.step(frame, s).lid
  clock['nextBlink'] = 0
  tick()
  expect(tick(0.06)).toBe(1)
  expect(tick(0.12)).toBeLessThan(0.3)
  s.comboStep = 0
  s.comboDur = COMBOS.earth[0].dur
  return { clock, s, tick }
}

it.each([24, 30, 60, 120])('keeps the second sweep clear of every contact at %i Hz', hz => {
  mount()
  const frame = 1 / hz
  for (const chain of [...Object.values(COMBOS), [DRIVE.swing]]) {
    chain.forEach((hit, step) => {
      const { clock, s, tick } = ready()
      s.comboStep = step
      s.comboDur = hit.dur
      for (s.comboT = 0; s.comboT < hit.hitAt; s.comboT += frame) expect(tick(frame)).toBeLessThan(0.3)
      s.comboT = hit.hitAt
      expect(tick(frame)).toBeLessThan(0.3)
      s.comboT += frame
      expect(tick(0)).toBeLessThan(0.3)
      let peaks = 0, closed = false
      for (; s.comboT < hit.dur; s.comboT += frame) {
        const lid = tick(frame)
        if (!closed && lid > 0.95) peaks++
        closed = lid > 0.95
      }
      expect(peaks).toBe(1)
      expect(clock.weights.lid).toBeLessThan(0.3)
      expect(clock.blinks).toBe(1)
    })
  }
})

it('releases on cancellation and does not interrupt a second sweep in progress', () => {
  mount()
  const { s, tick } = ready()
  expect(tick(0.1)).toBeLessThan(0.3)
  s.comboStep = -1
  expect(tick(0.03)).toBeGreaterThan(0.6)
  s.comboStep = 0
  expect(tick(0.03)).toBe(1)
  expect(tick(0.1)).toBeLessThan(0.3)
})

it('lets a fresh hit replace a pending sweep without replaying it', () => {
  mount()
  const { clock, s, tick } = ready()
  tick(0.1)
  s.hits++
  tick()
  expect(clock.mood).toBe('flinch')
  expect(clock.blinks).toBe(2)
  expect(tick(0.06)).toBe(1)
  s.comboStep = -1
  tick(0.1)
  for (let i = 0; i < 20; i++) expect(tick()).toBeLessThan(0.6)
})

it('shows a closed frame when recovery skips the peak without extending the sweep', () => {
  mount()
  const { clock, s, tick } = ready()
  expect(tick(0.1)).toBeLessThan(0.3)
  s.comboT = COMBOS.earth[0].hitAt + 0.01
  expect(tick(0.1)).toBe(1)
  expect(clock.weights.lower).toBe(0)
  expect(tick(0.045)).toBeLessThan(0.3)
})

it('does not replay a pair after a long stall', () => {
  mount()
  const { s, tick } = ready()
  tick(0.1)
  tick(0.5)
  s.comboStep = -1
  expect(tick(0.06)).toBeLessThan(0.3)
})

it.each(['menu', 'play'])('keeps the original pair outside a known strike in %s', phase => {
  mount(phase)
  const { s, tick } = ready()
  if (phase === 'play') s.comboDur = 0.99
  expect(tick(0.13)).toBe(1)
})

it('does not create a second sweep with reduced motion', () => {
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  mount()
  const { s, tick } = ready()
  expect(tick(0.13)).toBeLessThan(0.3)
  s.comboStep = -1
  expect(tick(0.06)).toBeLessThan(0.3)
})
