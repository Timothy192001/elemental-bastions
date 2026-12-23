import assert from 'node:assert/strict'
import {
  BEND_KEYS,
  DENY_WORDS,
  PAD_FACES,
  PHONE_PAD,
  PHONE_REACH,
  bendHint,
  breakingLine,
  heldLine,
  keyCap,
  keyMove,
  newBendPad,
  padCaps,
  padMove,
  phoneScale,
  stepBendPad,
  type PadFace,
  type PhoneSpot,
} from './bending-input.ts'
import { BEND_MOVES, BEND_ORDER, familyMoves, inStance, type BendMoveId } from './bending-moves.ts'
import { BUTTON } from './gamepad.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log(`ok ${name}`)
}

test('every move has a key, no key has two moves, and none is a key the fight already uses', () => {
  const seen = new Map<string, BendMoveId>()
  for (const id of BEND_ORDER) {
    assert.ok(BEND_KEYS[id].length >= 1, `${id} has a key`)
    for (const code of BEND_KEYS[id]) {
      // (Ice is on Water's keys: the stance tells them apart)
      const shared = BEND_MOVES[id].family === 'ice'
      assert.equal(!!seen.get(code), shared, `${code} is used once in a stance`)
      if (shared) {
        assert.equal(inStance(keyMove(code)!, 'ice'), id)
        assert.equal(inStance(id, 'water'), keyMove(code))
      } else {
        seen.set(code, id)
        assert.equal(keyMove(code), id)
      }
    }
  }
  assert.equal(seen.size, 22)
  // walking, jumping, sprinting, punching, pausing, locking on
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyJ', 'KeyK', 'KeyP', 'Escape', 'Tab', 'ArrowUp']) assert.equal(keyMove(code), null, code)
  assert.equal(BEND_KEYS['break-free'].length, 0)
})

test('the keys are the decided ones', () => {
  const first = (f: 'earth' | 'stone' | 'water'): string => familyMoves(f).map((id) => keyCap(BEND_KEYS[id][0])).join('')
  assert.equal(first('earth'), '1234')
  assert.equal(first('stone'), 'ZXCVG')
  assert.equal(first('water'), 'QERFT')
  // each wall is on the same key in both stances, and what freezes is on the key that also breaks free
  assert.equal(inStance('water-wall', 'ice'), 'ice-wall')
  assert.equal(inStance('tidal-rush', 'ice'), 'ice-prison')
  assert.equal(inStance('water-spout', 'ice'), null, 'Ice has four')
  assert.equal(inStance('slab-shot', 'ice'), 'slab-shot', 'Earth and Stone have no stance')
  const second = (f: 'stone' | 'water'): string => familyMoves(f).filter((id) => BEND_KEYS[id][1]).map((id) => keyCap(BEND_KEYS[id][1])).join('')
  assert.equal(second('stone'), '5678')
  assert.equal(second('water'), '90-=')
})

test('a shoulder and a face button are that family\'s move 1 to 5, RT the fifth; without a shoulder there is no such move', () => {
  for (const [shoulder, f] of [['LB', 'earth'], ['LT', 'stone'], ['RB', 'water']] as const) {
    assert.equal(PAD_FACES.map((b) => padMove(shoulder, b)).join(), PAD_FACES.map((_, i) => familyMoves(f)[i] ?? null).join())
  }
  for (const b of PAD_FACES) assert.equal(padMove(null, b), null)
})

/** a controller with these buttons down */
function pad(...down: (keyof typeof BUTTON)[]): boolean[] {
  const b = Array<boolean>(17).fill(false)
  for (const k of down) b[BUTTON[k]] = true
  return b
}

/** plays a list of reads and gives back what each one said */
function play(...reads: boolean[][]): ReturnType<typeof stepBendPad>[] {
  const s = newBendPad()
  let prev = pad()
  return reads.map((r) => {
    const out = stepBendPad(s, r, prev)
    prev = r
    return out
  })
}

test('no shoulder: A jumps, X punches, B dodges, Y is Slab Shot, RT blocks, the right stick changes the stance', () => {
  const alone = (k: 'a' | 'b' | 'x' | 'y' | 'rt' | 'r3'): ReturnType<typeof stepBendPad> => play(pad(k))[0]
  const none = { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, stance: false }
  assert.deepEqual(alone('a'), { ...none, jump: true, jumpHeld: true })
  assert.deepEqual(alone('x'), { ...none, punch: true, punchHeld: true })
  assert.deepEqual(alone('rt'), { ...none, blockHeld: true })
  assert.deepEqual(alone('r3'), { ...none, stance: true })
  assert.deepEqual(play(pad('r3'), pad('r3')).map((o) => o.stance), [true, false], 'once a click')
  assert.deepEqual(alone('b').moves, ['dodge'])
  assert.deepEqual(alone('y').moves, ['slab-shot'])
})

