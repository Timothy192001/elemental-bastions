// Pure controller rules (Xbox / PlayStation / any "standard" gamepad): the button map, stick dead
// zones and look curve, button edges, and menu navigation by direction. No DOM, no browser APIs,
// so it is tested in gamepad.test.ts. input.ts reads the real pads and applies these.

/** Standard gamepad button indices (W3C "standard" mapping: Xbox names, PlayStation in brackets). */
export const BUTTON = {
  a: 0, // A (Cross)
  b: 1, // B (Circle)
  x: 2, // X (Square)
  y: 3, // Y (Triangle)
  lb: 4, // LB (L1)
  rb: 5, // RB (R1)
  lt: 6, // LT (L2)
  rt: 7, // RT (R2)
  back: 8, // View / Back (Share / Create)
  start: 9, // Menu / Start (Options)
  l3: 10, // left stick click
  r3: 11, // right stick click
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const

export type PadAction = 'jump' | 'dodge' | 'strike' | 'element' | 'block' | 'swap' | 'dash' | 'pause' | 'sprint' | 'skill' | 'skillSwap' | 'storm' | 'nextMove' | 'prevMove'

/** Which buttons do what in a match. Several buttons can share an action. */
export const PAD_MAP: Record<PadAction, readonly number[]> = {
  jump: [BUTTON.a],
  dodge: [BUTTON.b],
  strike: [BUTTON.x, BUTTON.rt],
  element: [BUTTON.y],
  block: [BUTTON.lt],
  swap: [BUTTON.lb],
  dash: [BUTTON.rb],
  pause: [BUTTON.start],
  sprint: [BUTTON.l3],
  // the second element button (8.9): D-pad up uses the skill, D-pad down steps through the skills
  skill: [BUTTON.up],
  skillSwap: [BUTTON.down],
  // Tim 14 Dec ("cycle through my moves"): D-pad right / left step forward / back through the attack moves
  // (Y / Triangle uses the one chosen; LB still steps forward too)
  nextMove: [BUTTON.right],
  prevMove: [BUTTON.left],
  // Harmony Storm (9.6): click the right stick to call it once the meter is full, and again to land
  storm: [BUTTON.r3],
}

/** Plain-words controller help for the how-to-play card and README. */
export const PAD_HELP: readonly string[] = [
  'Left stick runs (push it all the way, or click it, to sprint). Right stick looks.',
  'A jumps (hold in the air to fly). B dodges (hold to roll). X punches (hold to charge your element). RT is the heavy attack (hold to charge it).', // combat-depth 11 / 23
  'LB and RB together: Surge (one segment: Surge Strike; hold it while you use a move: Empowered; three segments: Ultimate, hold for Awakening).',
  'Y is your attack move (hold the Blast to charge it). D-pad left / right change the attack move (its name shows bottom right). D-pad up is your skill (walls, stuns and more), D-pad down changes the skill. RB dashes (pull the stick back to dash backward).',
  'Move wheel: hold D-pad left (a tap still steps back), point either stick at any move and let go to put it on its button. Or tap Create / View to open it: LB / RB step round it, A picks, B closes.',
  'Double jump, then punch: a ground pound.',
  'Click the right stick to lock on to a foe (again to let go); flick it left or right to switch target. (As the Harmonist with a full Storm meter, the click calls the Storm.)',
  'Harmonist: click the right stick to call Harmony Storm when its meter is full.',
  'LT holds your guard: your element wall rises in front of you (tap it just before a hit to parry; hold it still by a lone captain to Challenge). B while being hit: Shed Step. X on a red diamond: Ending Strike. Menu button pauses.', // combat-depth 37
  'In menus: the D-pad or left stick moves, A presses, B goes back.',
]

export const PAD = {
  /** Sticks: radial dead zone (worn sticks rest at up to ~0.12 off centre). */
  dead: 0.15,
  /** Right-stick response: small pushes aim finely, a full push turns fast. */
  curve: 1.7,
  /** Full right stick = this many "mouse pixels" a second (the game turns 0.0026 rad a pixel: about 3 rad/s). */
  lookYaw: 1150,
  lookPitch: 620,
  /** Left stick past this sprints (like the phone stick). */
  sprintAt: 0.92,
  /** A clicked-stick sprint lasts until the stick is nearly let go. */
  sprintKeep: 0.3,
  /** Triggers count as pressed past this. */
  trigger: 0.35,
  /** Menu moves: stick must pass this; first repeat after `repeatFirst`, then every `repeat` s. */
  navAt: 0.55,
  repeatFirst: 0.35,
  repeat: 0.14,
  /** Longest frame step used for look speed (a stalled tab must not spin the camera). */
  maxDt: 0.05,
}

/** Radial dead zone with the rest rescaled, so movement starts smoothly from 0 just past the edge. */
export function deadzone(x: number, y: number, dead = PAD.dead): [number, number] {
  const m = Math.hypot(x, y)
  if (m <= dead) return [0, 0]
  const k = Math.min(1, (m - dead) / (1 - dead)) / m
  return [x * k, y * k]
}

/** Look curve on one axis (keeps the sign). */
export function lookCurve(v: number, curve = PAD.curve): number {
  return Math.sign(v) * Math.pow(Math.abs(v), curve)
}

/** Is a button down (triggers are analogue: past the threshold). */
export function isDown(b: { pressed: boolean; value: number } | undefined, index: number): boolean {
  if (!b) return false
  if (index === BUTTON.lt || index === BUTTON.rt) return b.pressed || b.value > PAD.trigger
  return b.pressed
}

/** Is any button of an action down. */
export function actionDown(down: readonly boolean[], action: PadAction): boolean {
  for (const i of PAD_MAP[action]) if (down[i]) return true
  return false
}

/** Did any button of an action go down this frame. */
export function actionPressed(down: readonly boolean[], prev: readonly boolean[], action: PadAction): boolean {
  for (const i of PAD_MAP[action]) if (down[i] && !prev[i]) return true
  return false
}

export type NavDir = 'up' | 'down' | 'left' | 'right'

/** Menu direction from the D-pad or the left stick (screen y grows downward). */
export function navDir(down: readonly boolean[], x: number, y: number): NavDir | null {
  if (down[BUTTON.up]) return 'up'
  if (down[BUTTON.down]) return 'down'
  if (down[BUTTON.left]) return 'left'
  if (down[BUTTON.right]) return 'right'
  if (Math.hypot(x, y) < PAD.navAt) return null
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left'
  return y > 0 ? 'down' : 'up'
}

/** Held-direction repeat: returns whether to move now and the next timer. */
export function navRepeat(dir: NavDir | null, last: NavDir | null, timer: number, dt: number): { move: boolean; timer: number } {
  if (!dir) return { move: false, timer: 0 }
  if (dir !== last) return { move: true, timer: PAD.repeatFirst }
  const t = timer - dt
  if (t <= 0) return { move: true, timer: PAD.repeat }
  return { move: false, timer: t }
}

export interface NavRect {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The next control in a direction: the nearest one whose centre lies that way, preferring ones in
 * line (sideways distance counts double). -1 when nothing lies that way.
 */
export function navPick(from: NavRect, items: readonly NavRect[], dir: NavDir): number {
  const fx = from.x + from.w / 2
  const fy = from.y + from.h / 2
  let best = -1
  let bestScore = Infinity
  for (let i = 0; i < items.length; i++) {
    const r = items[i]
    const dx = r.x + r.w / 2 - fx
    const dy = r.y + r.h / 2 - fy
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
    const side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (along <= 1) continue
    const score = along + side * 2
    if (score < bestScore) {
      bestScore = score
      best = i
    }
  }
  return best
}

/** Look plan Step 40.3: a flick of the right stick left / right switches the lock-on target. */
export const FLICK = { on: 0.85, off: 0.35, time: 0.2 }
export interface FlickState {
  /** seconds since the stick was last near the middle (Infinity = not yet) */
  since: number
  /** a flick fired and the stick has not come back yet */
  fired: boolean
}
export function newFlick(): FlickState {
  return { since: Infinity, fired: false }
}
/** One frame of the right stick's x: -1 / 1 on a flick (out past `on` within `time` of the middle), else 0. */
export function stepFlick(s: FlickState, x: number, dt: number): -1 | 0 | 1 {
  const a = Math.abs(x)
  if (a < FLICK.off) {
    s.since = 0
    s.fired = false
    return 0
  }
  s.since += dt
  if (!s.fired && a >= FLICK.on && s.since <= FLICK.time) {
    s.fired = true
    return x > 0 ? 1 : -1
  }
  return 0
}

/** Which face-button names to show: PlayStation shapes or Xbox letters (Tim 14 Dec: a PS5 pad on a PC). */
export type PadStyle = 'ps' | 'xbox'

/** The style from the browser's controller name (Sony's vendor id 054c, DualSense / DualShock / "Wireless Controller"). */
export function padStyle(id: string): PadStyle {
  const s = id.toLowerCase()
  if (/xbox|045e|xinput/.test(s)) return 'xbox'
  return /054c|dualsense|dualshock|playstation|wireless controller|ps[345]/.test(s) ? 'ps' : 'xbox'
}

/** What each button is called on each style (shown on the controller card and the move strip). */
export const PAD_NAMES: Record<PadStyle, Record<'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right' | 'start' | 'back', string>> = {
  ps: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', l3: 'L3', r3: 'R3', up: '↑', down: '↓', left: '←', right: '→', start: 'Options', back: 'Create' },
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', l3: 'LS', r3: 'RS', up: '↑', down: '↓', left: '←', right: '→', start: 'Menu', back: 'View' },
}

/** The controller card (pause menu and help): each line is [buttons, what they do]. */
export function padCard(style: PadStyle): [string, string][] {
  const n = PAD_NAMES[style]
  return [
    [`${n.x}`, 'Punch (hold to charge)'],
    [`${n.rt}`, 'Heavy attack (hold to charge)'],
    [`${n.y}`, 'Use your attack move'],
    [`${n.left} ${n.right}`, 'Change attack move'],
    [`hold ${n.left} / ${n.back}`, 'Move wheel: point a stick at any move'],
    [`${n.up}`, 'Use your skill move'],
    [`${n.down}`, 'Change skill move'],
    [`${n.lt}`, 'Block: your element wall (tap just before a hit to parry)'],
    [`${n.a}`, 'Jump (hold in the air to fly)'],
    [`${n.b}`, 'Dodge (hold to roll); while sprinting: Element Charge'],
    [`${n.rb}`, 'Dash'],
    [`${n.lb} + ${n.rb}`, 'Surge (hold for Awakening)'],
    [`${n.l3}`, 'Sprint'],
    [`${n.r3}`, 'Lock on (Harmonist: Harmony Storm)'],
    [`${n.start}`, 'Pause'],
  ]
}
