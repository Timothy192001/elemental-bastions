import assert from 'node:assert/strict'
import {
  CALLOUT_LIMITS,
  FACTION_TINTS,
  ORBIT_CONFIG,
  SLOWMO_CONFIG,
  beginOrbit,
  buildSummaryRows,
  calloutLife,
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
  resetLedger,
  stepLedger,
  stepOrbit,
  stepSlowMo,
  triggerSlowMo,
} from './rules.ts'
import plugin from './register.ts'

// 1. Plugin metadata
assert.equal(plugin.id, 'battle-cinematics')
assert.equal(typeof plugin.label, 'string')
assert.equal(typeof plugin.mount, 'function')
assert.equal(typeof plugin.update, 'function')
assert.equal(typeof plugin.onModeChange, 'function')

// 2. Callout classification, formatting, faction tints, and motion
for (const el of ['fire', 'water', 'earth', 'air'] as const) {
  assert.ok(FACTION_TINTS[el].fill.startsWith('#'))
  assert.ok(FACTION_TINTS[el].edge.startsWith('#'))
}
assert.equal(classifyCallout(18), 'hit')
assert.equal(classifyCallout(36), 'crit')
assert.equal(classifyCallout(12, { heavy: true }), 'crit')
assert.equal(classifyCallout(0, { parry: true }), 'parry')
assert.equal(classifyCallout(0, { ko: true }), 'ko')
assert.equal(formatCalloutLabel('hit', 24), '24')
assert.equal(formatCalloutLabel('crit', 48), '48!')
assert.equal(formatCalloutLabel('parry', 0), 'PARRY')
assert.equal(formatCalloutLabel('ko', 0), 'KO!')
assert.ok(calloutLife('ko') > calloutLife('hit'))
assert.equal(isPhoneViewport(390, 844), true)
assert.equal(isPhoneViewport(844, 390), true)
assert.equal(isPhoneViewport(1280, 720), false)

const motion = { rise: 0, scale: 1, alpha: 1 }
calloutMotion(0.03, CALLOUT_LIMITS.lifeCrit, 'crit', motion)
assert.ok(motion.scale > 1.0, 'crit callout pops in scale')
assert.equal(motion.alpha, 1)
calloutMotion(CALLOUT_LIMITS.lifeCrit, CALLOUT_LIMITS.lifeCrit, 'crit', motion)
assert.equal(motion.alpha, 0)
assert.ok(motion.rise > 40)

// 3. Slow-mo finisher pulse (~0.35s)
{
  const sm = createSlowMoPulse()
  assert.equal(stepSlowMo(sm, 0.016, false), 1)
  assert.equal(triggerSlowMo(sm, true), false, 'respects reduceMotion')
  assert.equal(triggerSlowMo(sm, false), true)
  assert.equal(triggerSlowMo(sm, false), false, 'respects cooldown')
  const startScale = stepSlowMo(sm, 0.05, false)
  assert.ok(startScale <= SLOWMO_CONFIG.minScale + 0.01, 'hits deep slow-mo early')
  stepSlowMo(sm, 0.1, false)
  const midScale = stepSlowMo(sm, 0.08, false)
  assert.ok(midScale > SLOWMO_CONFIG.minScale && midScale < 1, 'eases smoothly back toward 1')
  stepSlowMo(sm, 0.1, false)
  const endScale = stepSlowMo(sm, 0.05, false)
  assert.equal(endScale, 1, 'returns to full speed after ~0.35s')
}

// 4. Victory/defeat camera orbit around hero + surviving squad
{
  const center = { x: 0, y: 0, z: 0 }
  const hero = { x: 10, y: 0, z: 10 }
  const allies = [{ x: 14, y: 0, z: 10 }, { x: 10, y: 0, z: 14 }]
  computeSquadCenter(hero, allies, allies.length, center)
  assert.ok(center.x > 10 && center.x < 12, 'hero-biased X centroid')
  assert.ok(center.z > 10 && center.z < 12, 'hero-biased Z centroid')

  const orb = createOrbitState()
  beginOrbit(orb, 'win', { x: 10, y: 3, z: 16 }, { x: 0, y: -0.2, z: -1 }, center)
  const eye1 = { x: 0, y: 0, z: 0 }
  const aim1 = { x: 0, y: 0, z: 0 }
  const eye2 = { x: 0, y: 0, z: 0 }
  const aim2 = { x: 0, y: 0, z: 0 }
  const flatGround = () => 0
  stepOrbit(orb, 0.1, center, false, flatGround, null, eye1, aim1)
  stepOrbit(orb, 0.1, center, false, flatGround, null, eye2, aim2)
  assert.ok(eye1.y >= ORBIT_CONFIG.minClearance, 'stays above ground')
  assert.ok(Math.hypot(eye2.x - eye1.x, eye2.z - eye1.z) > 0.01, 'orbits smoothly over time')
}

// 5. Match-summary ledger & rows
{
  const l = createMatchLedger()
  recordHit(l, 25, false)
  recordHit(l, 42, true)
  recordHit(l, 38, true)
  recordParry(l)
  recordEnemyDefeated(l)
  recordWaveCleared(l, 2)
  stepLedger(l, 0.05, true)
  stepLedger(l, 0.05, true)
  assert.equal(l.damageDealt, 105)
  assert.equal(l.hitsLanded, 3)
  assert.equal(l.bestCombo, 3)
  assert.equal(l.crits, 2)
  assert.equal(l.parries, 1)
  assert.equal(l.enemiesDefeated, 1)
  assert.equal(l.wavesCleared, 2)
  assert.equal(formatDuration(125), '2:05')

  const rows = buildSummaryRows(l)
  assert.equal(rows.length, 5)
  assert.equal(rows[0].value, '105')
  assert.equal(rows[1].value, '3')
  assert.equal(rows[1].sub, '3x best')
  assert.equal(rows[2].value, '1')
  assert.equal(rows[3].value, '2')

  // Combo timer expires after COMBO_WINDOW_SEC
  for (let i = 0; i < 30; i++) stepLedger(l, 0.1, true)
  assert.equal(l.currentCombo, 0)
  assert.equal(l.bestCombo, 3)

  resetLedger(l)
  assert.equal(l.damageDealt, 0)
  assert.equal(l.wavesCleared, 0)
}

console.log('battle-cinematics: ok')