test('with a shoulder held the face buttons are moves: no jump and no punch, not even once the shoulder is let go first', () => {
  const [, both, face, none, again] = play(pad('lb'), pad('lb', 'a'), pad('a'), pad(), pad('a'))
  assert.deepEqual(both, { moves: ['splitstone'], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, stance: false })
  assert.deepEqual(face, { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, stance: false })
  assert.equal(none.jump, false)
  assert.equal(again.jump, true)
  const [, x, xAlone] = play(pad('rb'), pad('rb', 'x'), pad('x'))
  assert.deepEqual(x.moves, ['water-whip'])
  assert.equal(x.punchHeld || xAlone.punchHeld || x.punch || xAlone.punch, false)
})

test('the shoulder and the face button in the same read are the move', () => {
  assert.deepEqual(play(pad('lt', 'b'))[0].moves, ['mountain-spikes'])
})

test('a held button fires once; RT is the fifth move of a shoulder that has one, and Block with no shoulder', () => {
  const r = play(pad('lb', 'y'), pad('lb', 'y'), pad('lb', 'y', 'rt'), pad('lb', 'y', 'rt'))
  assert.deepEqual(r.map((o) => o.moves.length), [1, 0, 0, 0])
  assert.ok(r.every((o) => !o.punch && !o.blockHeld)) // (Earth has four moves: RT does nothing with its shoulder)
  assert.deepEqual([play(pad('lt', 'rt'))[0].moves, play(pad('rb', 'rt'))[0].moves], [['stone-kick'], ['water-spout']])
})

test('of two shoulders the one pressed last counts, and letting it go gives the other back', () => {
  const s = newBendPad()
  let prev = pad()
  const read = (...down: (keyof typeof BUTTON)[]): string => {
    const now = pad(...down)
    const out = stepBendPad(s, now, prev)
    prev = now
    return `${s.shoulder} ${out.moves.join()}`.trim()
  }
  assert.equal(read('rb'), 'RB')
  assert.equal(read('rb', 'lb'), 'LB')
  assert.equal(read('rb', 'lb', 'a'), 'LB splitstone')
  assert.equal(read('rb'), 'RB')
  assert.equal(read('rb', 'a'), 'RB water-jet')
  assert.equal(read(), 'null')
})

test('a held jump stays a held jump when a shoulder comes down after it: no second jump, no move', () => {
  const r = play(pad('a'), pad('a', 'lb'), pad('a'))
  assert.deepEqual(r.map((o) => o.jump), [true, false, false])
  assert.deepEqual(r.map((o) => o.jumpHeld), [true, true, true])
  assert.deepEqual(r.map((o) => o.moves.length), [0, 0, 0])
})

test('caught in the ice, A and Tidal Rush tear free whatever shoulder is still held; the rest stays what it was', () => {
  const press = (caught: boolean, face: 'a' | 'y', ...held: ('lb' | 'lt' | 'rb')[]): ReturnType<typeof stepBendPad> =>
    stepBendPad(newBendPad(), pad(...held, face), pad(...held), caught)
  for (const held of [[], ['lb'], ['lt'], ['rb']] as const) {
    const out = press(true, 'a', ...held)
    assert.deepEqual(out.moves, ['break-free'], `with ${held.join() || 'nothing'} held`)
    assert.equal(out.jump || out.jumpHeld, false, 'it is no jump as well')
  }
  assert.deepEqual(press(true, 'y', 'rb').moves, ['break-free'])
  // (asked for and refused by the rules, so the screen can say why)
  assert.deepEqual(press(true, 'y', 'lb').moves, ['rock-gauntlets'])
  assert.deepEqual(press(false, 'a', 'lb').moves, ['splitstone'])
})

test('buttons go by the names on the controller', () => {
  assert.deepEqual(padCaps('dodge', 'ps'), { shoulder: 'L2', face: '△', alone: '○' })
  assert.deepEqual(padCaps('dodge', 'xbox'), { shoulder: 'LT', face: 'Y', alone: 'B' })
  assert.deepEqual(padCaps('slab-shot', 'xbox'), { shoulder: 'LB', face: 'X', alone: 'Y' })
  assert.deepEqual(padCaps('tidal-rush', 'ps'), { shoulder: 'R1', face: '△', alone: null })
})

test('the line while held names a button that breaks free, in the words of the device', () => {
  assert.equal(heldLine('ice', 'keys', 'xbox'), 'Frozen! Press F or Space to break free')
  assert.equal(heldLine('ice', 'pad', 'ps'), 'Frozen! Press ✕ to break free')
  assert.equal(heldLine('stun', 'pad', 'xbox'), 'Stunned! Press A to break free')
  assert.equal(heldLine('stun', 'touch', 'ps'), 'Stunned! Tap Break Free')
  assert.equal(breakingLine('ice'), 'Frozen! Breaking free…')
  assert.equal(heldLine('ice', 'keys', 'xbox', (c) => c.toLowerCase(), (s) => `[${s}]`), 'Frozen! Press [keyf] or [Space] to break free')
  for (const why of ['stamina', 'cooldown', 'held', 'air'] as const) assert.ok(DENY_WORDS[why].length > 0)
})

