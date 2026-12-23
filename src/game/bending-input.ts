// Trial 2 "Stone and Tide": how the eighteen moves are pressed, on a keyboard, a controller and a phone.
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
import { BEND_KITS, BEND_MOVES, BEND_ORDER, FAMILY_NAME, familyMoves, freeOf, inStance, stancesOf, type BendButtons, type BendFamily, type BendKitId, type BendMoveId, type BendStance } from './bending-moves.ts'
import { BUTTON, PAD_NAMES, type PadStyle } from './gamepad.ts'

export type BendDevice = 'keys' | 'pad' | 'touch'

/** The moves under the fingers now: those of the player's element, on the same keys whoever they are (bending-moves.ts). */
let KIT: BendButtons = BEND_KITS.stone
export function useBendKit(id: BendKitId): void {
  KIT = BEND_KITS[id]
}
export const bendKit = (): BendButtons => KIT
/** The button that also breaks free: the fourth of the last group. */
export const freeMove = (): BendMoveId => freeOf(KIT)[0]

// ---- keyboard -----------------------------------------------------------------------------------------------------

/**
 * KeyboardEvent.code (the key's place, so it works on every layout): the first is the one shown. Earth is on the number
 * row, Stone and Water under the left hand beside WASD; the rest of the number row is a second set. Ice is on Water's
 * keys: the stance (`STANCE_KEY`) says which of the two they bend (Fire's Lightning and Air's Sky the same).
 */
const KEYS: Partial<Record<BendMoveId, readonly string[]>> = {
  splitstone: ['Digit1'],
  'stone-wall': ['Digit2'],
  'slab-shot': ['Digit3'],
  'rock-gauntlets': ['Digit4'],
  'earth-block': ['KeyZ', 'Digit5'],
  'mountain-spikes': ['KeyX', 'Digit6'],
  'stone-ride': ['KeyC', 'Digit7'],
  dodge: ['KeyV', 'Digit8'],
  'stone-kick': ['KeyG'],
  'water-jet': ['KeyQ', 'Digit9'],
  'water-wall': ['KeyE', 'Digit0'],
  'water-whip': ['KeyR', 'Minus'],
  'tidal-rush': ['KeyF', 'Equal'],
  'water-spout': ['KeyT'],
  'ice-spikes': ['KeyQ', 'Digit9'],
  'ice-wall': ['KeyE', 'Digit0'],
  'frost-nova': ['KeyR', 'Minus'],
  'ice-prison': ['KeyF', 'Equal'],
  // no key of its own: the Tidal Rush key or Space, while held
  'break-free': [],
}
// (Fire and Air: the same places)
for (const kit of [BEND_KITS.fire, BEND_KITS.air]) kit.order.forEach((id, i) => (KEYS[id] ??= KEYS[BEND_ORDER[i]]))
export const BEND_KEYS = KEYS as Record<BendMoveId, readonly string[]>

const KEY_TO_PLACE = new Map<string, number>()
BEND_ORDER.forEach((id, i) => {
  if (BEND_MOVES[id].family !== 'ice') for (const code of BEND_KEYS[id]) KEY_TO_PLACE.set(code, i)
})

/** The last group's other stance; and Block, held (the right mouse button does it too). */
export const STANCE_KEY = 'Tab'
export const BLOCK_KEY = 'KeyK'

/** The move on a key, in the first stance (`inStance` for the other). */
export function keyMove(code: string): BendMoveId | null {
  const i = KEY_TO_PLACE.get(code)
  return i === undefined ? null : KIT.order[i]
}

/** What a key says on a US keyboard ('KeyZ' = Z). `BendInput.keyCap` knows better where the browser tells the layout. */
export function keyCap(code: string): string {
  const m = /^(?:Key|Digit)(.)$/.exec(code)
  if (m) return m[1]
  return code === 'Minus' ? '-' : code === 'Equal' ? '=' : code
}

// ---- controller ---------------------------------------------------------------------------------------------------

export type PadShoulder = 'LB' | 'LT' | 'RB' | null
type HeldShoulder = Exclude<PadShoulder, null>
/** (RT is the fifth: Stone's Flying Kick and Water's Water Spout; with no shoulder it is Block) */
export type PadFace = 'A' | 'B' | 'X' | 'Y' | 'RT'

