// Pure Last Stand rules (MASTER_PLAN 9.2): your side's heroes hold the Heartstone (your city's core) against
// ten growing waves sent from the cities across the field. Waves, the break between them, the release of
// enemies onto the field under a cap, reviving downed heroes, and how the match is won or lost.
// No DOM, no three.js. Tests in stand.test.ts. Game side: game.ts (`standStep`, `standSpawn`, `standDowned`).

import type { Difficulty } from './bot-skill.ts'

export const STAND = {
  /** Enemies in each wave (Samurai skill). */
  waves: [12, 18, 25, 32, 40, 50, 60, 72, 85, 100] as readonly number[],
  /** Wave size by enemy skill. */
  skillK: { recruit: 0.7, samurai: 1, shogun: 1.25, master: 1.4 } as Record<Difficulty, number>,
  /** Seconds before the first wave, and between waves. */
  firstBreak: 12,
  break: 20,
  /** Seconds a teammate must stand next to a downed hero to bring them back, and how near (m). */
  revive: 3,
  reviveRange: 2.8,
  /** Seconds a downed hero can wait for help; after that they are out until the next break. */
  bleed: 30,
  /** Health a revived hero gets back (share of max). */
  reviveHp: 0.5,
  /** The Heartstone's hit points (your city's core). */
  heartstone: 6000,
  /** Share of a broken gate's hit points mended at each break. */
  gateMend: 0.25,
  /** Most enemies alive at once. */
  cap: { phone: 60, desktop: 95 },
  /** Seconds between enemies from one camp while a wave is still coming out. */
  pace: 0.4,
  /** Hero bots beside the player (two from each of your side's cities, the player counted in theirs). */
  heroBots: 4,
  /** Account experience: per wave held, per kill (up to killCap kills), and for holding all ten. */
  xp: { wave: 30, kill: 2, killCap: 100, win: 150 },
  /** Endless (9.7): past the tenth wave each wave is this much bigger than the one before (the alive cap still holds). */
  endlessGrow: 1.08,
}

export type StandPhase = 'break' | 'wave' | 'won' | 'lost'

export interface StandState {
  /** The current or last wave (1-based); 0 before the first. */
  wave: number
  phase: 'break' | 'wave'
  /** Seconds left in the break. */
  breakLeft: number
  /** Enemies of this wave still to come out. */
  toSpawn: number
  /** Seconds until each camp may send its next enemy. */
  campCd: number[]
  /** The camp whose turn it is next. */
  turn: number
  /** Waves fully cleared. */
  cleared: number
  /** Endless (9.7): the waves never run out; the match ends only when the line breaks. */
  endless: boolean
}

export function newStand(camps: number, endless = false): StandState {
  return { wave: 0, phase: 'break', breakLeft: STAND.firstBreak, toSpawn: 0, campCd: new Array(camps).fill(0), turn: 0, cleared: 0, endless }
}

/** Waves to hold for a win: ten, or none in Endless. */
export function wavesToWin(s: StandState): number {
  return s.endless ? Infinity : STAND.waves.length
}

/** Enemies in an Endless wave: the ten waves as usual, then each one `endlessGrow` times the last. */
export function endlessSize(wave: number, difficulty: Difficulty = 'samurai'): number {
  const last = STAND.waves.length
  if (wave <= last) return waveSize(wave, difficulty)
  return Math.round(waveSize(last, difficulty) * Math.pow(STAND.endlessGrow, Math.floor(wave) - last))
}

/** Enemies in wave `wave` (1-based) at an enemy skill. */
export function waveSize(wave: number, difficulty: Difficulty = 'samurai'): number {
  const i = Math.max(0, Math.min(STAND.waves.length - 1, Math.floor(wave) - 1))
  return Math.max(1, Math.round(STAND.waves[i] * (STAND.skillK[difficulty] ?? 1)))
}

/** Most enemies alive at once on this device. */
export function aliveCap(phone: boolean): number {
  return phone ? STAND.cap.phone : STAND.cap.desktop
}

export interface StandTick {
  /** A wave started this tick (its number). */
  started: number
  /** A wave was cleared this tick (its number). */
  cleared: number
}

