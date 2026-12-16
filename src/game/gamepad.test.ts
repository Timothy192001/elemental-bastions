import assert from 'node:assert/strict'
import { BUTTON, PAD, PAD_MAP, padStyle, padCard, PAD_NAMES, actionDown, actionPressed, deadzone, isDown, lookCurve, navDir, navPick, navRepeat } from './gamepad.ts'

// dead zone: rest noise ignored, edge starts at 0, full push stays full, direction kept
assert.deepEqual(deadzone(0.1, 0.05), [0, 0])
const [ex] = deadzone(PAD.dead + 0.001, 0)
assert.ok(ex > 0 && ex < 0.01)
const [fx, fy] = deadzone(0, -1)
assert.ok(Math.abs(fx) < 1e-9 && Math.abs(fy + 1) < 1e-9)
const [dx, dy] = deadzone(0.5, 0.5)
assert.ok(Math.abs(dx - dy) < 1e-9 && dx > 0)
assert.ok(Math.hypot(...deadzone(2, 0)) <= 1 + 1e-9)

// look curve: fine near centre, full at the edge, sign kept
assert.ok(lookCurve(0.3) < 0.3)
assert.equal(lookCurve(1), 1)
assert.equal(lookCurve(-1), -1)
assert.ok(lookCurve(-0.5) < 0)

// triggers are analogue
assert.equal(isDown({ pressed: false, value: 0.5 }, BUTTON.rt), true)
assert.equal(isDown({ pressed: false, value: 0.2 }, BUTTON.lt), false)
assert.equal(isDown({ pressed: false, value: 0.9 }, BUTTON.a), false)
assert.equal(isDown(undefined, BUTTON.a), false)

// every button is used at most once in a match (no two actions fight over one button)
const used = new Map<number, string>()
for (const [action, list] of Object.entries(PAD_MAP)) {
  for (const b of list) {
    assert.ok(!used.has(b), `button ${b} is on ${used.get(b)} and ${action}`)
    used.set(b, action)
  }
}

// actions and edges
const down = new Array(17).fill(false)
const prev = new Array(17).fill(false)
down[BUTTON.rt] = true
assert.equal(actionDown(down, 'strike'), true)
assert.equal(actionPressed(down, prev, 'strike'), true)
prev[BUTTON.rt] = true
assert.equal(actionPressed(down, prev, 'strike'), false)
assert.equal(actionDown(down, 'jump'), false)

// menu direction: D-pad wins, stick needs a firm push, screen y down
const none = new Array(17).fill(false)
assert.equal(navDir(none, 0.2, 0.1), null)
assert.equal(navDir(none, 0.9, 0.1), 'right')
assert.equal(navDir(none, 0.1, -0.9), 'up')
const dpad = new Array(17).fill(false)
dpad[BUTTON.down] = true
assert.equal(navDir(dpad, 0.9, 0), 'down')

// repeat: first move at once, then a pause, then faster repeats
let r = navRepeat('down', null, 0, 0.016)
assert.equal(r.move, true)
r = navRepeat('down', 'down', r.timer, 0.1)
assert.equal(r.move, false)
r = navRepeat('down', 'down', r.timer, 0.3)
assert.equal(r.move, true)
assert.equal(r.timer, PAD.repeat)
assert.equal(navRepeat(null, 'down', 0.1, 0.016).move, false)

// picking the next button in a grid
const from = { x: 100, y: 100, w: 50, h: 30 }
const items = [
  { x: 200, y: 100, w: 50, h: 30 }, // right, in line
  { x: 180, y: 300, w: 50, h: 30 }, // right but far below
  { x: 100, y: 200, w: 50, h: 30 }, // below
  { x: 0, y: 100, w: 50, h: 30 }, // left
]
assert.equal(navPick(from, items, 'right'), 0)
assert.equal(navPick(from, items, 'down'), 2)
assert.equal(navPick(from, items, 'left'), 3)
assert.equal(navPick(from, items, 'up'), -1)

console.log('gamepad tests passed')

// Step 40.3: right stick flicks
{
  const { newFlick, stepFlick } = await import('./gamepad.ts')
  const s = newFlick()
  assert.equal(stepFlick(s, 0, 1 / 60), 0)
  assert.equal(stepFlick(s, 0.6, 1 / 60), 0)
  assert.equal(stepFlick(s, 0.95, 1 / 60), 1, 'a quick push right flicks right')
  assert.equal(stepFlick(s, 1, 1 / 60), 0, 'once per flick')
  assert.equal(stepFlick(s, 0.1, 1 / 60), 0)
  assert.equal(stepFlick(s, -0.9, 1 / 60), -1)
  // a slow push is a look, not a flick
  const slow = newFlick()
  stepFlick(slow, 0, 1 / 60)
  let got = 0
  for (let i = 0; i < 40; i++) got ||= stepFlick(slow, Math.min(1, 0.36 + i * 0.02), 1 / 60)
  assert.equal(got, 0)
  console.log('gamepad flick tests passed')
}

// Tim 14 Dec: the D-pad steps through the moves; PlayStation pads show shapes
assert.deepEqual(PAD_MAP.nextMove, [BUTTON.right])
assert.deepEqual(PAD_MAP.prevMove, [BUTTON.left])
assert.deepEqual(PAD_MAP.block, [BUTTON.lt])
assert.equal(padStyle('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps')
assert.equal(padStyle('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox')
assert.equal(PAD_NAMES.ps.y, '△')
assert.ok(padCard('ps').some(([b, w]) => b === '← →' && /attack move/.test(w)))

