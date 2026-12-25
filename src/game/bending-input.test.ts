import assert from 'node:assert/strict'
import {
  BendInput,
  DENY_WORDS,
  DODGE_KEY,
  PAD_FACES,
  PAGE_KEYS,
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
  pageKey,
  phoneScale,
  stepBendPad,
  useBendKit,
  type PadFace,
  type PhoneSpot,
} from './bending-input.ts'
import { BEND_KITS, BEND_MOVES, familyMoves, groupMoves, inStance, kitFor, type BendMoveId, type BendStance } from './bending-moves.ts'
import { KIT_IDS, addPage, defaultPages, getPages, resetPages, setPages } from './loadouts.ts'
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

test('every bender strictly within their own element: on every key of either layout, on every page, and in the guide', () => {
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
    }
    for (const page of getPages(kitFor(el))) for (const id of page) assert.ok(mine(id), `${el}: ${id}`)
    // ... and nothing of it is out of reach
    assert.deepEqual([...onKeys].sort(), [...kit.order].sort())
    for (const id of kit.order) for (const st of kit.stances) if (kit.families.length === 2 || !(kit.stances as readonly string[]).includes(BEND_MOVES[id].family) || BEND_MOVES[id].family === st) for (const code of moveKeys(id, st)) assert.equal(keyMove(code, st), id, `${id} on ${code}`)
    for (const id of kit.order) assert.ok(moveKeys(id).length >= 1, id)
    const words = JSON.stringify(bendGuide('keys', 'xbox')) + bendHint('touch', 'xbox')
    for (const other of ELS) if (other !== el) for (const id of BEND_KITS[other].order) if (id !== 'dodge') assert.ok(!words.includes(`${BEND_MOVES[id].name} (`), `${el}'s guide speaks of ${id}`)
  }
  useBendKit('earth')
  assert.deepEqual(BEND_KITS.earth.order.map((id) => BEND_MOVES[id].family), ['earth', 'earth', 'earth', 'earth', 'earth', 'stone', 'stone', 'stone', 'stone', 'stone', 'earth', 'earth', 'stone'])
})

