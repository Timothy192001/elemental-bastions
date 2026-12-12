import assert from 'node:assert/strict'
import { TELL, tellAlpha, tellColor, tellDelay, tellKind, tellLife, tellSeen } from './tells.ts'

assert.equal(tellKind(0.18), 'light')
assert.equal(tellKind(0.5), 'heavy')
assert.equal(tellKind(0.2, true), 'unblockable')
// the light glint shows 0.2 s before contact, the heavy 0.4 s
assert.ok(Math.abs(tellDelay('light', 0.5) - 0.3) < 1e-9)
assert.ok(Math.abs(tellDelay('heavy', 0.6) - 0.2) < 1e-9)
assert.equal(tellDelay('light', 0.1), 0)
// colours: element for lights, white heavies, gold unblockables
assert.equal(tellColor('light', 'fire'), 0xff7a2a)
assert.equal(tellColor('heavy', 'fire'), TELL.white)
assert.equal(tellColor('unblockable', 'air'), TELL.gold)
// alpha: in, out, zero after life; a feint flickers and dies
const life = tellLife('heavy', 0.6)
assert.ok(tellAlpha('heavy', 0.2, life) > 0.8)
assert.equal(tellAlpha('heavy', life + 0.01, life), 0)
assert.equal(tellAlpha('heavy', -0.1, life), 0)
const fa = [0.02, 0.05, 0.08, 0.11].map((t) => tellAlpha('feint', t, tellLife('feint', 1)))
assert.ok(Math.max(...fa) - Math.min(...fa) > 0.1, 'flickers')
assert.equal(tellAlpha('feint', TELL.feintLife, TELL.feintLife), 0)
// range
assert.equal(tellSeen(24, false), true)
assert.equal(tellSeen(26, false), false)
assert.equal(tellSeen(60, true), true)
console.log('tells ok')
