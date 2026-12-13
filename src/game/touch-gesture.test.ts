import assert from 'node:assert/strict'
import { GESTURE, elementAct, jumpAct, punchAct, readGesture, swipeDir } from './touch-gesture.ts'

// A quick still tap is a tap; held still long enough it is a hold; until then it waits.
assert.equal(readGesture(0, 0, 0.05, true), 'tap')
assert.equal(readGesture(3, -4, 0.05, false), 'wait')
assert.equal(readGesture(3, -4, GESTURE.hold, false), 'hold')
// A small wobble is still a tap.
assert.equal(readGesture(GESTURE.swipe - 2, 0, 0.08, true), 'tap')

// Swipes, by the main direction (screen y grows downward).
assert.equal(readGesture(30, 5, 0.05, false), 'right')
assert.equal(readGesture(-30, 8, 0.05, false), 'left')
assert.equal(readGesture(4, -30, 0.05, false), 'up')
assert.equal(readGesture(-6, 30, 0.05, false), 'down')
// A swipe counts even if the finger was held a moment first, and on release.
assert.equal(readGesture(0, -40, 0.5, true), 'up')
assert.equal(swipeDir(10, -10.5), 'up')

// The Jump button's swipes: every move it replaces is there.
assert.equal(jumpAct('tap'), 'jump')
assert.equal(jumpAct('hold'), 'jump')
assert.equal(jumpAct('left'), 'dodgeLeft')
assert.equal(jumpAct('right'), 'dodgeRight')
assert.equal(jumpAct('up'), 'dash')
assert.equal(jumpAct('down'), 'block')
assert.equal(jumpAct('wait'), null)

// The element button: tap fires, up / down steps the move.
assert.equal(elementAct('tap'), 'fire')
assert.equal(elementAct('hold'), 'fire')
assert.equal(elementAct('up'), 'next')
assert.equal(elementAct('down'), 'prev')
assert.equal(elementAct('left'), null)

// combat-depth 11: Punch: tap light, swipe up heavy, hold bend
assert.equal(punchAct('tap'), 'light')
assert.equal(punchAct('up'), 'heavy')
assert.equal(punchAct('hold'), 'bend')
assert.equal(punchAct('down'), null)
console.log('touch-gesture tests passed')

// Step 40.1: taps and flicks on the look area
{
  const { readLookTouch } = await import('./touch-gesture.ts')
  assert.equal(readLookTouch(2, 3, 0.1, 5), 'tap')
  assert.equal(readLookTouch(80, 10, 0.15, 82), 'right')
  assert.equal(readLookTouch(-70, 5, 0.12, 71), 'left')
  assert.equal(readLookTouch(80, 10, 0.6, 82), 'look', 'slow drag looks')
  assert.equal(readLookTouch(40, 60, 0.15, 75), 'look', 'mostly up / down is not a flick')
  assert.equal(readLookTouch(4, 4, 0.5, 8), 'look', 'a long press is not a tap')
  console.log('touch look tests passed')
}