test('(Online 1v1) the rows of keys, the same for everybody, and none is a key the fight already uses', () => {
  const row = (codes: string, st?: BendStance): string => [...codes].map((c) => keyMove(/\d/.test(c) ? `Digit${c}` : `Key${c}`, st)).join()
  useBendKit('earth')
  assert.equal(row('BNM'), BEND_KITS.earth.signatures.join(), 'the signature moves have a row of their own')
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

test('the page in use is on 1 to 5 and on Q E R F T, the Dodge on V; Tab and Z X C G turn the pages, and none is a key the fight uses', () => {
  for (const row of PAGE_KEYS) assert.deepEqual(row.map(pageKey), [0, 1, 2, 3, 4])
  assert.equal(DODGE_KEY, 'KeyV')
  for (const code of ['KeyV', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'KeyJ', 'KeyK', 'KeyP', 'KeyY', 'KeyH', 'Escape', 'Tab', 'ArrowUp', 'KeyZ', 'Digit6']) assert.equal(pageKey(code), -1, code)
})

test('any shoulder and a face button are the page\'s move 1 to 5, RT the fifth; without a shoulder there is no such move', () => {
  for (const kit of KIT_IDS) for (const page of defaultPages(kit)) {
    for (const sh of ['LB', 'LT', 'RB'] as const) assert.deepEqual(PAD_FACES.map((b) => padMove(sh, b, page)), page)
    for (const b of PAD_FACES) assert.equal(padMove(null, b, page), null)
  }
})

/** The page's own part of BendInput, without a page: `window` only has to take the listeners. */
test('Switch Set goes through the pages and round, each bender keeps their own, a match starts on the first', () => {
  const g = globalThis as unknown as { window: unknown; document: unknown; navigator: unknown }
  g.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) }
  const host = { bending: false, bendPad: null as ((d: readonly boolean[], p: readonly boolean[], m: boolean) => unknown) | null, padActive: false }
  const b = new BendInput(host as ConstructorParameters<typeof BendInput>[0])
  useBendKit('fire')
  b.nextPage()
  assert.equal(b.page, 0, 'nothing turns while the bending is off')
  b.setActive(true)
  const seen: string[] = []
  for (let i = 0; i < b.pages; i++) {
    seen.push(b.moves.join())
    b.nextPage()
  }
  assert.deepEqual(seen, defaultPages('fire').map((p) => p.join()))
  assert.equal(b.page, 0, 'round to the first')
  b.nextPage(-1)
  assert.equal(b.page, b.pages - 1)
  // the right stick, and a move from the new page
  host.bendPad!(pad('r3'), pad(), false)
  assert.equal(b.page, 0)
  host.bendPad!(pad('r3'), pad('r3'), false)
  assert.equal(b.page, 0, 'once a click')
  b.setPage(1)
  host.bendPad!(pad('rb', 'a'), pad('rb'), false)
  assert.deepEqual(b.take().moves, [defaultPages('fire')[1][0]])
  b.setPage(7)
  assert.equal(b.page, 1, 'there is no such page')
  // the Harmonist goes on to Water and comes back
  useBendKit('water')
  assert.equal(b.page, 0)
  useBendKit('fire')
  assert.equal(b.page, 1)
  // pages taken away in the settings meanwhile
  setPages('fire', [defaultPages('fire')[0]])
  assert.deepEqual([b.page, b.pages], [0, 1])
  b.nextPage()
  assert.equal(b.page, 0)
  // the player's own order counts
  setPages('fire', addPage('fire', [['fire-thunder', 'fire-whip', 'fire-ball', 'fire-wall', 'fire-axe']]))
  assert.equal(b.moves[0], 'fire-thunder')
  resetPages('fire')
  b.firstPages()
  assert.equal(b.page, 0)
  b.setActive(false)
  assert.equal(host.bending, false)
  useBendKit('earth')
})

test('holding a button: down and up from keys, controller and thumb, each once; off, a press is a press', () => {
  const g = globalThis as unknown as { window: unknown; document: unknown }
  g.document = { querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: { classList: { contains: () => false } } }
  const heard = new Map<string, (e: unknown) => void>()
  g.window = { addEventListener: (n: string, f: (e: unknown) => void) => heard.set(n, f), removeEventListener() {}, matchMedia: () => ({ matches: false }) }
  const host = { bending: false, bendPad: null as ((d: readonly boolean[], p: readonly boolean[], m: boolean) => unknown) | null, padActive: false }
  const b = new BendInput(host as ConstructorParameters<typeof BendInput>[0])
  useBendKit('earth')
  b.setActive(true)
  const id = b.moves[0]
  b.down(id)
  b.up(id)
  assert.deepEqual([b.take().moves, b.takeHolds()], [[id], []], 'without charging a press goes off at once')

  b.charges = true
  b.down(id)
  b.up(id)
  assert.deepEqual(b.take().moves, [])
  assert.deepEqual(b.takeHolds().map((h) => [h.id, h.down]), [[id, true], [id, false]])
  assert.equal(b.takeHolds().length, 0, 'told once')
  // the controller: the shoulder may be let go first, the move goes off with its own button
  host.bendPad!(pad('rb', 'a'), pad('rb'), false)
  assert.deepEqual(b.takeHolds().map((h) => [h.id, h.down]), [[id, true]])
  host.bendPad!(pad('a'), pad('rb', 'a'), false)
  assert.equal(b.takeHolds().length, 0)
  host.bendPad!(pad(), pad('a'), false)
  assert.deepEqual(b.takeHolds().map((h) => [h.id, h.down]), [[id, false]])
  // the keys
  const key = (type: 'keydown' | 'keyup', code: string): void => heard.get(type)?.({ code, key: '1', repeat: false, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} })
  key('keydown', 'Digit1')
  key('keydown', 'Digit1')
  key('keyup', 'Digit1')
  key('keyup', 'Digit1')
  assert.deepEqual(b.takeHolds().map((h) => h.down), [true, true, false])
  // dodging answers a blow: it never waits
  host.bendPad!(pad('b'), pad(), false)
  assert.deepEqual([b.take().moves, b.takeHolds().length], [['dodge'], 0])
  // a touch the system takes away, and a page that loses the keyboard
  b.down(id)
  b.lost()
  assert.deepEqual(b.takeHolds().map((h) => h.id), [id, null])
  b.down(id)
  b.setActive(false)
  assert.equal(b.takeHolds().length, 0)
})

