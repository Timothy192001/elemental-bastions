// Pure match-flow rules (MASTER_PLAN 5.5): the countdown before a match, when the game may pause, and what
// the end screen says for each mode (title, lines and the stat rows).
import type { ModeId } from './modes.ts'

export const FLOW = {
  /** seconds of countdown before play (3, 2, 1) */
  count: 3,
  /** how long "Hajime!" (begin) stays up after the count (play has started) */
  goHold: 0.8,
  goWord: 'Hajime!',
}

/** What the countdown shows `t` seconds after it began: '3', '2', '1', then the go word, then nothing. */
export function countdownLabel(t: number): string {
  if (t < 0) return ''
  if (t < FLOW.count) return String(FLOW.count - Math.floor(t))
  if (t < FLOW.count + FLOW.goHold) return FLOW.goWord
  return ''
}

/** Play (and the sim) waits until the count is done. */
export function countdownDone(t: number): boolean {
  return t >= FLOW.count
}

export type FlowPhase = 'menu' | 'intro' | 'play' | 'ending' | 'ended'

/** Pausing makes sense only while the match is being played (the intro can be skipped; the end has a screen). */
export function canPause(phase: FlowPhase, overlayOpen: boolean): boolean {
  return phase === 'play' && !overlayOpen
}

export interface MatchRecord {
  mode: ModeId
  win: boolean
  seconds: number
  kills: number
  deaths: number
  damage: number
  cores: number
  postsTaken: number
  ticketsLeft: number
  ticketsStart: number
  bastion: string
  className: string
  /** Last Stand (9.2): waves held and downed teammates the player brought back. */
  waves?: number
  revives?: number
  /** Last Stand Endless (9.7): no tenth wave to reach; the score is the waves held. */
  endless?: boolean
  /** A line about a new personal best (account.ts `standBest`), or empty. */
  best?: string
  /** Fortress Siege (10.6): lines of the citadel taken (of 5), war band soldiers lost, why it ended. */
  lines?: number
  /** Fortress Siege: how many lines there are (5, or 10 with the Long Road) */
  linesTotal?: number
  bandLost?: number
  why?: 'throne' | 'tickets' | 'time' | null
  /** combat-depth 35: the duel's rounds won / lost, the opponent, and the fight stats (D12) */
  duel?: { won: number; lost: number; foe: string; perfectParries: number; perfectDodges: number; reactions: number; endings: number; bestCombo: number }
  /** Trial 2: the player's bending over the whole duel (bending-run.ts) */
  bend?: { thrown: number; landed: number; stopped: number; freezes: number; best: string }
}

export interface StatRow {
  label: string
  value: string
}

