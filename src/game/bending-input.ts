// How the bending moves are pressed (in every mode since 23 Dec; first in Trial 2), on a keyboard, a controller and a phone.
//
// The first part is pure (no DOM, tested in bending-input.test.ts): which key is which move, what a controller's
// shoulder and face button mean together, what every button is called on the device in use. The class at the end
// listens to the page and hands the game the presses since it last asked.
//
// Use: `const bend = new BendInput()` once, after the game's Input is made; `bend.setActive(true)` when a Trial 2 match
// starts and `setActive(false)` when it is left; `bend.take()` once per game step, after `input.sample()`.
// setActive also sets `input.bending`, which takes the same keys and pad buttons away from their usual jobs (input.ts).
// Walking, looking, sprinting and pausing stay in Input, and so do `input.attack` (Punch held) and `input.jumpEdge`:
// `take().punch` and `take().jump` are the same presses seen here, for the Break-Free.

import type { BendDeny } from './bending.ts'
import { BEND_KITS, BEND_MOVES, familyMoves, stancesOf, type BendButtons, type BendFamily, type BendKitId, type BendMoveId, type BendStance } from './bending-moves.ts'
import { getPages, turnPage } from './loadouts.ts'
import { PILLAR } from './move.ts'
import { BUTTON, PAD_NAMES, type PadStyle } from './gamepad.ts'

export type BendDevice = 'keys' | 'pad' | 'touch'

/** The moves under the fingers now: those of the player's element, on the same keys whoever they are (bending-moves.ts). */
let KIT: BendButtons = BEND_KITS.earth
let KIT_ID: BendKitId = 'earth'
export function useBendKit(id: BendKitId): void {
  KIT = BEND_KITS[id]
  KIT_ID = id
}
export const bendKit = (): BendButtons => KIT
export const bendKitId = (): BendKitId => KIT_ID

// ---- keyboard -----------------------------------------------------------------------------------------------------

/** The five moves of the page in use (loadouts.ts) are on the number row, and on the keys round W A S D. */
export const PAGE_KEYS = [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'], ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT']] as const
/** Switch Set: the next page (with Shift: the one before). */
export const SET_KEY = 'Tab'
/** Straight to page 1 to 4. */
export const SET_KEYS = ['KeyZ', 'KeyX', 'KeyC', 'KeyG'] as const
/** The Dodge is there on every page. */
export const DODGE_KEY = 'KeyV'

/** Which of the page's five a key is (-1: none of them). */
export function pageKey(code: string): number {
  for (const row of PAGE_KEYS) {
    const i = (row as readonly string[]).indexOf(code)
    if (i >= 0) return i
  }
  return -1
}

// Every move at once, in rows by family: Online 1v1 (src/net/duel-screen.ts) still has its keys this way.

/**
 * KeyboardEvent.code (the key's place, so it works on every layout). Three rows, the same for every bender: the first
 * group on the number row, the second under the left hand (Z X C V G), and Q E R F T for whichever side the stance
 * (`STANCE_KEY`) is on. What the number row has left is a second set.
 */