/** a controller with these buttons down */
function pad(...down: (keyof typeof BUTTON)[]): boolean[] {
  const b = Array<boolean>(17).fill(false)
  for (const k of down) b[BUTTON[k]] = true
  return b
}

/** the page under the fingers in these tests */
const PAGE: readonly BendMoveId[] = ['splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets', 'stone-kick']

/** plays a list of reads and gives back what each one said */
function play(...reads: boolean[][]): ReturnType<typeof stepBendPad>[] {
  const s = newBendPad()
  let prev = pad()
  return reads.map((r) => {
    const out = stepBendPad(s, r, prev, PAGE)
    prev = r
    return out
  })
}

test('no shoulder: A jumps, X punches, B dodges, Y is Slab Shot, RT blocks, the right stick is Switch Set', () => {
  const alone = (k: 'a' | 'b' | 'x' | 'y' | 'rt' | 'r3'): ReturnType<typeof stepBendPad> => play(pad(k))[0]
  const none = { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, set: false }
  assert.deepEqual(alone('a'), { ...none, jump: true, jumpHeld: true })
  assert.deepEqual(alone('x'), { ...none, punch: true, punchHeld: true })
  assert.deepEqual(alone('rt'), { ...none, blockHeld: true })
  assert.deepEqual(alone('r3'), { ...none, set: true })
  assert.deepEqual(play(pad('r3'), pad('r3')).map((o) => o.set), [true, false], 'once a click')
  assert.deepEqual(alone('b').moves, ['dodge'])
  assert.deepEqual(alone('y').moves, ['slab-shot'])
})

test('with a shoulder held the face buttons are moves: no jump and no punch, not even once the shoulder is let go first', () => {
  const [, both, face, none, again] = play(pad('lb'), pad('lb', 'a'), pad('a'), pad(), pad('a'))
  assert.deepEqual(both, { moves: ['splitstone'], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, set: false })
  assert.deepEqual(face, { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, set: false })
  assert.equal(none.jump, false)
  assert.equal(again.jump, true)
  const [, x, xAlone] = play(pad('rb'), pad('rb', 'x'), pad('x'))
  assert.deepEqual(x.moves, ['slab-shot'])
  assert.equal(x.punchHeld || xAlone.punchHeld || x.punch || xAlone.punch, false)
})

test('the shoulder and the face button in the same read are the move', () => {
  assert.deepEqual(play(pad('lt', 'b'))[0].moves, ['stone-wall'])
})

test('a held button fires once; RT is the fifth move with a shoulder, and Block with none', () => {
  const r = play(pad('lb', 'y'), pad('lb', 'y'), pad('lb', 'y', 'rt'), pad('lb', 'y', 'rt'))
  assert.deepEqual(r.map((o) => o.moves.join()), ['rock-gauntlets', '', 'stone-kick', ''])
  assert.ok(r.every((o) => !o.punch && !o.blockHeld))
  useBendKit('water')
  assert.deepEqual(play(pad('y'))[0].moves, ['water-jet'])
  useBendKit('earth')
})