// ---- the phone's buttons ----

test('the opening tip speaks of the device in use, and never of what these keys and buttons do in the other modes', () => {
  const all = [bendHint('keys', 'xbox'), bendHint('pad', 'ps'), bendHint('pad', 'xbox'), bendHint('touch', 'ps')]
  assert.equal(new Set(all).size, 4)
  for (const t of all) {
    assert.ok(t.length < 150, `${t.length} letters: it has a few lines at most`)
    assert.ok(!/swap|dash|wheel|skill|heavy|surge/i.test(t), t)
  }
  for (const name of ['L1', 'L2', 'R1', '✕', '○', '□', '△']) assert.ok(all[1].includes(name), name)
  for (const name of ['LB', 'LT', 'RB']) assert.ok(all[2].includes(name), name)
})

const SPOTS = Object.keys(PHONE_PAD) as PhoneSpot[]
/** the gap between two buttons (round corners of 19 on the square ones, as drawn); negative = they overlap */
function gap(a: PhoneSpot, b: PhoneSpot): number {
  const core = (s: PhoneSpot): { x: number; y: number; hw: number; hh: number; r: number } => {
    const p = PHONE_PAD[s]
    const r = p.round ? p.w / 2 : s === 'earth' || s === 'stone' || s === 'water' ? 13 : 19
    return { x: p.x, y: p.y, hw: p.w / 2 - r, hh: p.h / 2 - r, r }
  }
  const p = core(a)
  const q = core(b)
  const dx = Math.max(0, Math.abs(p.x - q.x) - p.hw - q.hw)
  const dy = Math.max(0, Math.abs(p.y - q.y) - p.hh - q.hh)
  return Math.hypot(dx, dy) - p.r - q.r
}

test('the phone buttons are big enough for a thumb at the smallest size, clear of each other and on the screen', () => {
  const small = phoneScale(568, 320, 0.85)
  for (const s of SPOTS) {
    const p = PHONE_PAD[s]
    const tab = s === 'earth' || s === 'stone' || s === 'water'
    assert.ok(Math.min(p.w, p.h) * small >= (tab ? 44 : 52), `${s} is ${(Math.min(p.w, p.h) * small).toFixed(1)} px`)
    assert.ok(p.x - p.w / 2 >= 4 && p.y - p.h / 2 >= 4, `${s} is on the screen`)
    assert.ok(p.x + p.w / 2 <= PHONE_REACH.x && p.y + p.h / 2 <= PHONE_REACH.y, `${s} is inside the reach`)
  }
  for (const a of SPOTS) {
    for (const b of SPOTS) {
      if (a >= b || a === 'free' || b === 'free') continue
      assert.ok(gap(a, b) >= 5, `${a} and ${b} are ${gap(a, b).toFixed(1)} px apart`)
    }
  }
})

test('Punch is the biggest and nearest the corner, and Dodge touches its neighbours\' reach from any family', () => {
  const far = (s: PhoneSpot): number => Math.hypot(PHONE_PAD[s].x, PHONE_PAD[s].y)
  for (const s of SPOTS) if (s !== 'punch') assert.ok(far('punch') < far(s), `${s} is further out than Punch`)
  // a roll of the thumb from Punch, nearer than any of the four moves
  for (const s of ['m0', 'm1', 'm2', 'm3'] as const) assert.ok(gap('punch', 'dodge') < gap('punch', s) + 1, s)
})

test('the size keeps the buttons off the top bars and off the stick\'s half on every phone, and follows the HUD size', () => {
  for (const [w, h] of [[667, 375], [750, 369], [844, 390], [814, 409], [932, 430], [1024, 768]] as const) {
    for (const hud of [0.85, 1, 1.25]) {
      const k = phoneScale(w, h, hud)
      assert.ok(k >= 0.96 && k <= 1.25)
      assert.ok(PHONE_REACH.y * k <= h - 108, `${w}x${h} at ${hud}: ${PHONE_REACH.y * k} px high`)
      assert.ok(PHONE_REACH.x * k <= w * 0.54, `${w}x${h} at ${hud}: ${PHONE_REACH.x * k} px wide`)
    }
  }
  assert.equal(phoneScale(1024, 768, 1.25), 1.25)
  assert.equal(phoneScale(1024, 768, 1), 1)
})

test('a face button\'s own list is in the order the moves are shown', () => {
  const faces: PadFace[] = ['A', 'B', 'X', 'Y', 'RT']
  assert.deepEqual([...PAD_FACES], faces)
})

console.log(`bending-input: ${passed} passed`)
