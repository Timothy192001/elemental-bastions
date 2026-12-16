// Combat depth Steps 23-27: the Surge meter and what it buys (D4). Pure: no DOM, no Three.
// One meter of 300 points in 3 segments, separate from Energy and from the Harmonist's Storm meter. It starts at 100
// and only grows by fighting (no regen). 1 segment: SURGE STRIKE (tap the Surge button) or an EMPOWERED move (use a
// technique / signature / skill move while the Surge button is held: free and x1.4). 3 segments: tap = ULTIMATE,
// hold 0.5 s = AWAKENING (10 s stronger; the button then reads Release = a 70% Ultimate). LAST BREATH: once a match
// at or under 30% health, holding the button throws a free Ultimate-lite.

/** Tuning (D4). */
export const SURGE = {
  max: 300,
  segment: 100,
  start: 100,
  /** what each event adds (D4); `ending` is the Ending Strike's +30 (D9) */
  gain: {
    hit: 4,
    heavyHit: 8,
    taken: 3,
    blocked: 2,
    parry: 15,
    perfectParry: 25,
    perfectDodge: 20,
    breakBalance: 30,
    captainKill: 40,
    soldierKill: 3,
    reaction: 10,
    ending: 30,
  },
  /** the button: a hold this long is a hold (Awakening, Last Breath) */
  holdTime: 0.5,
  /** Empowered move: x size / damage, Energy free */
  empowerK: 1.4,
  /** controller: LB and RB pressed within this many seconds of each other = Surge */
  chord: 0.08,
}

/** Surge Strike (one segment): numbers the heavy machinery uses (heavy.ts kind 'surge'). */
export const SURGE_STRIKE = {
  startup: 0.42,
  active: 0.1,
  recovery: 0.4,
  damage: 2.0,
  balance: 60,
  armour: 2,
  /** closes in this far during the startup */
  advance: 3,
  /** a blocked strike: the blocker takes this much balance, the striker slides back this far (safe) */
  blockBalance: 40,
  blockPush: 2,
  /** a foe this close in front of a wall / collider behind it is splatted: a free juggle */
  wallRange: 1.6,
  wallPop: 1.8,
  /** a Broken foe or one at or over this balance share crumples */
  crumpleShare: 0.8,
  crumpleTime: 1.2,
}

/** Awakening (D4). */
export const AWAKEN = {
  // Tim 14 Dec: "more visual and more powerful": longer, harder hitting, cheaper moves (awaken.ts adds the
  // aura, the echoes on every blow, the dash trail and the shock going in)
  time: 12,
  cap: 18,
  damage: 1.4,
  energy: 0.3,
  /** Release: an Ultimate at this share of damage that ends Awakening */
  release: 0.7,
}

/** Last Breath (D4). */
export const LAST_BREATH = {
  hpShare: 0.3,
  /** a share of the target's max health */
  damage: 0.25,
  flash: 0.3,
  cine: 1.2,
  /** missed or blocked: ready again after this */
  retry: 12,
  /** reach in front (m) and cone (cosine) */
  reach: 4,
  cone: 0.4,
}

export type SurgeEvent = keyof typeof SURGE.gain

export function gainSurge(v: number, ev: SurgeEvent): number {
  return Math.min(SURGE.max, v + SURGE.gain[ev])
}

export function segments(v: number): number {
  return Math.floor(Math.min(SURGE.max, Math.max(0, v)) / SURGE.segment)
}

/** Spend `n` segments: the new value, or null if there are not enough. */
export function spendSurge(v: number, n: number): number | null {
  const cost = n * SURGE.segment
  return v + 1e-9 >= cost ? v - cost : null
}

// ---------------- the button ----------------

export interface SurgeButton {
  /** seconds held, -1 while up */
  down: number
  /** this press already did something (a hold fired, or an Empowered move used it) */
  used: boolean
}

export function makeSurgeButton(): SurgeButton {
  return { down: -1, used: false }
}

export type SurgeAct = 'strike' | 'ultimate' | 'awaken' | 'release' | 'lastBreath' | null

export interface SurgeCtx {
  segs: number
  awakened: boolean
  /** Last Breath ready (health low, not used) */
  lastBreath: boolean
  /** the Harmonist: no Ultimate / Awakening (its super is the Harmony Storm); 3 segments still buy a Surge Strike */
  harmonist: boolean
}

/** One tick of the Surge button. Tap (released before `holdTime`): Release while awakened, Ultimate with 3
 * segments, else Surge Strike with 1. Hold: Last Breath when ready, else Awakening with 3 segments. */