/** The three signature moves, for whoever bends. */
const SIGN_KEYS = ['KeyB', 'KeyN', 'KeyM'] as const
const ROWS = [['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'], ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyG'], ['KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyT']] as const
const MORE: Record<string, readonly [row: number, at: number]> = { Digit5: [1, 0], Digit6: [1, 1], Digit7: [1, 2], Digit8: [1, 3], Digit9: [2, 0], Digit0: [2, 1], Minus: [2, 2], Equal: [2, 3] }
/** The key that also tears free: the page's fourth. */
const FREE_KEY = ROWS[2][3]

const rowMoves = (row: number, stance: BendStance): readonly BendMoveId[] => (row < 2 ? KIT.rows[row] : familyMoves(stance))

/** The move on a key, in this stance (left out: the first). */
export function keyMove(code: string, stance: BendStance = KIT.stances[0]): BendMoveId | null {
  for (let row = 0; row < 3; row++) {
    const i = (ROWS[row] as readonly string[]).indexOf(code)
    const id = i < 0 ? undefined : rowMoves(row, stance)[i]
    if (id) return id
  }
  const big = (SIGN_KEYS as readonly string[]).indexOf(code)
  if (big >= 0) return KIT.signatures[big] ?? null
  const more = MORE[code]
  return (more && rowMoves(more[0], stance)[more[1]]) ?? null
}

/** The keys of a move in the kit in use, the one to show first; the shared row's only while its side is on. */
export function moveKeys(id: BendMoveId, stance: BendStance = KIT.stances[0]): string[] {
  const big = KIT.signatures.indexOf(id)
  if (big >= 0) return [SIGN_KEYS[big]]
  const out: string[] = []
  const f = BEND_MOVES[id].family
  const own = KIT.families.length < 4 || !(KIT.stances as readonly BendFamily[]).includes(f)
  if (own) for (const row of [0, 1]) {
    const i = KIT.rows[row].indexOf(id)
    if (i >= 0) out.push(ROWS[row][i])
  }
  const at = familyMoves(f).indexOf(id)
  if (f === stance || (!own && at >= 0)) out.push(ROWS[2][at])
  return out
}

/** The other side of the element; and Block, held (the right mouse button does it too). */
export const STANCE_KEY = 'Tab'
export const BLOCK_KEY = 'KeyK'
/** the Harmonist's next element (with Shift: the last one) */
export const ELEMENT_KEY = 'KeyY'

/** What a key says on a US keyboard ('KeyZ' = Z). `BendInput.keyCap` knows better where the browser tells the layout. */
export function keyCap(code: string): string {
  const m = /^(?:Key|Digit)(.)$/.exec(code)
  if (m) return m[1]
  return code === 'Minus' ? '-' : code === 'Equal' ? '=' : code
}

// ---- controller ---------------------------------------------------------------------------------------------------

export type PadShoulder = 'LB' | 'LT' | 'RB' | null
type HeldShoulder = Exclude<PadShoulder, null>
/** (RT is the fifth; with no shoulder it is Block) */
export type PadFace = 'A' | 'B' | 'X' | 'Y' | 'RT'

export const PAD_FACES: readonly PadFace[] = ['A', 'B', 'X', 'Y', 'RT']
/** The face button of a move with no shoulder held: the Dodge, and the plain shot (a slab, a jet, a fireball, a blade of wind). */
export const padAlone = (id: BendMoveId): PadFace | null => (id === 'dodge' ? 'B' : id === KIT.shot ? 'Y' : null)

const FACE_AT: Record<PadFace, number> = { A: BUTTON.a, B: BUTTON.b, X: BUTTON.x, Y: BUTTON.y, RT: BUTTON.rt }
const SHOULDER_AT: Record<HeldShoulder, number> = { LB: BUTTON.lb, LT: BUTTON.lt, RB: BUTTON.rb }
const SHOULDERS: readonly HeldShoulder[] = ['LB', 'LT', 'RB']

/** A newly pressed face button with a shoulder held (whichever is nearest the finger) is the page's move 1-5; with none it
 * is null: the plain A jump / X punch / B Dodge / Y the shot (`stepBendPad`). */
export function padMove(shoulder: PadShoulder, face: PadFace, page: readonly BendMoveId[]): BendMoveId | null {
  return shoulder ? (page[PAD_FACES.indexOf(face)] ?? null) : null
}

export interface BendPadState {
  /** the shoulder that counts now: of several held, the one that went down last */
  shoulder: PadShoulder
  /** the shoulders held, the oldest first */
  held: HeldShoulder[]
  /** face buttons that went down for a move. A button keeps the job it went down for until it is let go: letting go of
   * the shoulder first does not turn X into a punch or A into a jump */
  taken: Record<PadFace, boolean>
}

export function newBendPad(): BendPadState {
  return { shoulder: null, held: [], taken: { A: false, B: false, X: false, Y: false, RT: false } }
}

export interface BendPadStep {
  moves: BendMoveId[]
  /** went down just now */
  punch: boolean
  jump: boolean
  /** ... and is being held */
  punchHeld: boolean
  jumpHeld: boolean
  /** RT with no shoulder: Block */
  blockHeld: boolean
  /** the right stick clicked: Switch Set */
  set: boolean
}

/**
 * One read of the controller: `down` / `prev` are its buttons now and at the last read (gamepad.ts BUTTON order).
 * `caught`: held in ice or stunned, or free again only just now. The screen says "press A", and a shoulder may still be
 * held from the move they were about to make: A is Break-Free all the same.
 */
export function stepBendPad(s: BendPadState, down: readonly boolean[], prev: readonly boolean[], page: readonly BendMoveId[], caught = false): BendPadStep {
  const out: BendPadStep = { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, set: false }
  s.held = s.held.filter((h) => down[SHOULDER_AT[h]])
  for (const h of SHOULDERS) if (down[SHOULDER_AT[h]] && !s.held.includes(h)) s.held.push(h)
  s.shoulder = s.held[s.held.length - 1] ?? null
  for (const face of PAD_FACES) {
    const i = FACE_AT[face]
    if (!down[i]) s.taken[face] = false
    if (!down[i] || prev[i]) continue
    const id = caught && face === 'A' ? 'break-free' : padMove(s.shoulder, face, page)
    if (id) {
      s.taken[face] = true
      out.moves.push(id)
    } else if (face === 'A') out.jump = true
    else if (face === 'X') out.punch = true
    else if (face !== 'RT') out.moves.push(face === 'B' ? 'dodge' : KIT.shot)
  }
  out.punchHeld = !!down[BUTTON.x] && !s.taken.X
  out.blockHeld = !!down[BUTTON.rt] && !s.taken.RT && !s.shoulder
  out.set = !!down[BUTTON.r3] && !prev[BUTTON.r3]
  out.jumpHeld = !!down[BUTTON.a] && !s.taken.A
  return out
}

/** A move's buttons on a controller, in its own names: `face` with a shoulder held (or on its own: the Dodge); `alone`
 * works with no shoulder. */
export function padCaps(id: BendMoveId, page: readonly BendMoveId[], style: PadStyle): { face: string; alone: string | null } {
  const n = PAD_NAMES[style]
  const face = (f: PadFace): string => n[f.toLowerCase() as 'a' | 'b' | 'x' | 'y' | 'rt']
  const own = padAlone(id)
  const at = page.indexOf(id)
  if (at >= 0) return { face: face(PAD_FACES[at]), alone: own ? face(own) : null }
  return { face: own ? face(own) : n.a, alone: null } // (Break-Free: the jump button)
}

// ---- where the phone's buttons sit ----------------------------------------------------------------------------------

export type PhoneSpot = 'punch' | 'jump' | 'dodge' | 'm0' | 'm1' | 'm2' | 'm3' | 'm4' | 'block' | 'set' | 'free'

/** A button: its middle, measured left (x) and up (y) from the bottom right corner of the usable screen, and its size. */
export interface PhoneRect {
  x: number
  y: number
  w: number
  h: number
  round: boolean
}

/**
 * The right thumb's buttons at size 1, in px. Punch keeps the corner and Jump the place left of it, where they always
 * were (Jump a little bigger: its three stages are three quick taps). Dodge has its own place between them, one roll of the
 * thumb from Punch, and Block (held; a parry is a press in the last moment) stands beside it, nearer than any move but the
 * first: what answers a blow is never a stretch. The page's five moves lie in an arc round those, the second at its outer
 * end and the fifth at the right edge; Switch Set stands on that edge right over
 * Punch. `free` is the big Break Free button, over the moves (which do nothing while held).
 */
export const PHONE_PAD: Record<PhoneSpot, PhoneRect> = {
  punch: { x: 54, y: 52, w: 88, h: 88, round: true },
  jump: { x: 140, y: 42, w: 70, h: 70, round: true },
  dodge: { x: 133, y: 122, w: 72, h: 72, round: true },
  m0: { x: 215, y: 40, w: 68, h: 62, round: false },
  m1: { x: 288, y: 110, w: 68, h: 62, round: false },
  m2: { x: 188, y: 180, w: 68, h: 62, round: false },
  m3: { x: 112, y: 195, w: 68, h: 62, round: false },
  m4: { x: 38, y: 219, w: 66, h: 62, round: false },
  block: { x: 215, y: 110, w: 66, h: 66, round: true },
  set: { x: 38, y: 147, w: 66, h: 66, round: false },
  free: { x: 160, y: 155, w: 172, h: 112, round: false },
}

/** How far the cluster reaches left and up at size 1. */
export const PHONE_REACH = { x: 322, y: 254 }
/** The smallest size. */
const PHONE_MIN = 0.96

/**
 * The size of the phone buttons: the HUD size setting, but never so big that they reach the duel's bars at the top or
 * the stick's half, and never so small that a thumb misses (`w`, `h` are the usable screen, notch and home bar off).
 */
export function phoneScale(w: number, h: number, hud = 1): number {
  const fit = Math.min((h - 112) / PHONE_REACH.y, (w * 0.54 - 40) / PHONE_REACH.x)
  return Math.max(PHONE_MIN, Math.min(1.25, fit, hud))
}

// ---- words --------------------------------------------------------------------------------------------------------

const HELD_WORD = { ice: 'Frozen!', stun: 'Stunned!' } as const

/** The line while the fighter is held. The key is F (or Space); on a controller, jump.
 * `mark` wraps the name of each button (the HUD draws them as keys). */
export function heldLine(held: 'ice' | 'stun', device: BendDevice, style: PadStyle, cap: (code: string) => string = keyCap, mark: (name: string) => string = (s) => s): string {
  const how =
    device === 'touch' ? 'Tap Break Free' : device === 'pad' ? `Press ${mark(PAD_NAMES[style].a)} to break free` : `Press ${mark(cap(FREE_KEY))} or ${mark('Space')} to break free`
  return `${HELD_WORD[held]} ${how}`
}

/** The same line once the press has counted: the ice bursts a moment later, on the move's own frame. */
export function breakingLine(held: 'ice' | 'stun'): string {
  return `${HELD_WORD[held]} Breaking free…`
}

/**
 * The tip as a match begins (the page's hint line, on a phone the start card): what the buttons on screen do not say
 * themselves. The usual tip names keys and buttons that do something else in Trial 2.
 */
export function bendHint(device: BendDevice, style: PadStyle): string {
  const n = PAD_NAMES[style]
  if (device === 'touch') return 'Left thumb runs, drag on the right to look. Five moves are under your thumb: Set brings the next five. Hold Block to guard.'
  if (device === 'pad') return `Hold ${n.lb}, ${n.lt} or ${n.rb} and press a button for a move; ${n.r3}: next set. Alone, ${n.a} jumps, ${n.b} dodges, ${n.x} punches, ${n.y} throws, ${n.rt} blocks.`
  return 'WASD runs, Shift sprints. Click punches, hold the right button to block, Space jumps. 1 to 5 use your moves, Tab brings your next five moves.'
}

/** What Switch Set is on. */
export function setWord(device: BendDevice, style: PadStyle): string {
  return device === 'touch' ? 'the Set button' : device === 'pad' ? PAD_NAMES[style].r3 : 'Tab'
}
function blockWord(device: BendDevice, style: PadStyle): string {
  return device === 'touch' ? 'the Block button' : device === 'pad' ? PAD_NAMES[style].rt : 'K or the right mouse button'
}

/** What the "?" card also tells of outside Trial 2: the mode's goal, locking on, and the Harmonist's four elements. */
export interface BendGuideOpen {
  goal: string
  lock: boolean
  all: boolean
}

/** The "?" card in Trial 2: what to do, then every move with the button it is on. */
export function bendGuide(device: BendDevice, style: PadStyle, open: BendGuideOpen | null = null): [label: string, text: string][] {
  const n = PAD_NAMES[style]
  const pages = getPages(KIT_ID)
  // where the move is: the sets it is on, and its button on the first of them
  const button = (id: BendMoveId): string => {
    if (id === 'dodge') return device === 'keys' ? keyCap(DODGE_KEY) : device === 'touch' ? 'always there' : n.b
    const on = pages.flatMap((p, i) => (p.includes(id) ? [i] : []))
    if (!on.length) return 'on none of your sets'
    const sets = `set ${on.map((i) => i + 1).join(' and ')}`
    if (device === 'touch') return sets
    const at = pages[on[0]].indexOf(id)
    return `${sets}, ${device === 'keys' ? keyCap(PAGE_KEYS[0][at]) : `${n.lb} + ${padCaps(id, pages[on[0]], style).face}`}`
  }
  return [
    ['Goal:', open?.goal ?? 'Knock the other warrior out. A move costs stamina, and stamina comes back between moves.'],
    ['Controls:', bendHint(device, style)],
    ...KIT.order.map((id): [string, string] => [`${BEND_MOVES[id].name} (${button(id)}):`, BEND_MOVES[id].note]),
['Sets:', `Your moves come in sets of five. ${setWord(device, style).replace(/^t/, 'T')} goes on to the next, round to the first${device === 'keys' ? '; Shift + Tab goes back, Z X C G go straight to set 1 to 4' : ''}. Settings, Moves puts the moves you like on the buttons you like.`],
    ['Charge:', 'Hold a move\'s button and it gathers strength; let go and it goes off bigger and harder, the longer the more. A blow that staggers you, a jump or Block loses it.'],
    ['Block:', `Hold ${blockWord(device, style)}: your element takes what comes from the front, and your stamina pays for it. Raised at the last moment it throws a blow off. What comes up under your feet goes past it.`],
    ['Walls:', 'With a wall of yours standing, press its button again: it goes at them.'],
    ['Jump:', 'Once to jump, again in the air to go higher, a third time to flip the way you push: forward, back, left or right.'],
    ['In the air:', 'After the second jump, Punch dives into the ground, and Jump held rides your element for as long as your stamina lasts.'],
    ...(KIT.order.includes('splitstone') ? [['Pillar:', `The second jump raises a stone pillar under you: one a jump, one standing at a time, and ${PILLAR.cooldown} seconds before the next. The readout by your stamina says when.`] as [string, string]] : []),
    ...(open?.lock ? [['Lock on:', device === 'touch' ? 'Tap a foe, tap the ground to let go; flick left or right to switch. Without it a move goes at whoever is in front of you.' : device === 'pad' ? `${n.up} locks on to a foe and lets go; flick the right stick to switch. Without it a move goes at whoever is in front of you.` : 'H or the middle mouse button; comma and period switch. Without it a move goes at whoever is in front of you.'] as [string, string]] : []),
    ...(open?.all ? [['Elements:', device === 'touch' ? 'Tap an element over your stamina: its moves take the buttons.' : device === 'pad' ? `${n.right} goes on to the next element.` : 'Y goes on to the next element, Shift + Y back.'] as [string, string], ['Harmony Storm:', device === 'touch' ? 'The round Storm button, once your meter is full.' : device === 'pad' ? `${n.back}, once your meter is full.` : 'N, once your meter is full.'] as [string, string]] : []),
    ['Cover:', 'Walls stop what flies at them, yours and theirs alike, until they break. What runs along the ground goes under your own.'],
    ['Ice:', `${heldLine('ice', device, style)}.`],
  ]
}

/** Why a press did nothing. */
export const DENY_WORDS: Record<BendDeny, string> = {
  stamina: 'Not enough stamina',
  cooldown: 'Not ready yet',
  held: 'Break free first',
  air: 'Land first',
}

// ---- the page -----------------------------------------------------------------------------------------------------

/** What the controller part gives back to Input each time the pad is read (Punch and Jump stay Input's). */
export interface BendPadHolds {
  attack: boolean
  jump: boolean
  jumpEdge: boolean
  block: boolean
}

/** What this needs of the game's Input (input.ts). */
export interface BendHost {
  /** on: the keys and pad buttons of the moves no longer do their usual jobs */
  bending: boolean
  /** hears the controller each time Input reads it in a fight, real or the test hook's; `moved` = a stick is pushed */
  bendPad: ((down: readonly boolean[], prev: readonly boolean[], moved: boolean) => BendPadHolds) | null
  /** whether Block is held now */
  bendBlock?: (() => boolean) | null
  /** a controller was the last thing used */
  padActive: boolean
}

/** The game's Input puts itself here when it is made, so `new BendInput()` needs nothing passed in. */
export const BEND_HOST: { input: BendHost | null } = { input: null }

/** A move's button that can be held: down, up, or (null) lost: the touch was taken away, the page lost the keyboard. */
export interface BendHold {
  id: BendMoveId | null
  down: boolean
}

export interface BendPress {
  moves: BendMoveId[]
  punch: boolean
  jump: boolean
}

/** A press nobody took for this long (ms) is dropped: one made during the countdown must not go off when it ends. */
const STALE = 400
const NO_HOLDS: readonly BendHold[] = []

/** Whether the page shows its touch controls (the same rule as style.css `#touch`). */
function touchScreen(): boolean {
  return window.matchMedia('(pointer: coarse), (max-width: 760px)').matches
}

/** Whether a menu or card has the keys now (the pause menu, settings, help, the account). */
function cardOpen(): boolean {
  return document.body.classList.contains('ebf-paused') || !!document.querySelector('#ebs-settings-overlay, #ebt-tutorial, #eba-overlay, #ebcd-overlay, .ebfp-root:not([hidden])')
}

export class BendInput {
  private host: BendHost | null
  private on = false
  private queue: { what: BendMoveId | 'punch' | 'jump'; at: number }[] = []
  private last: BendDevice = 'keys'
  private pad = newBendPad()
  private caps = new Map<string, string>()
  /** holding a move's button charges it (hold-charge.ts): `down` / `up` then come out of `takeHolds`. Off (Online 1v1, the
   * lessons): a press is a press */
  charges = false
  private holds: { id: BendMoveId | null; down: boolean; at: number }[] = []
  /** which move each key and pad button went down for */
  private readonly keysDown = new Map<string, BendMoveId>()
  private readonly padDown = new Map<PadFace, BendMoveId>()
  /** the last move asked for: the HUD marks this one when the game refuses it */
  asked: BendMoveId | null = null
  /** held, or free again only a moment ago (the HUD sets it): the Break-Free buttons do nothing else, so the last tap of
   * a hurried hand does not throw a Tidal Rush nobody wanted */
  caught = false
  /** the side of the element last bent (the runner keeps it the same as the fighter's own; a move sets it) */
  stance: BendStance = 'earth'
  /** the page each bender is on (the Harmonist has four) */
  private pageAt: Record<BendKitId, number> = { earth: 0, water: 0, fire: 0, air: 0 }
  /** the Harmonist: Y (D-pad right / left, the round chips on a phone) goes on to the next element */
  all = false
  private step: 1 | -1 | 0 = 0
  /** the phone's Block button is under a finger (bending-hud.ts) */
  blockTouch = false
  /** the test hook `hold({ block: true })` */
  blockHeld = false
  private rightDown = false
  private kDown = false
  private padBlock = false
  /** goes up when a key turns out to be called something else on this keyboard */
  capsN = 0

  /** `host` only for tests: by default the game's own Input. */
  constructor(host: BendHost | null = null) {
    this.host = host
  }

  /** on = Trial 2 is being played: keys, pad chords and phone buttons are live. Safe to call again at every round. */
  setActive(on: boolean): void {
    const host = this.host ?? BEND_HOST.input
    if (host) {
      host.bending = on
      host.bendPad = on ? this.onPad : null
      host.bendBlock = on ? () => this.blocking : null
    }
    this.queue.length = this.holds.length = 0
    this.pad = newBendPad()
    this.caught = false
    this.letGo()
    if (on) this.stance = stancesOf(KIT)[0]
    if (on === this.on) return
    this.on = on
    if (on) {
      this.last = host?.padActive ? 'pad' : touchScreen() ? 'touch' : 'keys'
      // capture phase: before the move wheel (Z), the target switch (X) and Input itself hear the key
      window.addEventListener('keydown', this.onKey, true)
      window.addEventListener('keyup', this.onKeyUp, true)
      window.addEventListener('mousedown', this.onMouse, true)
      window.addEventListener('mouseup', this.onMouseUp, true)
      window.addEventListener('blur', this.letGo)
      window.addEventListener('pointerdown', this.onPointer, true)
      this.readLayout()
    } else {
      window.removeEventListener('keydown', this.onKey, true)
      window.removeEventListener('keyup', this.onKeyUp, true)
      window.removeEventListener('mousedown', this.onMouse, true)
      window.removeEventListener('mouseup', this.onMouseUp, true)
      window.removeEventListener('blur', this.letGo)
      window.removeEventListener('pointerdown', this.onPointer, true)
    }
  }

  /** A move's button went down (the phone buttons call this; keys and pad come through here too). */
  push(id: BendMoveId): void {
    if (!this.on) return
    this.asked = id
    this.add(id)
  }

  /** A move's button goes down and may be held: it goes off at once, or (`charges`) as `up` or the runner say. */
  down(id: BendMoveId): void {
    if (!this.charges) return this.push(id)
    if (!this.on) return
    this.asked = id
    this.holds.push({ id, down: true, at: performance.now() })
  }

  /** ... and up again. */
  up(id: BendMoveId): void {
    if (this.on && this.charges) this.holds.push({ id, down: false, at: performance.now() })
  }

  /** The finger was taken away without letting go (a call, a gesture of the system): what it held is dropped. */
  lost(): void {
    if (this.on && this.charges) this.holds.push({ id: null, down: false, at: performance.now() })
  }

  /** The held buttons since the last call, in order (a stale press is dropped as in `take`; letting go never is). */
  takeHolds(): readonly BendHold[] {
    if (!this.holds.length) return NO_HOLDS
    const now = performance.now()
    const out = this.holds.filter((h) => !h.down || now - h.at <= STALE)
    this.holds = []
    return out
  }

  /** The page in use, from 0 (a page taken away in Settings meanwhile leaves the last). */
  get page(): number {
    return Math.min(this.pageAt[KIT_ID], this.pages - 1)
  }

  get pages(): number {
    return getPages(KIT_ID).length
  }

  /** The five moves under the fingers now. */
  get moves(): readonly BendMoveId[] {
    return getPages(KIT_ID)[this.page]
  }

  /** Switch Set: the next page, round to the first. */
  nextPage(step: 1 | -1 = 1): void {
    if (this.on) this.pageAt[KIT_ID] = turnPage(this.page, this.pages, step)
  }

  /** Straight to a page, if there is one. */
  setPage(page: number): void {
    if (this.on && page >= 0 && page < this.pages) this.pageAt[KIT_ID] = page
  }

  /** A match begins: everybody on their first page. */
  firstPages(): void {
    this.pageAt = { earth: 0, water: 0, fire: 0, air: 0 }
  }

  /** The Harmonist asks for the next (or the last) element. */
  askElement(step: 1 | -1): void {
    if (this.on && this.all) this.step = step
  }

  takeElement(): 1 | -1 | 0 {
    const s = this.step
    this.step = 0
    return s
  }

  /** Block is being held, on whatever it is held. */
  get blocking(): boolean {
    return this.on && (this.rightDown || this.kDown || this.padBlock || this.blockTouch || this.blockHeld)
  }

  /** The presses since the last call, in order. Once per game step; empties the queue. */
  take(): BendPress {
    const out: BendPress = { moves: [], punch: false, jump: false }
    if (!this.queue.length) return out
    const now = performance.now()
    for (const q of this.queue) {
      if (now - q.at > STALE) continue
      if (q.what === 'punch') out.punch = true
      else if (q.what === 'jump') out.jump = true
      else out.moves.push(q.what)
    }
    this.queue.length = 0
    return out
  }

  /** What was used last. */
  device(): BendDevice {
    return this.last
  }

  /** The controller's shoulder being held (the HUD lights the moves up). */
  shoulder(): PadShoulder {
    return this.last === 'pad' ? this.pad.shoulder : null
  }

  /** What a key says on this keyboard. */
  keyCap = (code: string): string => this.caps.get(code) ?? keyCap(code)

  dispose(): void {
    this.setActive(false)
  }

  private letGo = (): void => {
    if (this.keysDown.size || this.padDown.size) this.lost()
    this.keysDown.clear()
    this.padDown.clear()
    this.rightDown = this.kDown = this.padBlock = this.blockTouch = this.blockHeld = false
  }

  private add(what: BendMoveId | 'punch' | 'jump'): void {
    this.queue.push({ what, at: performance.now() })
  }

  private onKey = (e: KeyboardEvent): void => {
    if (cardOpen()) return
    // the controller's Menu button comes through as a P key nobody pressed: not a keyboard in use
    if (e.isTrusted) this.last = 'keys'
    if (e.ctrlKey || e.metaKey || e.altKey) return // a browser shortcut (reload, find ...), not a move
    if (e.key.length === 1 && !e.shiftKey && e.key !== ' ') this.learn(e.code, e.key)
    const at = pageKey(e.code)
    const set = e.code === SET_KEY ? -1 : (SET_KEYS as readonly string[]).indexOf(e.code)
    if (at >= 0 || e.code === DODGE_KEY || e.code === SET_KEY || set >= 0) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (e.code === SET_KEY) this.nextPage(e.shiftKey ? -1 : 1)
      else if (set >= 0) this.setPage(set)
      else if (this.caught && e.code === FREE_KEY) this.push('break-free')
      else if (at < 0) this.push('dodge')
      else {
        this.keysDown.set(e.code, this.moves[at])
        this.down(this.moves[at])
      }
      return
    }
    if (e.repeat) return
    if (e.code === ELEMENT_KEY) this.askElement(e.shiftKey ? -1 : 1)
    if (e.code === BLOCK_KEY) this.kDown = true
    if (e.code === 'KeyJ') this.add('punch')
    else if (e.code === 'Space') this.add('jump')
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    const id = this.keysDown.get(e.code)
    if (id) {
      this.keysDown.delete(e.code)
      this.up(id)
    }
    if (e.code === BLOCK_KEY) this.kDown = false
  }

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.rightDown = false
  }

  // The mouse punches only once it is caught (the click before that catches it), as in Input.
  private onMouse = (e: MouseEvent): void => {
    if (e.button === 0 && document.pointerLockElement && !cardOpen()) this.add('punch')
    if (e.button === 2 && document.pointerLockElement && !cardOpen()) this.rightDown = true
  }

  // A finger, or the mouse (in a narrow window that works the on-screen buttons too). Punch and Jump are the page's own.
  private onPointer = (e: PointerEvent): void => {
    if (cardOpen()) return
    this.last = touchScreen() ? 'touch' : 'keys'
    const t = e.target instanceof Element ? e.target : null
    if (t?.closest('#btn-attack')) this.add('punch')
    else if (t?.closest('#btn-jump')) this.add('jump')
  }

  private onPad = (down: readonly boolean[], prev: readonly boolean[], moved: boolean): BendPadHolds => {
    if (moved || down.some((d, i) => d && !prev[i])) this.last = 'pad'
    const st = stepBendPad(this.pad, down, prev, this.moves, this.caught)
    if (st.set) this.nextPage()
    if (down[BUTTON.right] && !prev[BUTTON.right]) this.askElement(1)
    // (each move came from one of the face buttons that just went down, in their order)
    let n = 0
    for (const face of PAD_FACES) {
      const i = FACE_AT[face]
      const held = this.padDown.get(face)
      if (held && !down[i]) {
        this.padDown.delete(face)
        this.up(held)
      }
      if (!down[i] || prev[i] || !(this.pad.taken[face] || face === 'B' || face === 'Y')) continue
      const id = st.moves[n++]
      if (!id) continue
      if (id === 'dodge' || id === 'break-free') this.push(id)
      else {
        this.padDown.set(face, id)
        this.down(id)
      }
    }
    this.padBlock = st.blockHeld
    if (st.punch) this.add('punch')
    if (st.jump) this.add('jump')
    return { attack: st.punchHeld, jump: st.jumpHeld, jumpEdge: st.jump, block: st.blockHeld }
  }

  private learn(code: string, name: string): void {
    const cap = name.toUpperCase()
    if (this.keyCap(code) === cap) return
    this.caps.set(code, cap)
    this.capsN++
  }

  // The real letters of a keyboard that is not a US one (Chrome and Edge tell; elsewhere each key teaches its own).
  private readLayout(): void {
    const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<{ get(code: string): string | undefined }> } }).keyboard
    kb?.getLayoutMap?.().then(
      (map) => {
        for (const row of ROWS) {
          for (const code of row) {
            const c = map.get(code)
            if (c) this.learn(code, c)
          }
        }
      },
      () => {}, // not allowed here (an embedded page): the US names stay
    )
  }
}
