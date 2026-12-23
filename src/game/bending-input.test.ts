import assert from 'node:assert/strict'
import {
  DENY_WORDS,
  PAD_FACES,
  PHONE_PAD,
  PHONE_REACH,
  bendGuide,
  bendHint,
  breakingLine,
  heldLine,
  keyMove,
  moveKeys,
  newBendPad,
  padCaps,
  padMove,
  phoneScale,
  stepBendPad,
  useBendKit,
  type PadFace,
  type PhoneSpot,
} from './bending-input.ts'
import { BEND_KITS, BEND_MOVES, familyMoves, groupMoves, inStance, kitFor, type BendMoveId, type BendStance } from './bending-moves.ts'
import { elOf } from './bending-world.ts'
import { BUTTON } from './gamepad.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log(`ok ${name}`)
}

const ELS = ['earth', 'water', 'fire', 'air'] as const
/** what each bender may ever bend */
const OWN: Record<(typeof ELS)[number], readonly string[]> = {
  earth: ['earth', 'stone'], water: ['water', 'ice'], fire: ['fist', 'kick', 'blaze', 'spark'], air: ['gust', 'wind', 'storm', 'sky'],
}
const KEYS = [...'1234567890'].map((c) => `Digit${c}`).concat(['Minus', 'Equal'], [...'QWERTYUIOPASDFGHJKLZXCVBNM'].map((c) => `Key${c}`))

test('every bender strictly within their own element: on every key, shoulder and tab, in either stance, and in the guide', () => {
  for (const el of ELS) {
    useBendKit(el)
    const kit = BEND_KITS[kitFor(el)]
    const mine = (id: BendMoveId | null): boolean => id === null || id === 'dodge' || (OWN[el].includes(BEND_MOVES[id].family) && elOf(id) === el)
    assert.deepEqual([...kit.families], OWN[el])
    for (const s of kit.stances) assert.ok(OWN[el].includes(s))
    for (const id of [...kit.order, ...kit.rows.flat(), kit.shot, ...kit.families.flatMap((f) => [...groupMoves(kit, f)])]) assert.ok(mine(id), `${el}: ${id}`)
    const onKeys = new Set<BendMoveId>()
    for (const st of kit.stances) {
      for (const code of KEYS) {
        const id = keyMove(code, st)
        assert.ok(mine(id), `${el} in ${st}: ${code} is ${id}`)
        if (id) onKeys.add(id)
      }
      for (const sh of ['LB', 'LT', 'RB'] as const) for (const f of PAD_FACES) assert.ok(mine(padMove(sh, f, st)), `${el}: ${sh} ${f}`)
    }
    // ... and nothing of it is out of reach
    assert.deepEqual([...onKeys].sort(), [...kit.order].sort())
    for (const id of kit.order) for (const st of kit.stances) if (kit.families.length === 2 || !(kit.stances as readonly string[]).includes(BEND_MOVES[id].family) || BEND_MOVES[id].family === st) for (const code of moveKeys(id, st)) assert.equal(keyMove(code, st), id, `${id} on ${code}`)
    for (const id of kit.order) assert.ok(moveKeys(id).length >= 1, id)
    const words = JSON.stringify(bendGuide('keys', 'xbox')) + bendHint('touch', 'xbox')
    for (const other of ELS) if (other !== el) for (const id of BEND_KITS[other].order) if (id !== 'dodge') assert.ok(!words.includes(`${BEND_MOVES[id].name} (`), `${el}'s guide speaks of ${id}`)
  }
  useBendKit('earth')
  assert.deepEqual(BEND_KITS.earth.order.map((id) => BEND_MOVES[id].family), ['earth', 'earth', 'earth', 'earth', 'earth', 'stone', 'stone', 'stone', 'stone', 'stone'])
})