test('of two shoulders the one pressed last counts, and letting it go gives the other back', () => {
  const s = newBendPad()
  let prev = pad()
  const read = (...down: (keyof typeof BUTTON)[]): string => {
    const now = pad(...down)
    const out = stepBendPad(s, now, prev, PAGE)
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

test('caught in the ice, A tears free whatever shoulder is still held; the rest stays what it was', () => {
  const press = (caught: boolean, face: 'a' | 'y', ...held: ('lb' | 'lt' | 'rb')[]): ReturnType<typeof stepBendPad> =>
    stepBendPad(newBendPad(), pad(...held, face), pad(...held), PAGE, caught)
  for (const held of [[], ['lb'], ['lt'], ['rb']] as const) {
    const out = press(true, 'a', ...held)
    assert.deepEqual(out.moves, ['break-free'], `with ${held.join() || 'nothing'} held`)
    assert.equal(out.jump || out.jumpHeld, false, 'it is no jump as well')
  }
  // (asked for and refused by the rules, so the screen can say why)
  assert.deepEqual(press(true, 'y', 'lb').moves, ['rock-gauntlets'])
  assert.deepEqual(press(false, 'a', 'lb').moves, ['splitstone'])
})

test('buttons go by the names on the controller', () => {
  assert.deepEqual(padCaps('dodge', PAGE, 'ps'), { face: '○', alone: null })
  assert.deepEqual(padCaps('slab-shot', PAGE, 'xbox'), { face: 'X', alone: 'Y' })
  assert.deepEqual(padCaps('stone-kick', PAGE, 'ps'), { face: 'R2', alone: null })
  assert.deepEqual(padCaps('break-free', PAGE, 'xbox'), { face: 'A', alone: null })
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
  for (const name of ['L1', 'L2', 'R1', '✕', '○', '□', '△', 'R3']) assert.ok(all[1].includes(name), name)
  for (const name of ['LB', 'LT', 'RB']) assert.ok(all[2].includes(name), name)
})

const SPOTS = Object.keys(PHONE_PAD) as PhoneSpot[]
/** the gap between two buttons (round corners of 19 on the square ones, as drawn); negative = they overlap */
function gap(a: PhoneSpot, b: PhoneSpot): number {
  const core = (s: PhoneSpot): { x: number; y: number; hw: number; hh: number; r: number } => {
    const p = PHONE_PAD[s]
    const r = p.round ? p.w / 2 : 19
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
    assert.ok(Math.min(p.w, p.h) * small >= 52, `${s} is ${(Math.min(p.w, p.h) * small).toFixed(1)} px`)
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

test('Punch is the biggest and nearest the corner, and Dodge touches its neighbours\' reach on every page', () => {
  const far = (s: PhoneSpot): number => Math.hypot(PHONE_PAD[s].x, PHONE_PAD[s].y)
  for (const s of SPOTS) if (s !== 'punch') assert.ok(far('punch') < far(s), `${s} is further out than Punch`)
  // a roll of the thumb from Punch, nearer than any of the five moves
  for (const s of ['m0', 'm1', 'm2', 'm3', 'm4'] as const) assert.ok(gap('punch', 'dodge') < gap('punch', s) + 1, s)
})

test('what answers a blow is no stretch: Block and Dodge are nearer than the move at the end of the arc, Jump the bigger of the small ones', () => {
  const far = (s: PhoneSpot): number => Math.hypot(PHONE_PAD[s].x - PHONE_PAD.punch.x, PHONE_PAD[s].y - PHONE_PAD.punch.y)
  assert.ok(far('dodge') < far('block'))
  assert.ok(far('block') < 175, `Block is ${far('block').toFixed(0)} px from Punch`)
  assert.ok(far('block') < far('m1') - 50)
  for (const s of SPOTS) if (s !== 'jump' && s !== 'punch' && s !== 'dodge' && s !== 'free') assert.ok(PHONE_PAD.jump.w >= PHONE_PAD[s].w, s)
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
