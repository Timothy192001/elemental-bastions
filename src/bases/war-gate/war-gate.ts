// The Front War Gate's rules: what the two choices say, whether they can be taken, and what a choice sends out.
// Pure (no DOM, no game).
import { clamp } from '../core/index.ts'

export interface AttackStatus {
  /** Fighters fit to march now, and how many the squad holds when full. */
  squadReady: number
  squadSize: number
  /** Trophies gained by winning and given up by losing, both as plain amounts. */
  trophiesWin: number
  trophiesLose: number
  /** Expected seconds until a rival is found; null when nobody is looking for a fight. */
  waitSeconds: number | null
  /** After this many seconds without a rival, an AI base is attacked instead. */
  aiAfterSeconds: number
}

export interface DefenseStatus {
  /** Wall health over all walls, 0-1. */
  walls: number
  turretsReady: number
  turretsTotal: number
}

export interface GateStatus {
  attack: AttackStatus
  defense: DefenseStatus
}

/** good: nothing to do first. low: allowed, but weak. blocked: cannot be chosen. */
export type ReadyLevel = 'good' | 'low' | 'blocked'

export interface Readiness {
  level: ReadyLevel
  title: string
}

export type StanceId = 'sally' | 'lockdown'

export const STANCE_IDS: readonly StanceId[] = ['sally', 'lockdown']

export const STANCES: Readonly<Record<StanceId, { name: string; text: string }>> = {
  sally: {
    name: 'Forward Sally',
    text: 'The gate opens and your squad meets them outside. Walls are spared, fighters are not.',
  },
  lockdown: {
    name: 'Lockdown Fort',
    text: 'The gate is barred and your squad mans the wall. Turrets and stone take the assault.',
  },
}

/** Below these shares a side counts as low. */
export const READY = { squad: 0.5, walls: 0.5, turrets: 0.5 } as const

/** A whole number, never below zero; anything that is not a number is zero. */
export const count = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0)

/** Held between 0 and 1; anything that is not a number is zero. */
export const share = (n: number): number => (Number.isFinite(n) ? clamp(n, 0, 1) : 0)

export function attackReadiness(a: AttackStatus): Readiness {
  const ready = count(a.squadReady)
  if (ready === 0) return { level: 'blocked', title: 'Train fighters first' }
  const size = count(a.squadSize)
  if (ready >= size) return { level: 'good', title: 'Full squad ready' }
  return ready / size < READY.squad
    ? { level: 'low', title: 'Squad under strength' }
    : { level: 'good', title: 'Squad ready' }
}

/** Never blocked: a base can always be defended with what still stands. */
export function defenseReadiness(d: DefenseStatus): Readiness {
  const total = count(d.turretsTotal)
  const wallsLow = share(d.walls) < READY.walls
  const turretsLow = total === 0 || count(d.turretsReady) / total < READY.turrets
  if (wallsLow && turretsLow) return { level: 'low', title: 'Base exposed' }
  if (wallsLow) return { level: 'low', title: 'Walls need repair' }
  if (turretsLow) return { level: 'low', title: total ? 'Turrets need repair' : 'No turrets built' }
  return { level: 'good', title: 'Base ready' }
}

/** "20 s", "2 min": to five seconds under a minute, to whole minutes from there. */
export function waitText(seconds: number): string {
  const s = Math.max(5, Math.round(count(seconds) / 5) * 5)
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`
}

export interface MatchPlan {
  /** Whom the search is expected to end with. */
  against: 'rival' | 'ai'
  wait: string
  note: string
}

export function matchPlan(a: AttackStatus): MatchPlan {
  const after = count(a.aiAfterSeconds)
  if (a.waitSeconds === null || !Number.isFinite(a.waitSeconds) || after === 0) {
    return { against: 'ai', wait: 'No one searching', note: 'Nobody to wait for: an AI siege starts at once.' }
  }
  if (a.waitSeconds > after) {
    return { against: 'ai', wait: `Over ${waitText(after)}`, note: `Few rivals are searching. An AI siege starts after ${waitText(after)}.` }
  }
  return { against: 'rival', wait: `About ${waitText(a.waitSeconds)}`, note: `No rival after ${waitText(after)}? An AI siege starts at once.` }
}

export function trophyLine(a: AttackStatus): string {
  const lose = count(a.trophiesLose)
  return `+${count(a.trophiesWin)} / ${lose ? `\u2212${lose}` : '0'}`
}

export interface GateCallbacks {
  onChooseAttack: () => void
  /** Gets the stance that was showing; a handler may ignore it. */
  onChooseDefend: (stance: StanceId) => void
  /** Closed without choosing. */
  onCancel?: () => void
}

/** One visit to the gate: it ends with one attack, one defence or a cancel, and only the first of them counts. */
export class GateSession {
  status: GateStatus
  stance: StanceId
  private readonly calls: GateCallbacks
  private readonly onEnd: () => void
  private over = false

  /** `onEnd` runs before the callback, so a handler finds the gate already closed. */
  constructor(status: GateStatus, calls: GateCallbacks, stance: StanceId = 'lockdown', onEnd: () => void = () => {}) {
    this.status = status
    this.calls = calls
    this.stance = stance
    this.onEnd = onEnd
  }

  get open(): boolean {
    return !this.over
  }

  attack(): boolean {
    if (attackReadiness(this.status.attack).level === 'blocked') return false
    return this.end(() => this.calls.onChooseAttack())
  }

  defend(): boolean {
    return this.end(() => this.calls.onChooseDefend(this.stance))
  }

  cancel(): boolean {
    return this.end(() => this.calls.onCancel?.())
  }

  private end(call: () => void): boolean {
    if (this.over) return false
    this.over = true
    this.onEnd()
    call()
    return true
  }
}

/** What a key does at the gate; null leaves it to the focused button. */
export function gateKey(key: string): 'cancel' | 'to-attack' | 'to-defend' | null {
  if (key === 'Escape') return 'cancel'
  if (key === 'ArrowLeft') return 'to-attack'
  if (key === 'ArrowRight') return 'to-defend'
  return null
}
