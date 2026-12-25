import { describe, expect, it } from 'vitest'
import {
  CALLOUT_LIMITS,
  ORBIT_CONFIG,
  SLOWMO_CONFIG,
  beginOrbit,
  buildSummaryRows,
  calloutMotion,
  classifyCallout,
  computeSquadCenter,
  createMatchLedger,
  createOrbitState,
  createSlowMoPulse,
  formatCalloutLabel,
  formatDuration,
  isPhoneViewport,
  recordEnemyDefeated,
  recordHit,
  recordParry,
  recordWaveCleared,
  stepLedger,
  stepOrbit,
  stepSlowMo,
  triggerSlowMo,
} from '../src/features/battle-cinematics/rules.ts'
import plugin from '../src/features/battle-cinematics/register.ts'

describe('battle-cinematics', () => {
  it('exports a valid feature plugin', () => {
    expect(plugin.id).toBe('battle-cinematics')
    expect(plugin.label.length).toBeGreaterThan(0)
    expect(typeof plugin.mount).toBe('function')
    expect(typeof plugin.update).toBe('function')
    expect(typeof plugin.onModeChange).toBe('function')
  })

  it('classifies and formats hit, crit, parry, and KO callouts', () => {
    expect(classifyCallout(15)).toBe('hit')
    expect(classifyCallout(CALLOUT_LIMITS.critThreshold)).toBe('crit')
    expect(classifyCallout(10, { heavy: true })).toBe('crit')
    expect(classifyCallout(0, { parry: true })).toBe('parry')
    expect(classifyCallout(0, { ko: true })).toBe('ko')

    expect(formatCalloutLabel('hit', 19)).toBe('19')
    expect(formatCalloutLabel('crit', 55)).toBe('55!')
    expect(formatCalloutLabel('parry', 0)).toBe('PARRY')
    expect(formatCalloutLabel('ko', 0)).toBe('KO!')

    expect(isPhoneViewport(390, 844)).toBe(true)
    expect(isPhoneViewport(844, 390)).toBe(true)
    expect(isPhoneViewport(1440, 900)).toBe(false)

    const out = { rise: 0, scale: 1, alpha: 1 }
    calloutMotion(0.04, CALLOUT_LIMITS.lifeCrit, 'crit', out)
    expect(out.scale).toBeGreaterThan(1)
    expect(out.alpha).toBe(1)
    calloutMotion(CALLOUT_LIMITS.lifeCrit, CALLOUT_LIMITS.lifeCrit, 'crit', out)
    expect(out.alpha).toBe(0)
  })

  it('runs a ~0.35s slow-mo finisher pulse and respects reduceMotion', () => {
    const sm = createSlowMoPulse()
    expect(SLOWMO_CONFIG.duration).toBeCloseTo(0.35, 2)
    expect(triggerSlowMo(sm, true)).toBe(false)
    expect(triggerSlowMo(sm, false)).toBe(true)
    expect(triggerSlowMo(sm, false)).toBe(false)

    const s1 = stepSlowMo(sm, 0.05, false)
    expect(s1).toBeLessThanOrEqual(SLOWMO_CONFIG.minScale + 0.01)
    stepSlowMo(sm, 0.1, false)
    const s2 = stepSlowMo(sm, 0.08, false)
    expect(s2).toBeGreaterThan(SLOWMO_CONFIG.minScale)
    expect(s2).toBeLessThan(1)
    stepSlowMo(sm, 0.1, false)
    const s3 = stepSlowMo(sm, 0.05, false)
    expect(s3).toBe(1)
  })

  it('smoothly orbits around the hero and surviving squad above ground', () => {
    const center = { x: 0, y: 0, z: 0 }
    const hero = { x: 4, y: 0, z: 6 }
    const allies = [{ x: 8, y: 0, z: 6 }, { x: 4, y: 0, z: 10 }]
    computeSquadCenter(hero, allies, allies.length, center)
    expect(center.x).toBeGreaterThan(4)
    expect(center.z).toBeGreaterThan(6)

    const orb = createOrbitState()
    beginOrbit(orb, 'win', { x: 4, y: 2.5, z: 12 }, { x: 0, y: -0.1, z: -1 }, center)
    const eyeA = { x: 0, y: 0, z: 0 }
    const aimA = { x: 0, y: 0, z: 0 }
    const eyeB = { x: 0, y: 0, z: 0 }
    const aimB = { x: 0, y: 0, z: 0 }
    stepOrbit(orb, 0.1, center, false, () => 0, null, eyeA, aimA)
    stepOrbit(orb, 0.1, center, false, () => 0, null, eyeB, aimB)
    expect(eyeA.y).toBeGreaterThanOrEqual(ORBIT_CONFIG.minClearance)
    expect(Math.hypot(eyeB.x - eyeA.x, eyeB.z - eyeA.z)).toBeGreaterThan(0.01)
  })

  it('tracks match-summary stats cleanly across combat and waves', () => {
    const ledger = createMatchLedger()
    recordHit(ledger, 20, false)
    recordHit(ledger, 40, true)
    recordParry(ledger)
    recordEnemyDefeated(ledger)
    recordWaveCleared(ledger, 3)
    stepLedger(ledger, 0.1, true)
    const rows = buildSummaryRows(ledger)
    expect(rows.map((r) => r.id)).toEqual(['damage', 'hits', 'kills', 'waves', 'time'])
    expect(rows[0].value).toBe('60')
    expect(rows[0].sub).toBe('1 parries')
    expect(rows[1].value).toBe('2')
    expect(rows[1].sub).toBe('2x best')
    expect(rows[2].value).toBe('1')
    expect(rows[3].value).toBe('3')
    expect(formatDuration(95)).toBe('1:35')
  })
})