test('three rows of keys, the same for everybody, and none is a key the fight already uses', () => {
  const row = (codes: string, st?: BendStance): string => [...codes].map((c) => keyMove(/\d/.test(c) ? `Digit${c}` : `Key${c}`, st)).join()
  useBendKit('earth')
  assert.equal(row('12345'), familyMoves('earth').join())
  assert.equal(row('ZXCVG'), familyMoves('stone').join())
  assert.equal(row('QERFT'), familyMoves('earth').join())
  assert.equal(row('QERFT', 'stone'), familyMoves('stone').join())
  assert.equal(row('678'), familyMoves('stone').slice(1, 4).join())
  useBendKit('water')
  assert.equal(row('12345'), familyMoves('water').join())
  assert.equal(row('ZXCVG'), 'ice-spikes,ice-wall,frost-nova,dodge,ice-prison')
  assert.equal(row('QERFT'), familyMoves('water').join())
  assert.equal(row('QERF', 'ice'), familyMoves('ice').join())
  useBendKit('fire')
  assert.equal(row('1234'), familyMoves('fist').join())
  assert.equal(row('QERFT'), familyMoves('blaze').join())
  assert.equal(row('QERF', 'spark'), familyMoves('spark').join())
  for (const el of ELS) {
    useBendKit(el)
    assert.equal(keyMove('KeyV'), 'dodge', 'the Dodge is on V for everybody')
    // walking, jumping, sprinting, punching, pausing, the stance
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyJ', 'KeyK', 'KeyP', 'Escape', 'Tab', 'ArrowUp']) assert.equal(keyMove(code), null, code)
  }
  useBendKit('earth')
  assert.equal(inStance('water-wall', 'ice'), 'ice-wall')
  assert.equal(inStance('water-spout', 'ice'), null, 'Ice has four')
  assert.equal(inStance('slab-shot', 'stone'), 'slab-shot', 'Earth and Stone are both at hand')
})

test('a shoulder and a face button are that row\'s move 1 to 5, RT the fifth; without a shoulder there is no such move', () => {
  for (const [shoulder, f, st] of [['LB', 'earth', 'earth'], ['LT', 'stone', 'earth'], ['RB', 'earth', 'earth'], ['RB', 'stone', 'stone']] as const) {
    assert.equal(PAD_FACES.map((b) => padMove(shoulder, b, st)).join(), PAD_FACES.map((_, i) => familyMoves(f)[i] ?? null).join())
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
  assert.deepEqual(x.moves, ['slab-shot'])
  assert.equal(x.punchHeld || xAlone.punchHeld || x.punch || xAlone.punch, false)
})

test('the shoulder and the face button in the same read are the move', () => {
  assert.deepEqual(play(pad('lt', 'b'))[0].moves, ['mountain-spikes'])
})

test('a held button fires once; RT is the fifth move of a shoulder that has one, and Block with no shoulder', () => {
  const r = play(pad('lb', 'y'), pad('lb', 'y'), pad('lb', 'y', 'rt'), pad('lb', 'y', 'rt'))
  assert.deepEqual(r.map((o) => o.moves.length), [1, 0, 1, 0])
  assert.ok(r.every((o) => !o.punch && !o.blockHeld))
  assert.deepEqual(r[2].moves, ['seismic-slam'])
  assert.deepEqual([play(pad('lt', 'rt'))[0].moves, play(pad('rb', 'rt'))[0].moves], [['stone-kick'], ['seismic-slam']])
  useBendKit('water')
  assert.deepEqual(play(pad('rb', 'rt'))[0].moves, ['water-spout'])
  assert.deepEqual(play(pad('y'))[0].moves, ['water-jet'])
  useBendKit('earth')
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
  assert.equal(read('rb', 'a'), 'RB splitstone')
  assert.equal(read(), 'null')
})

test('a held jump stays a held jump when a shoulder comes down after it: no second jump, no move', () => {
  const r = play(pad('a'), pad('a', 'lb'), pad('a'))
  assert.deepEqual(r.map((o) => o.jump), [true, false, false])
  assert.deepEqual(r.map((o) => o.jumpHeld), [true, true, true])
  assert.deepEqual(r.map((o) => o.moves.length), [0, 0, 0])
})

test('caught in the ice, A and the shared row\'s fourth tear free whatever shoulder is still held; the rest stays what it was', () => {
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
  useBendKit('water')
  assert.deepEqual(padCaps('tidal-rush', 'ps'), { shoulder: 'L1', face: '△', alone: null })
  assert.deepEqual(padCaps('dodge', 'ps'), { shoulder: 'L2', face: '△', alone: '○' })
  useBendKit('fire')
  assert.deepEqual(padCaps('fire-barrage', 'ps'), { shoulder: 'R1', face: '△', alone: null })
  useBendKit('earth')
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