/**
 * Advance the waves by dt: count the break down and start the next wave; end a wave once all of it has come
 * out and none of it is left standing. `enemiesAlive` counts the horde on the field.
 */
export function stepStand(s: StandState, dt: number, enemiesAlive: number, difficulty: Difficulty = 'samurai'): StandTick {
  const out: StandTick = { started: 0, cleared: 0 }
  if (s.cleared >= wavesToWin(s)) return out
  if (s.phase === 'break') {
    s.breakLeft -= dt
    if (s.breakLeft <= 0) {
      s.wave += 1
      s.phase = 'wave'
      s.breakLeft = 0
      s.toSpawn = s.endless ? endlessSize(s.wave, difficulty) : waveSize(s.wave, difficulty)
      s.campCd.fill(0)
      out.started = s.wave
    }
    return out
  }
  if (s.toSpawn <= 0 && enemiesAlive <= 0) {
    s.cleared = s.wave
    out.cleared = s.wave
    if (s.cleared < wavesToWin(s)) {
      s.phase = 'break'
      s.breakLeft = STAND.break
    }
  }
  return out
}

/**
 * How many enemies each camp sends out this tick: the camps take turns, each at most one per `STAND.pace`
 * seconds, never past the wave's count or the alive cap. Lowers `toSpawn` by what it releases.
 * `open[i]` false skips a camp (its city is gone or it cannot send).
 */
export function spawnPlan(s: StandState, dt: number, alive: number, cap: number, open: readonly boolean[] = []): number[] {
  const n = s.campCd.length
  const out = new Array(n).fill(0)
  for (let i = 0; i < n; i++) s.campCd[i] = Math.max(0, s.campCd[i] - dt)
  if (s.phase !== 'wave') return out
  let room = Math.max(0, cap - alive)
  for (let k = 0; k < n && room > 0 && s.toSpawn > 0; k++) {
    const i = (s.turn + k) % n
    if (open[i] === false || s.campCd[i] > 0) continue
    out[i] += 1
    s.campCd[i] = STAND.pace
    s.toSpawn -= 1
    room -= 1
  }
  s.turn = (s.turn + 1) % Math.max(1, n)
  return out
}

/** Is the match on, won or lost? */
export function standStatus(s: StandState, heartstoneAlive: boolean, heroesStanding: number): StandPhase {
  if (!heartstoneAlive || heroesStanding <= 0) return 'lost'
  if (s.cleared >= wavesToWin(s)) return 'won'
  return s.phase
}

/** A downed hero's revive progress (s) after dt: it grows while a teammate is near and falls back to 0 without one. */
export function reviveStep(progress: number, helperNear: boolean, dt: number): number {
  return helperNear ? progress + dt : 0
}

export function revived(progress: number, needs: number = STAND.revive): boolean {
  return progress >= needs
}

/** Has a downed hero waited too long? (Out until the next break.) */
export function bledOut(downFor: number): boolean {
  return downFor >= STAND.bleed
}

/** The objective line: "Next wave in 12", "Wave 7 · 43 left", "Every wave held". */
export function standLine(s: StandState, enemiesAlive: number): string {
  if (s.cleared >= wavesToWin(s)) return 'Every wave held. The Heartstone stands.'
  if (s.phase === 'break') {
    const t = Math.max(0, Math.ceil(s.breakLeft))
    return s.wave === 0 ? `Hold the Heartstone. First wave in ${t}` : `Wave ${s.wave} held. Next wave in ${t}`
  }
  if (s.endless) return `Wave ${s.wave} · Endless · ${enemiesAlive + s.toSpawn} left`
  return `Wave ${s.wave} of ${STAND.waves.length} · ${enemiesAlive + s.toSpawn} left`
}

/** Account experience for a Last Stand. */
export function standXp(wavesHeld: number, kills: number, won: boolean): number {
  const x = STAND.xp
  return Math.max(0, Math.floor(wavesHeld)) * x.wave + Math.min(Math.max(0, Math.floor(kills)), x.killCap) * x.kill + (won ? x.win : 0)
}