export function stepSurgeButton(b: SurgeButton, held: boolean, dt: number, c: SurgeCtx): SurgeAct {
  if (held) {
    if (b.down < 0) {
      b.down = 0
      b.used = false
      return null
    }
    b.down += dt
    if (!b.used && b.down >= SURGE.holdTime) {
      if (c.lastBreath) {
        b.used = true
        return 'lastBreath'
      }
      if (c.segs >= 3 && !c.awakened && !c.harmonist) {
        b.used = true
        return 'awaken'
      }
    }
    return null
  }
  if (b.down < 0) return null
  const used = b.used
  b.down = -1
  // a release that a hold or an Empowered move did not use is a tap
  if (used) return null
  if (c.awakened) return 'release'
  if (c.segs >= 3 && !c.harmonist) return 'ultimate'
  if (c.segs >= 1) return 'strike'
  return null
}

/** An element move used while the Surge button is held: Empowered (one segment) if it can be paid. */
export function canEmpower(b: SurgeButton, v: number): boolean {
  return b.down >= 0 && !b.used && v >= SURGE.segment
}

// ---------------- the controller chord (D13) ----------------

export interface Chord {
  /** seconds a lone bumper has been waiting for the other (-1 = none waiting) */
  wait: number
  /** which bumper is waiting */
  first: 'lb' | 'rb' | null
  /** the pair is down together: Surge held */
  on: boolean
}

export function makeChord(): Chord {
  return { wait: -1, first: null, on: false }
}

/** LB alone = swap, RB alone = dash, both within `SURGE.chord` s = Surge (held while either stays down). A lone
 * bumper's own action waits that long for the other one, then goes. */
export function stepChord(c: Chord, lb: boolean, rb: boolean, lbPressed: boolean, rbPressed: boolean, dt: number): { surge: boolean; swap: boolean; dash: boolean } {
  let swap = false
  let dash = false
  if (c.on) {
    if (!lb && !rb) c.on = false
    return { surge: c.on, swap, dash }
  }
  if (lbPressed && rbPressed) {
    c.on = true
    c.wait = -1
    c.first = null
    return { surge: true, swap, dash }
  }
  if (c.first) {
    c.wait += dt
    const other = c.first === 'lb' ? rbPressed : lbPressed
    if (other) {
      c.on = true
      c.wait = -1
      c.first = null
      return { surge: true, swap, dash }
    }
    const stillDown = c.first === 'lb' ? lb : rb
    if (c.wait >= SURGE.chord || !stillDown) {
      if (c.first === 'lb') swap = true
      else dash = true
      c.wait = -1
      c.first = null
    }
    return { surge: false, swap, dash }
  }
  if (lbPressed) {
    c.first = 'lb'
    c.wait = 0
  } else if (rbPressed) {
    c.first = 'rb'
    c.wait = 0
  }
  return { surge: false, swap, dash }
}

// ---------------- Awakening (Step 26) ----------------

export interface Awakening {
  /** seconds left on the timer; seconds since it began (the hard cap) */
  left: number
  total: number
}

export function startAwakening(): Awakening {
  return { left: AWAKEN.time, total: 0 }
}

/** One tick; `paused` while a foe the fighter hit is in hit-stun or down. True when it is over. */
export function stepAwakening(a: Awakening, dt: number, paused: boolean): boolean {
  a.total += dt
  if (!paused) a.left -= dt
  return a.left <= 0 || a.total >= AWAKEN.cap
}

/** Grey (recoverable) health: a blocked hit from an awakened attacker takes the rest of the blow as grey health. */
export function greyFromBlock(full: number, chip: number): number {
  return Math.max(0, full - chip)
}

/** The victim hits back: how much grey health it gets back (all of what it dealt, up to the grey it has). */
export function greyBack(grey: number, dealt: number): number {
  return Math.min(grey, Math.max(0, dealt))
}

// ---------------- Last Breath (Step 27) ----------------

export interface LastBreathState {
  used: boolean
  /** match time it is ready again after a miss (-1 = no wait) */
  readyAt: number
}

export function makeLastBreath(): LastBreathState {
  return { used: false, readyAt: -1 }
}

export function lastBreathReady(s: LastBreathState, hpShare: number, now: number): boolean {
  return !s.used && hpShare > 0 && hpShare <= LAST_BREATH.hpShare + 1e-9 && now >= s.readyAt
}

/** It went off: a hit uses it up for the match; a miss or a block brings it back after `retry` s. */
export function lastBreathDone(s: LastBreathState, landed: boolean, now: number): void {
  if (landed) s.used = true
  else s.readyAt = now + LAST_BREATH.retry
}
