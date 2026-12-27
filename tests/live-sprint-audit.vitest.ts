import { createRequire } from 'node:module'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// Importing the tool must stay browser-free. The default suite needs no build,
// reference files, Playwright, or open port.
const { measure, asset } = createRequire(import.meta.url)('../tools/shots/live-sprint-audit.cjs')
type Frame = Record<string, number | number[]>

// Two knee passes 16 ticks apart, moving along X. One low, sliding
// left hold, one low forward swing, one airborne window.
function track(): Frame[] {
  return Array.from({ length: 32 }, (_, i) => {
    const x = i / 10
    const lift = i >= 12 && i < 15
    const lead = Math.sin((i - 5) * Math.PI / 8)
    const frame: Frame = {
      root: [x, 0, 2], pelvis: [x, lift ? 1.1 : 1, 2], neck_01: [x + 0.5, lift ? 1.6 : 1.5, 2],
      left: i >= 8 && i <= 11 ? 0 : 0.1, right: lift ? 0.06 : 0,
    }
    for (const s of ['l', 'r']) {
      frame['thigh_' + s] = [x, 1, 2]
      frame['calf_' + s] = [x + (s === 'r' ? lead : -lead), 0.75, 2]
      frame['ball_' + s] = [s === 'l' ? x / 10 : x, 0.1, 2]
      frame['upperarm_' + s] = [x, 1.5, 2]
      frame['lowerarm_' + s] = [x, 1.2, 2]
      frame['hand_' + s] = [x + 0.3, 1.2, 2]
    }
    return frame
  })
}

it('brackets one full stride, measures both soles and projects along travel', () => {
  const frames = track()
  const report = measure(frames, 30)
  expect(report).toEqual(measure(track(), 30))
  expect(report.ticks).toEqual([5, 7, 9, 11, 13, 15, 17, 19])
  expect(report.flight).toBe(true)
  expect(report.flightTicks).toBe(3)
  expect(report.clearanceM).toBe(0.06)
  expect(report.strideM).toBeCloseTo(1.6)
  expect(report.speedMps).toBeCloseTo(3)
  expect(report.pelvisRangeM).toBeCloseTo(0.1)
  expect(report.peakKneeAboveHipM).toBe(-0.25)
  expect(report.elbowDeg).toEqual([90, 90])
  for (const angle of report.leanDeg) expect(angle).toBeCloseTo(45)
  expect(report.slideRatio).toBeCloseTo(0.1)
  expect(report.stanceIntervals).toBe(3)
})

it('requires simultaneous clearance, and never reports a missing hold as zero slide', () => {
  const frames = track()
  for (const f of frames) {
    f.right = 0
    f.left = 0.2
  }
  expect(measure(frames, 30)).toMatchObject({ flight: false, slideM: null, slideRatio: null })
})

it('uses the nearest tick to each eighth on a non-divisible stride and removes changes in floor height', () => {
  const frames = track()
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    const x = i / 10
    const lead = Math.sin((i - 5) * 2 * Math.PI / 18)
    f.calf_r = [x + lead, 0.75, 2]
    f.calf_l = [x - lead, 0.75, 2]
    for (const p of Object.values(f)) if (Array.isArray(p)) p[1] += x
  }
  const report = measure(frames, 30)
  expect(report.period).toBeCloseTo(18)
  expect(report.pelvisRangeM).toBeCloseTo(0.1)
  expect(new Set(report.ticks).size).toBe(8)
  report.ticks.forEach((tick: number, i: number) => {
    expect(Math.abs(tick - 5 - 18 * i / 8)).toBeLessThanOrEqual(0.5)
  })
})

it('rejects incomplete, non-finite, uneven or stationary recordings', () => {
  expect(() => measure(track().slice(0, 20), 30)).toThrow(/stride/)
  const frames = track()
  frames[2].left = NaN
  expect(() => measure(frames, 30)).toThrow(/soles/)
  frames[2].left = 0
  frames[2].root = [100, 0, 0]
  expect(() => measure(frames, 30)).toThrow(/travel/)
  frames.at(-1)!.root = frames[0].root
  expect(() => measure(frames, 30)).toThrow(/Stationary/)
})

it('limits routed URLs to files inside the build, even with encoded paths and symlinks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stride-'))
  try {
    const build = join(dir, 'dist')
    mkdirSync(build)
    writeFileSync(join(build, 'index.html'), 'ok')
    writeFileSync(join(dir, 'dist-other'), 'private')
    symlinkSync('../dist-other', join(build, 'other'))
    const site = 'http://127.0.0.1:47430/'
    expect(asset(build, site)).toBe(join(build, 'index.html'))
    for (const url of [site + '..%2fdist-other', site + 'other', site + '%ff', 'https://example.org/', 'file:///']) {
      expect(asset(build, url)).toBeNull()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
