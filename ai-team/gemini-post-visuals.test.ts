import { describe, expect, it } from 'vitest'
import { ownerColor, progressColor, ringFillFraction } from './post-visuals'

describe('ownerColor', () => {
  it('returns distinct colors for team 0 (blue), team 1 (red), and neutral (-1)', () => {
    expect(ownerColor(0)).toBe(0x3b9eff)
    expect(ownerColor(1)).toBe(0xff4757)
    expect(ownerColor(-1)).toBe(0x9aa5b4)
    expect(new Set([ownerColor(0), ownerColor(1), ownerColor(-1)]).size).toBe(3)
  })
})

describe('progressColor', () => {
  it('returns blue for positive progress, red for negative, and neutral near zero', () => {
    expect(progressColor(0.5)).toBe(ownerColor(0))
    expect(progressColor(-0.5)).toBe(ownerColor(1))
    expect(progressColor(0)).toBe(ownerColor(-1))
    expect(progressColor(0.0001)).toBe(ownerColor(-1))
    expect(progressColor(-0.0001)).toBe(ownerColor(-1))
  })
})

describe('ringFillFraction', () => {
  it('uses capture magnitude when progress is active and clamps to [-1, 1]', () => {
    expect(ringFillFraction(0.25, -1)).toBeCloseTo(0.25)
    expect(ringFillFraction(-0.75, 0)).toBeCloseTo(0.75)
    expect(ringFillFraction(1.8, 1)).toBe(1)
    expect(ringFillFraction(-2.4, -1)).toBe(1)
  })

  it('falls back to full ring for owned posts and empty ring for neutral idle posts', () => {
    expect(ringFillFraction(0, 0)).toBe(1)
    expect(ringFillFraction(0, 1)).toBe(1)
    expect(ringFillFraction(0, -1)).toBe(0)
  })
})