export interface EndScreen {
  kicker: string
  title: string
  body: string
  rows: StatRow[]
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const whole = (v: number) => String(Math.max(0, Math.floor(v || 0)))

/** The end screen for a match: per mode, its own words and the stats that matter in it. */
export function endScreen(r: MatchRecord, winLine: string): EndScreen {
  const common: StatRow[] = [
    { label: 'Time', value: formatTime(r.seconds) },
    { label: 'Foes defeated', value: whole(r.kills) },
    { label: 'Damage dealt', value: whole(r.damage) },
  ]
  const tail: StatRow[] = [
    { label: 'Times fallen', value: whole(r.deaths) },
    { label: 'Class', value: r.className },
  ]
  if (r.mode === 'trial2' && r.duel && r.bend) {
    const d = r.duel
    return {
      kicker: r.win ? 'Duel won' : 'Duel lost',
      title: r.win ? `You beat ${d.foe}` : `${d.foe} wins`,
      body: `Rounds ${d.won} to ${d.lost}.`,
      rows: [
        { label: 'Rounds', value: `${whole(d.won)} – ${whole(d.lost)}` },
        { label: 'Moves thrown', value: whole(r.bend.thrown) },
        { label: 'Blows landed', value: whole(r.bend.landed) },
        { label: 'Stopped by your walls', value: whole(r.bend.stopped) },
        { label: 'Frozen solid', value: whole(r.bend.freezes) },
        { label: 'Hardest hitter', value: r.bend.best || '–' },
        { label: 'Damage dealt', value: whole(r.damage) },
      ],
    }
  }
  if ((r.mode === 'duel' || r.mode === 'trial') && r.duel) {
    const d = r.duel
    return {
      kicker: r.win ? 'Duel won' : 'Duel lost',
      title: r.win ? `You beat ${d.foe}` : `${d.foe} wins`,
      body: `Rounds ${d.won} to ${d.lost}.`,
      rows: [
        { label: 'Rounds', value: `${whole(d.won)} – ${whole(d.lost)}` },
        { label: 'Perfect parries', value: whole(d.perfectParries) },
        { label: 'Perfect dodges', value: whole(d.perfectDodges) },
        { label: 'Reactions', value: whole(d.reactions) },
        { label: 'Ending Strikes', value: whole(d.endings) },
        { label: 'Best combo', value: whole(d.bestCombo) },
        { label: 'Time', value: formatTime(r.seconds) },
      ],
    }
  }
  if (r.mode === 'stand') {
    const held = whole(r.waves ?? 0)
    const best = r.best ? ` ${r.best}` : ''
    return {
      kicker: r.win ? 'Every wave held' : r.endless ? 'Endless' : 'The Heartstone breaks',
      title: r.win ? 'The Heartstone stands' : `${held} wave${held === '1' ? '' : 's'} held`,
      body: r.win
        ? `Ten waves broke against the heroes. The Heartstone still glows.${best}`
        : r.endless
          ? `The line held through ${held} wave${held === '1' ? '' : 's'} before the Heartstone fell.${best}`
          : `The line held through ${held} of ten waves before it gave way.${best}`,
      rows: [
        { label: 'Waves held', value: r.endless ? held : `${held} / 10` },
        ...common,
        { label: 'Teammates revived', value: whole(r.revives ?? 0) },
        ...tail,
      ],
    }
  }
  if (r.mode === 'assault') {
    const lines = whole(r.lines ?? 0)
    return {
      kicker: r.win ? 'The citadel falls' : r.why === 'time' ? 'Out of time' : 'Out of tickets',
      title: r.win ? 'The Hollow Throne is broken' : 'The siege is lifted',
      body: r.win
        ? `${r.bastion}'s war band fought through every line of the Hollow Citadel with ${r.ticketsLeft} tickets to spare.`
        : r.why === 'time'
          ? `Out of time with ${lines} of ${whole(r.linesTotal ?? 5)} lines taken, and the Hollow Throne still stands.`
          : `The war band was spent after taking ${lines} of ${whole(r.linesTotal ?? 5)} lines.`,
      rows: [
        { label: 'Lines taken', value: `${lines} / ${whole(r.linesTotal ?? 5)}` },
        // seven boxes fit the card; lines won back tickets, so "169 / 150" read oddly: the count alone
        ...common.filter((c) => c.label !== 'Damage dealt'),
        { label: 'Tickets left', value: whole(r.ticketsLeft) },
        { label: 'War band fallen', value: whole(r.bandLost ?? 0) },
        ...tail,
      ],
    }
  }
  if (r.mode === 'conquest') {
    return {
      kicker: r.win ? 'The posts are yours' : 'Out of tickets',
      title: r.win ? r.bastion : 'The line breaks',
      body: r.win
        ? `Every enemy banner is down. ${r.bastion} held on with ${r.ticketsLeft} of ${r.ticketsStart} tickets to spare.`
        : `${r.bastion} has no one left to send. The posts belong to others.`,
      rows: [
        ...common,
        { label: 'Posts taken', value: whole(r.postsTaken) },
        { label: 'Tickets left', value: `${whole(r.ticketsLeft)} / ${whole(r.ticketsStart)}` },
        ...tail,
      ],
    }
  }
  return {
    kicker: r.win ? 'The field is yours' : 'Core lost',
    title: r.win ? r.bastion : 'The bastion falls',
    body: r.win ? winLine : `${r.bastion}'s crystal is shattered. The march is over.`,
    rows: [
      ...common,
      { label: 'Cores broken', value: whole(r.cores) },
      ...tail,
    ],
  }
}
