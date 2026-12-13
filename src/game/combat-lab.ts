// Combat depth Step 2: the combat lab. Pure: what a practice dummy does at a moment, and the scripted presses
// (`__bastions.press(action, atSeconds)`) a test plays into the sim. game.ts asks these each tick; nothing here
// knows about Three or the DOM. Only the test hook and (later) the Dojo spawn a dummy, so a normal match never
// runs any of this.

export type DummyBehaviour = 'stand' | 'block' | 'attack2s' | 'peril5s' | 'bot'
export const DUMMY_BEHAVIOURS: readonly DummyBehaviour[] = ['stand', 'block', 'attack2s', 'peril5s', 'bot']

export const LAB = {
  /** where the dummy appears: this far in front of the player */
  spawnAhead: 3,
  /** 'attack2s' swings every `attackEvery` s; 'peril5s' every `perilEvery` s (a plain swing until Step 31 adds perils) */
  attackEvery: 2,
  perilEvery: 5,
  /** first attack this long after spawning, so a script can get ready */
  firstAttack: 1,
  /** a dummy knocked off its spot walks back at this speed (m/s) */
  walkBack: 3,
  /** a scripted block press is held this long unless the script says otherwise */
  blockHold: 0.4,
  /** a scripted light / heavy press is held this long (one tick at 30 Hz, a little over) */
  tapHold: 0.04,
}

export function normalizeBehaviour(v: unknown): DummyBehaviour {
  return DUMMY_BEHAVIOURS.includes(v as DummyBehaviour) ? (v as DummyBehaviour) : 'stand'
}

export interface DummyPlan {
  /** hold block now */
  block: boolean
  /** start a swing this tick */
  attack: boolean
  /** the swing is a peril attack (Step 31; until then it is logged only) */
  peril: boolean
  /** the normal bot brain runs instead */
  bot: boolean
}

/** What the dummy does in the tick from `prev` to `t` seconds after it spawned. */
export function dummyPlan(b: DummyBehaviour, prev: number, t: number): DummyPlan {
  const plan: DummyPlan = { block: false, attack: false, peril: false, bot: false }
  if (b === 'bot') plan.bot = true
  else if (b === 'block') plan.block = true
  else if (b === 'attack2s' || b === 'peril5s') {
    const every = b === 'attack2s' ? LAB.attackEvery : LAB.perilEvery
    plan.attack = crossed(prev, t, LAB.firstAttack, every)
    plan.peril = plan.attack && b === 'peril5s'
  }
  return plan
}

/** Did a beat at first, first + every, first + 2 every ... fall in (prev, t]? */
export function crossed(prev: number, t: number, first: number, every: number): boolean {
  if (t < first) return false
  const n = Math.floor((t - first) / every)
  const beat = first + n * every
  return beat > prev && beat <= t
}

export type PressAction = 'light' | 'heavy' | 'block' | 'dodge' | 'surge' | 'jump'
export const PRESS_ACTIONS: readonly PressAction[] = ['light', 'heavy', 'block', 'dodge', 'surge', 'jump']

export interface Press {
  action: PressAction
  /** match time (s) the press goes down */
  at: number
  /** how long it is held (s) */
  hold: number
  /** an edge (jump, dodge) is sent once; the others (surge too, since Step 23: tap / hold) are held */
  sent: boolean
}

export function makePress(action: PressAction, at: number, hold?: number): Press {
  const h = hold ?? (action === 'block' ? LAB.blockHold : LAB.tapHold)
  return { action, at, hold: Math.max(0, h), sent: false }
}

/** Which buttons the script holds at match time `t`, and which edges fire this tick (each edge once). */
export function pressesAt(list: Press[], t: number): { held: Set<PressAction>; edges: PressAction[] } {
  const held = new Set<PressAction>()
  const edges: PressAction[] = []
  for (const p of list) {
    if (t < p.at) continue
    if (isEdge(p.action)) {
      if (!p.sent) edges.push(p.action)
    } else if (!p.sent || t <= p.at + p.hold) held.add(p.action) // held for its time, and always for one tick
    p.sent = true
  }
  return { held, edges }
}

export function isEdge(a: PressAction): boolean {
  return a === 'jump' || a === 'dodge'
}

/** Drop presses that are over. */
export function prunePresses(list: Press[], t: number): Press[] {
  return list.filter((p) => !p.sent || t <= p.at + p.hold)
}
