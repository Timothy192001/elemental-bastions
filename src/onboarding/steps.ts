// The controls guide's three steps, and how it knows that something was tried. Pure (no page): tested in steps.test.ts.
// The bar itself is tip-bar.ts. The keys and buttons are those of game/bending-input.ts and game/input.ts.

/** What the page shows its controls for: the on-screen buttons, or a keyboard and mouse. */
export type Device = 'touch' | 'keys'

export type TipId = 'run' | 'jump' | 'glide' | 'combo' | 'heavy' | 'block' | 'stance' | 'move' | 'slam' | 'set'

/** `[X]` in a line is drawn as a key. */
export type Tip = { id: TipId; label: string } & Record<Device, string>

export interface Step {
  title: string
  tips: readonly Tip[]
}

export const GUIDE = {
  key: 'eb_onboarding_done_v1',
  /** seconds a step stays up in a match (three of them: half a minute); on the menu it waits for Next */
  stepTime: 10,
  /** a step whose tips have all been tried goes on after this (s) */
  doneTime: 0.9,
  /** in a match the bar waits until the countdown (on a phone, the start card too) is off the screen (s) */
  settle: { touch: 9, keys: 4 },
} as const

export const STEPS: readonly Step[] = [
  {
    title: 'Move & fly',
    tips: [
      { id: 'run', label: 'Run', touch: 'Left thumb. Drag right side to look', keys: '[W][A][S][D], [Shift] sprints' },
      { id: 'jump', label: 'Jump ×3', touch: 'Jump, boost, then flip where you push', keys: '[Space] ×3: jump, boost, flip' },
      { id: 'glide', label: 'Glide', touch: 'Hold the 2nd Jump. Air glides flat', keys: 'Hold the 2nd [Space]. Air glides flat' },
    ],
  },
  {
    title: 'Fight',
    tips: [
      { id: 'combo', label: 'Light combo', touch: 'Tap Punch ×5', keys: '[Click] ×5' },
      { id: 'heavy', label: 'Heavy', touch: 'Swipe up on Punch (Duel, Depth)', keys: '[L] (Duel, Depth)' },
      { id: 'block', label: 'Block', touch: 'Hold Block: an element shield', keys: 'Hold [K] or right mouse' },
      { id: 'stance', label: 'Stance', touch: 'Follows your move: Water, Ice', keys: 'Follows your move: Water, Ice' },
    ],
  },
  {
    title: 'Signature moves',
    tips: [
      { id: 'move', label: '5 moves', touch: 'Tap one. Pick yours: Settings, Moves', keys: '[1] to [5]. Pick yours: Settings, Moves' },
      { id: 'slam', label: 'Ground slam', touch: 'Jump twice, then Punch', keys: '[Space] ×2, then [Click]' },
      { id: 'set', label: 'Switch set', touch: 'Tap Set. Signatures are on the last', keys: '[Tab]. Signatures are on the last' },
    ],
  },
]

/** `'Hold [K]'` -> text and keys, in order. */
export function parts(line: string): { text: string; key: boolean }[] {
  return line
    .split(/(\[[^\]]+\])/)
    .filter((s) => s !== '')
    .map((s) => (s.startsWith('[') ? { text: s.slice(1, -1), key: true } : { text: s, key: false }))
}

// ---- what was tried ---------------------------------------------------------------------------------------------------

export type Act = 'run' | 'jump' | 'hold-jump' | 'punch' | 'heavy' | 'block' | 'move' | 'set'

export const TRY = {
  /** presses further apart than this (s) are not one jump, or one combo */
  jumpGap: 1.6,
  punchGap: 1.3,
  /** after the second jump a Punch within this is the slam (s) */
  slam: 2.2,
  /** Jump held this long is riding the element (s) */
  hold: 0.45,
  jumps: 3,
  punches: 5,
} as const

/** The side of each element a fight does not begin in (bending-moves.ts `stancesOf`, the second), and the first ones. */
const SECOND = ['stone', 'ice', 'spark', 'sky']
const FIRST = ['earth', 'water', 'blaze', 'storm']

export interface Tries {
  done: Set<TipId>
  jumps: number
  jumpAt: number
  punches: number
  punchAt: number
  second: boolean
}

export const newTries = (): Tries => ({ done: new Set(), jumps: 0, jumpAt: -Infinity, punches: 0, punchAt: -Infinity, second: false })

/** The player did `act` at `t` seconds; `family` is the family of a move that was pressed. */
export function tried(s: Tries, act: Act, t: number, family = ''): void {
  if (act === 'jump') {
    s.jumps = t - s.jumpAt <= TRY.jumpGap ? s.jumps + 1 : 1
    s.jumpAt = t
    if (s.jumps >= TRY.jumps) s.done.add('jump')
  } else if (act === 'hold-jump') {
    if (s.jumps >= 2) s.done.add('glide')
  } else if (act === 'punch') {
    s.punches = t - s.punchAt <= TRY.punchGap ? s.punches + 1 : 1
    s.punchAt = t
    if (s.punches >= TRY.punches) s.done.add('combo')
    if (s.jumps >= 2 && t - s.jumpAt <= TRY.slam) s.done.add('slam')
  } else if (act === 'move') {
    s.done.add('move')
    const second = SECOND.includes(family)
    if (!second && !FIRST.includes(family)) return // (Fire's fists and kicks, Air's gusts: they leave the stance alone)
    if (second !== s.second) s.done.add('stance')
    s.second = second
  } else s.done.add(act)
}

export const stepDone = (step: Step, done: ReadonlySet<TipId>): boolean => step.tips.every((tip) => done.has(tip.id))
