// Tactical non-spam combat: stamina, attack commitment, timed deflects, the guard-break triangle and flow chains.
//
// Pure: no DOM, no three.js, no randomness. game.ts keeps one TacticalState for the player, steps it every sim tick,
// tells it what the player did (a light, a heavy, a cast, a dodge / flip, a parry) and asks it for the damage
// multiplier of the blow that lands. Every rule is a number in TACTICAL, so tuning is one place.

export type TacAction = 'light' | 'heavy' | 'cast' | 'dodge' | 'flip' | 'parry'
export type TacPhase = 'idle' | 'windup' | 'active' | 'recovery'
export type TacAttack = 'light' | 'heavy' | 'cast'

export const TACTICAL = {
  stamina: {
    max: 100,
    cost: { light: 9, heavy: 24, cast: 20, dodge: 14, flip: 16 } as Record<string, number>,
    /** per second: grounded and still a moment (paused), grounded but moving, in the air */
    regenStill: 30,
    regenMoving: 16,
    regenAir: 8,
    /** seconds after spending before regen starts */
    delay: 0.45,
    /** still this long counts as paused */
    pause: 0.25,
    /** drained to 0: regen waits this long (winded) */
    winded: 1.2,
    /** a clean parry / perfect deflect gives this much back */
    parryBack: 22,
  },
  /** wind-up (before the blow), active (the blow), recovery (committed follow-through), seconds */
  phases: {
    light: { windup: 0.12, active: 0.08, recovery: 0.14 },
    heavy: { windup: 0.34, active: 0.1, recovery: 0.4 },
    cast: { windup: 0.28, active: 0.12, recovery: 0.3 },
  } as Record<TacAttack, { windup: number; active: number; recovery: number }>,
  /** a light's recovery may be chained into the next light; heavy and cast recoveries may not be cancelled */
  chainLightRecovery: true,
  parry: {
    /** block pressed within this long before the hit lands: a Perfect Deflect (s) */
    window: 0.2,
    stagger: 0.9,
  },
  guardBreak: {
    /** a blocked heavy costs this much of the guard's tactical stamina */
    stamina: 30,
    stagger: 0.8,
  },
  flow: {
    /** the 3rd blow of a clean sequence: damage x, and extra impact */
    bonus: 1.28,
    /** a sequence breaks if the next action comes later than this (s) */
    gap: 1.1,
    /** the same attack button this many times in a row: spam, damage and speed fall off per extra repeat */
    spamFrom: 3,
    spamDamage: [1, 0.78, 0.62, 0.5] as readonly number[],
    spamSpeed: [1, 0.86, 0.74, 0.64] as readonly number[],
  },
} as const

export interface TacticalState {
  stamina: number
  windedT: number
  sinceSpend: number
  stillT: number
  phase: TacPhase
  phaseT: number
  attack: TacAttack | null
  /** recent actions, oldest first, with the seconds since each */
  seq: TacAction[]
  sinceAct: number
  /** the same attack button pressed in a row */
  repeat: number
  lastButton: TacAttack | null
  /** one-tick events for feedback */
  event: '' | 'winded' | 'flow' | 'spam' | 'denied'
  flow: boolean
}

export function makeTactical(): TacticalState {
  return { stamina: TACTICAL.stamina.max, windedT: 0, sinceSpend: 9, stillT: 0, phase: 'idle', phaseT: 0, attack: null, seq: [], sinceAct: 9, repeat: 0, lastButton: null, event: '', flow: false }
}

export function resetTactical(s: TacticalState): void {
  Object.assign(s, makeTactical())
}

const isAttack = (a: TacAction): a is TacAttack => a === 'light' || a === 'heavy' || a === 'cast'

/** Regen and the attack phases. `moving`: the stick is pushed. */
export function stepTactical(s: TacticalState, dt: number, grounded: boolean, moving: boolean): void {
  const S = TACTICAL.stamina
  s.event = ''
  s.sinceSpend += dt
  s.sinceAct += dt
  s.stillT = grounded && !moving ? s.stillT + dt : 0
  if (s.sinceAct > TACTICAL.flow.gap) {
    s.seq.length = 0
    s.repeat = 0
    s.lastButton = null
  }
  const wasWinded = s.windedT > 0
  s.windedT = Math.max(0, s.windedT - dt)
  if (s.windedT <= 0 && s.sinceSpend >= S.delay && s.stamina < S.max) {
    const rate = !grounded ? S.regenAir : s.stillT >= S.pause ? S.regenStill : S.regenMoving
    s.stamina = Math.min(S.max, s.stamina + rate * dt)
  }
  void wasWinded
  // phases
  if (s.phase === 'idle' || !s.attack) return
  s.phaseT += dt
  const p = TACTICAL.phases[s.attack]
  const slow = 1 / spamSpeed(s)
  if (s.phase === 'windup' && s.phaseT >= p.windup * slow) {
    s.phaseT -= p.windup * slow
    s.phase = 'active'
  }
  if (s.phase === 'active' && s.phaseT >= p.active) {
    s.phaseT -= p.active
    s.phase = 'recovery'
  }
  if (s.phase === 'recovery' && s.phaseT >= p.recovery * slow) {
    s.phase = 'idle'
    s.phaseT = 0
    s.attack = null
  }
}