export const PAD_FACES: readonly PadFace[] = ['A', 'B', 'X', 'Y', 'RT']
/** Hold this shoulder for that family. */
export const SHOULDER_OF: Record<BendFamily, HeldShoulder> = {
  earth: 'LB', stone: 'LT', water: 'RB', ice: 'RB', fist: 'LB', kick: 'LT', blaze: 'RB', spark: 'RB', gust: 'LB', wind: 'LT', storm: 'RB', sky: 'RB',
}
const familyOf = (h: HeldShoulder): BendFamily => KIT.families[SHOULDERS.indexOf(h)]
/** The two moves that also have a face button of their own, with no shoulder held: the Dodge and the plain shot (a slab,
 *  a fireball, a blade of wind). */
export const PAD_ALONE: Partial<Record<BendMoveId, PadFace>> = { dodge: 'B', 'slab-shot': 'Y', 'fire-ball': 'Y', 'air-blade': 'Y' }

const FACE_AT: Record<PadFace, number> = { A: BUTTON.a, B: BUTTON.b, X: BUTTON.x, Y: BUTTON.y, RT: BUTTON.rt }
const SHOULDER_AT: Record<HeldShoulder, number> = { LB: BUTTON.lb, LT: BUTTON.lt, RB: BUTTON.rb }
const SHOULDERS: readonly HeldShoulder[] = ['LB', 'LT', 'RB']

/** A newly pressed face button with a shoulder held is that family's move 1-5 (Water's; `inStance` for Ice's); with none it is null: the plain
 * A jump / X punch / B Dodge / Y Slab Shot (`stepBendPad`). */
export function padMove(shoulder: PadShoulder, face: PadFace): BendMoveId | null {
  if (!shoulder) return null
  return familyMoves(familyOf(shoulder))[PAD_FACES.indexOf(face)] ?? null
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
  /** the right stick clicked: Water <-> Ice */
  stance: boolean
}

/**
 * One read of the controller: `down` / `prev` are its buttons now and at the last read (gamepad.ts BUTTON order).
 * `caught`: held in ice or stunned, or free again only just now. The screen says "press A", and a shoulder may still be
 * held from the move they were about to make: A is Break-Free all the same, and so is Tidal Rush.
 */
export function stepBendPad(s: BendPadState, down: readonly boolean[], prev: readonly boolean[], caught = false): BendPadStep {
  const out: BendPadStep = { moves: [], punch: false, jump: false, punchHeld: false, jumpHeld: false, blockHeld: false, stance: false }
  s.held = s.held.filter((h) => down[SHOULDER_AT[h]])
  for (const h of SHOULDERS) if (down[SHOULDER_AT[h]] && !s.held.includes(h)) s.held.push(h)
  s.shoulder = s.held[s.held.length - 1] ?? null
  for (const face of PAD_FACES) {
    const i = FACE_AT[face]
    if (!down[i]) s.taken[face] = false
    if (!down[i] || prev[i]) continue
    const id = caught && (face === 'A' || padMove(s.shoulder, face) === freeMove()) ? 'break-free' : padMove(s.shoulder, face)
    if (id) {
      s.taken[face] = true
      out.moves.push(id)
    } else if (face === 'A') out.jump = true
    else if (face === 'X') out.punch = true
    else if (face !== 'RT') out.moves.push(face === 'B' ? 'dodge' : KIT.order[2])
  }
  out.punchHeld = !!down[BUTTON.x] && !s.taken.X
  out.blockHeld = !!down[BUTTON.rt] && !s.taken.RT && !s.shoulder
  out.stance = !!down[BUTTON.r3] && !prev[BUTTON.r3]
  out.jumpHeld = !!down[BUTTON.a] && !s.taken.A
  return out
}

/** A move's buttons on a controller, in its own names: hold `shoulder`, press `face`; `alone` works with no shoulder. */
export function padCaps(id: BendMoveId, style: PadStyle): { shoulder: string; face: string; alone: string | null } {
  const n = PAD_NAMES[style]
  const face = (f: PadFace): string => n[f.toLowerCase() as 'a' | 'b' | 'x' | 'y' | 'rt']
  const family = BEND_MOVES[id].family
  const i = familyMoves(family).indexOf(id)
  if (i >= 0) {
    const h = SHOULDER_OF[family]
    const own = PAD_ALONE[id]
    return { shoulder: n[h.toLowerCase() as 'lb' | 'lt' | 'rb'], face: face(PAD_FACES[i]), alone: own ? face(own) : null }
  }
  return { shoulder: '', face: n.a, alone: null } // Break-Free: the jump button
}

// ---- where the phone's buttons sit ----------------------------------------------------------------------------------