/** Whether `a` may start now: nothing cancels a heavy / cast before its recovery ends, or any wind-up / active blow. */
export function canStart(s: TacticalState, a: TacAttack): boolean {
  if (s.phase === 'idle') return true
  if (s.phase !== 'recovery' || !s.attack) return false
  if (s.attack !== 'light') return false
  return TACTICAL.chainLightRecovery || a === 'light'
}

/** Dodge / flip is free once the blow has landed (recovery) or at rest: the way out of a committed attack. */
export function canDodge(s: TacticalState): boolean {
  return s.phase === 'idle' || s.phase === 'recovery'
}

function spend(s: TacticalState, cost: number): void {
  s.stamina = Math.max(0, s.stamina - cost)
  s.sinceSpend = 0
  if (s.stamina <= 0) {
    s.windedT = TACTICAL.stamina.winded
    s.event = 'winded'
  }
}

/**
 * The player did `a`. Attacks that come during a committed phase are refused (returns false, nothing spent).
 * Dodge / flip / parry are recorded for the flow chains (a dodge still costs its stamina).
 */
export function noteAction(s: TacticalState, a: TacAction): boolean {
  if (isAttack(a)) {
    if (!canStart(s, a)) {
      s.event = 'denied'
      return false
    }
    s.repeat = s.lastButton === a ? s.repeat + 1 : 1
    s.lastButton = a
    s.attack = a
    s.phase = 'windup'
    s.phaseT = 0
  } else {
    s.repeat = 0
    s.lastButton = null
  }
  s.seq.push(a)
  if (s.seq.length > 4) s.seq.shift()
  s.sinceAct = 0
  const cost = TACTICAL.stamina.cost[a] ?? 0
  if (cost > 0) spend(s, cost)
  return true
}

function spamIndex(s: TacticalState): number {
  return Math.max(0, Math.min(TACTICAL.flow.spamDamage.length - 1, s.repeat - TACTICAL.flow.spamFrom + 1))
}
function spamSpeed(s: TacticalState): number {
  return s.repeat >= TACTICAL.flow.spamFrom ? TACTICAL.flow.spamSpeed[spamIndex(s) - 1] ?? TACTICAL.flow.spamSpeed.at(-1)! : 1
}

/** Is the tail of the sequence a clean flow: Light Light Heavy, Dodge/Flip then a counter, or Parry then a riposte? */
export function isFlow(seq: readonly TacAction[]): boolean {
  const n = seq.length
  if (n < 2) return false
  const c = seq[n - 1]
  const b = seq[n - 2]
  const strike = c === 'light' || c === 'heavy' || c === 'cast'
  if (!strike) return false
  if (b === 'dodge' || b === 'flip' || b === 'parry') return true
  return n >= 3 && seq[n - 3] === 'light' && b === 'light' && c === 'heavy'
}

export interface BlowResult {
  /** damage multiplier */
  k: number
  flow: boolean
  spam: boolean
  /** attack speed multiplier (spam slows the next blow) */
  speed: number
  /** winded: blows lose a little more */
  winded: boolean
}

/** The multiplier for the blow that is landing now (call when the attack connects). */
export function blowResult(s: TacticalState): BlowResult {
  const spam = s.repeat >= TACTICAL.flow.spamFrom
  const flow = !spam && isFlow(s.seq)
  const winded = s.windedT > 0 || s.stamina <= 0
  let k = spam ? TACTICAL.flow.spamDamage[spamIndex(s)] : flow ? TACTICAL.flow.bonus : 1
  if (winded) k *= 0.85
  s.flow = flow
  if (flow) s.event = 'flow'
  else if (spam) s.event = 'spam'
  return { k, flow, spam, speed: spamSpeed(s), winded }
}

/** A timed block: pressed `sincePress` s before the hit. Within the window it is a Perfect Deflect. */
export function perfectDeflect(sincePress: number, parried: boolean): boolean {
  return parried && sincePress <= TACTICAL.parry.window
}

/** A Perfect Deflect: stamina back. Returns the attacker's stagger (s). */
export function onDeflect(s: TacticalState): number {
  s.stamina = Math.min(TACTICAL.stamina.max, s.stamina + TACTICAL.stamina.parryBack)
  s.windedT = 0
  noteAction(s, 'parry')
  return TACTICAL.parry.stagger
}

export type Incoming = 'light' | 'heavy' | 'cast'
export type Defence = 'none' | 'guard' | 'dodge' | 'flip'
export type TriangleResult = 'hit' | 'blocked' | 'guardBreak' | 'evaded'

/**
 * The guard-break triangle: a guard stops lights (and casts, partly), a heavy elemental breaker shatters the guard,
 * and a dodge / flip (i-frames) slips a heavy breaker.
 */
export function guardTriangle(incoming: Incoming, defence: Defence, iframes = true): TriangleResult {
  if (defence === 'dodge' || defence === 'flip') return iframes ? 'evaded' : 'hit'
  if (defence === 'guard') return incoming === 'heavy' ? 'guardBreak' : 'blocked'
  return 'hit'
}

/** A heavy shattered the guard: the guard's stamina goes, and it may be winded. */
export function onGuardBreak(s: TacticalState): number {
  spend(s, TACTICAL.guardBreak.stamina)
  return TACTICAL.guardBreak.stagger
}

/** 0..1 for the HUD bar. */
export function staminaShare(s: TacticalState): number {
  return s.stamina / TACTICAL.stamina.max
}