export type PhoneSpot = 'punch' | 'jump' | 'dodge' | 'm0' | 'm1' | 'm2' | 'm3' | 'm4' | 'block' | 'earth' | 'stone' | 'water' | 'free'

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
 * were. Block (held) stands at the outer end of the arc. Dodge has its own place between them, one roll of the thumb from Punch, whichever family is chosen. The other
 * moves of the family lie in an arc round those three (`m4`: Water's fifth, outside the arc); the family tabs go up the right edge over Punch. `free` is the
 * big Break Free button, over the moves (which do nothing while held).
 */
export const PHONE_PAD: Record<PhoneSpot, PhoneRect> = {
  punch: { x: 54, y: 52, w: 88, h: 88, round: true },
  jump: { x: 140, y: 42, w: 66, h: 66, round: true },
  dodge: { x: 133, y: 122, w: 72, h: 72, round: true },
  m0: { x: 215, y: 40, w: 68, h: 62, round: false },
  m1: { x: 215, y: 110, w: 68, h: 62, round: false },
  m2: { x: 188, y: 180, w: 68, h: 62, round: false },
  m3: { x: 112, y: 195, w: 68, h: 62, round: false },
  m4: { x: 288, y: 75, w: 68, h: 62, round: false },
  block: { x: 288, y: 146, w: 66, h: 66, round: true },
  earth: { x: 38, y: 127, w: 64, h: 46, round: false },
  stone: { x: 38, y: 179, w: 64, h: 46, round: false },
  water: { x: 38, y: 231, w: 64, h: 46, round: false },
  free: { x: 160, y: 155, w: 172, h: 112, round: false },
}

/** How far the cluster reaches left and up at size 1. */
export const PHONE_REACH = { x: 322, y: 254 }
/** The smallest size: the family tabs stay 44 px high. */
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

/** The line while the fighter is held. The key is the one Tidal Rush is on (or Space); on a controller, jump.
 * `mark` wraps the name of each button (the HUD draws them as keys). */
export function heldLine(held: 'ice' | 'stun', device: BendDevice, style: PadStyle, cap: (code: string) => string = keyCap, mark: (name: string) => string = (s) => s): string {
  const how =
    device === 'touch' ? 'Tap Break Free' : device === 'pad' ? `Press ${mark(PAD_NAMES[style].a)} to break free` : `Press ${mark(cap(BEND_KEYS[freeMove()][0]))} or ${mark('Space')} to break free`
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
  const [one, two] = stanceNames()
  if (device === 'touch') return `Left thumb runs, drag on the right to look. The tabs change your moves; tap ${one} again for ${two}. Hold Block to guard.`
  if (device === 'pad') return `Hold ${n.lb}, ${n.lt} or ${n.rb} and press a button for a move. Alone, ${n.a} jumps, ${n.b} dodges, ${n.x} punches, ${n.y} throws, ${n.rt} blocks. ${n.r3}: ${one} or ${two}.`
  return `WASD runs, Shift sprints. Click punches, hold the right button to block, Space jumps. Tab turns ${one} to ${two}.`
}

/** What the two stances of the player's bender are called. */
const stanceNames = (): string[] => stancesOf(KIT).map((s) => FAMILY_NAME[s])

/** What the stance is switched with, and what Block is held with. */
export function stanceWord(device: BendDevice, style: PadStyle): string {
  return device === 'touch' ? `Tapping the ${stanceNames()[0]} tab again` : device === 'pad' ? PAD_NAMES[style].r3 : 'Tab'
}
function blockWord(device: BendDevice, style: PadStyle): string {
  return device === 'touch' ? 'the Block button' : device === 'pad' ? PAD_NAMES[style].rt : 'K or the right mouse button'
}

/** The "?" card in Trial 2: what to do, then every move with the button it is on. */
export function bendGuide(device: BendDevice, style: PadStyle): [label: string, text: string][] {
  const button = (id: BendMoveId): string => {
    if (device === 'keys') return keyCap(BEND_KEYS[id][0])
    if (device === 'touch') return id === 'dodge' ? 'always there' : FAMILY_NAME[BEND_MOVES[id].family]
    const c = padCaps(id, style)
    return `${c.shoulder} + ${c.face}`
  }
  return [
    ['Goal:', 'Knock the other bender out. A move costs stamina, and stamina comes back between moves.'],
    ['Controls:', bendHint(device, style)],
    ...KIT.order.map((id): [string, string] => [`${BEND_MOVES[id].name} (${button(id)}):`, BEND_MOVES[id].note]),
    [`${stanceNames().join(' and ')}:`, `One set of buttons, two stances. ${stanceWord(device, style)} turns ${stanceNames().join(' to ')} and back.`],
    ['Block:', `Hold ${blockWord(device, style)}: your element takes what comes from the front, and your stamina pays for it. Raised at the last moment it throws a blow off. What comes up under your feet goes past it.`],
    ['Walls:', 'With a wall of yours standing, press its button again: it goes at them.'],
    ['In the air:', 'Jump twice to flip the way you push. Then Punch dives into the ground, and Jump held rides your element for as long as your stamina lasts.'],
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
  /** on: the keys and pad buttons of the eighteen moves no longer do their usual jobs */
  bending: boolean
  /** hears the controller each time Input reads it in a fight, real or the test hook's; `moved` = a stick is pushed */
  bendPad: ((down: readonly boolean[], prev: readonly boolean[], moved: boolean) => BendPadHolds) | null
  /** a controller was the last thing used */
  padActive: boolean
}

/** The game's Input puts itself here when it is made, so `new BendInput()` needs nothing passed in. */
export const BEND_HOST: { input: BendHost | null } = { input: null }

export interface BendPress {
  moves: BendMoveId[]
  punch: boolean
  jump: boolean
}

/** A press nobody took for this long (ms) is dropped: one made during the countdown must not go off when it ends. */
const STALE = 400

/** Whether the page shows its touch controls (the same rule as style.css `#touch`). */
function touchScreen(): boolean {
  return window.matchMedia('(pointer: coarse), (max-width: 760px)').matches
}

/** Whether a menu or card has the keys now (the pause menu, settings, help, the account). */
function cardOpen(): boolean {
  return document.body.classList.contains('ebf-paused') || !!document.querySelector('#ebs-settings-overlay, #ebt-tutorial, #eba-overlay')
}

export class BendInput {
  private host: BendHost | null
  private on = false
  private queue: { what: BendMoveId | 'punch' | 'jump'; at: number }[] = []
  private last: BendDevice = 'keys'
  private pad = newBendPad()
  private caps = new Map<string, string>()
  /** the last move asked for: the HUD marks this one when the game refuses it */
  asked: BendMoveId | null = null
  /** held, or free again only a moment ago (the HUD sets it): the Break-Free buttons do nothing else, so the last tap of
   * a hurried hand does not throw a Tidal Rush nobody wanted */
  caught = false
  /** what the last group's buttons bend now (the runner keeps it the same as the fighter's own) */
  stance: BendStance = 'water'
  /** the phone's Block button is under a finger (bending-hud.ts) */
  blockTouch = false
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
    }
    this.queue.length = 0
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

  /** Water <-> Ice, Blaze <-> Lightning, Storm <-> Sky. */
  toggleStance(): void {
    const [one, two] = stancesOf(KIT)
    if (this.on) this.stance = this.stance === one ? two : one
  }

  /** Block is being held, on whatever it is held. */
  get blocking(): boolean {
    return this.on && (this.rightDown || this.kDown || this.padBlock || this.blockTouch)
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

  /** The controller's shoulder being held (the HUD lights that family up). */
  shoulder(): PadShoulder {
    return this.last === 'pad' ? this.pad.shoulder : null
  }

  /** What a key says on this keyboard. */
  keyCap = (code: string): string => this.caps.get(code) ?? keyCap(code)

  dispose(): void {
    this.setActive(false)
  }

  private letGo = (): void => {
    this.rightDown = this.kDown = this.padBlock = this.blockTouch = false
  }

  /** A key or a face button of the shared set: the move it means in this stance. */
  private pressed(id: BendMoveId): void {
    const to = inStance(id, this.stance)
    if (to) this.push(to)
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
    const id = keyMove(e.code)
    if (id) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) this.push(this.caught && id === freeMove() ? 'break-free' : inStance(id, this.stance) ?? id)
      return
    }
    if (e.code === STANCE_KEY) {
      // (nothing to lock on to here: every move finds the foe by itself)
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) this.toggleStance()
      return
    }
    if (e.repeat) return
    if (e.code === BLOCK_KEY) this.kDown = true
    if (e.code === 'KeyJ') this.add('punch')
    else if (e.code === 'Space') this.add('jump')
  }

  private onKeyUp = (e: KeyboardEvent): void => {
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
    const st = stepBendPad(this.pad, down, prev, this.caught)
    if (st.stance) this.toggleStance()
    for (const id of st.moves) this.pressed(id)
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
        for (const id of BEND_ORDER) {
          for (const code of BEND_KEYS[id]) {
            const c = map.get(code)
            if (c) this.learn(code, c)
          }
        }
      },
      () => {}, // not allowed here (an embedded page): the US names stay
    )
  }
}
