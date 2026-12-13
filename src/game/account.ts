// Pure player-account rules: the profile you play as (name, crest element), experience and rank from
// matches, and a transfer code to carry the account to another device. No DOM, no Three, no I/O; the
// panel (account-panel.ts) stores it in localStorage `eb_account`. Tests in account.test.ts.
//
// The game is a static site, so the account lives on the device. `id` is made once and never changes:
// it is the key a server would use if online play is added later (docs/online-plan.md).

import type { ElementId } from './elements.ts'
import { standXp } from './stand.ts'
import type { HeroId } from './heroes.ts'

export const ACCOUNT_VERSION = 1

export interface Account {
  version: number
  /** Made once, never shown or changed. */
  id: string
  /** What you are called on the menu and the end screen. */
  name: string
  /** Your crest: the element on your account card (and the bastion picked first on the menu). */
  crest: ElementId
  /** ISO date the account was made. */
  created: string
  xp: number
  matches: number
  wins: number
  kills: number
  /** Last Stand records (9.7): the most waves held and the most foes defeated in one match, per hero. */
  stand: Partial<Record<HeroId, StandBest>>
  /** combat-depth 32: rival captains beaten in a match (they unlock as Duel opponents) */
  rivals?: ElementId[]
  /** Fortress Siege records (10.12) per war band name: the fastest win (s, 0 = not won yet), the most lines taken. */
  assault: Record<string, AssaultBest>
}

export interface AssaultBest {
  seconds: number
  lines: number
}

/** At most this many war bands keep a Fortress Siege record (the oldest is dropped). */
export const ASSAULT_BANDS = 12

export interface StandBest {
  wave: number
  kills: number
}

const HERO_IDS: readonly HeroId[] = ['fire', 'water', 'earth', 'air', 'harmonist']

export const ACCOUNT = {
  name: { min: 3, max: 16 },
  /** Experience for one match. */
  xp: { played: 40, win: 100, kill: 8, killCap: 40, core: 35, post: 12, minute: 6, minuteCap: 20 },
  /** Experience for level n+1 is `step * n` more than for level n. */
  step: 120,
}

/** Ranks by level, lowest first. */
export const RANKS: readonly { from: number; title: string }[] = [
  { from: 1, title: 'Ashigaru' },
  { from: 5, title: 'Samurai' },
  { from: 10, title: 'Hatamoto' },
  { from: 15, title: 'Daimyō' },
  { from: 20, title: 'Shōgun' },
]

const CRESTS: readonly ElementId[] = ['earth', 'fire', 'air', 'water']

function isCrest(v: unknown): v is ElementId {
  return typeof v === 'string' && (CRESTS as readonly string[]).includes(v)
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0
}

/** A fresh account. `rand` (0..1) picks the id and the default name; pass Math.random. */
export function newAccount(rand: () => number, crest: ElementId = 'fire', now = new Date()): Account {
  let id = 'eb-'
  for (let i = 0; i < 12; i++) id += '0123456789abcdefghjkmnpqrstvwxyz'[Math.floor(rand() * 32) % 32]
  return {
    version: ACCOUNT_VERSION,
    id,
    name: `Ronin ${String(1000 + Math.floor(rand() * 9000))}`,
    crest,
    created: now.toISOString().slice(0, 10),
    xp: 0,
    matches: 0,
    wins: 0,
    kills: 0,
    stand: {},
    assault: {},
  }
}

/** Tidy a typed name: spaces collapsed and trimmed. */
export function tidyName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/** Why a name cannot be used, or null if it is fine. Letters (any language), digits, spaces, - _ . ' */
export function nameProblem(raw: string): string | null {
  const name = tidyName(raw)
  if (name.length < ACCOUNT.name.min) return `At least ${ACCOUNT.name.min} characters.`
  if (name.length > ACCOUNT.name.max) return `At most ${ACCOUNT.name.max} characters.`
  if (!/^[\p{L}\p{N} _.'-]+$/u.test(name)) return 'Letters, numbers, spaces and - _ . \' only.'
  if (!/[\p{L}\p{N}]/u.test(name)) return 'Use at least one letter or number.'
  return null
}

/** A stored or imported account made safe; null if it is not an account at all. */
export function normalizeAccount(value: unknown): Account | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string' || !/^eb-[0-9a-z]{8,24}$/.test(v.id)) return null
  const name = typeof v.name === 'string' && nameProblem(v.name) === null ? tidyName(v.name) : 'Ronin'
  const created = typeof v.created === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.created) ? v.created : '2026-01-01'
  const matches = count(v.matches)
  return {
    version: ACCOUNT_VERSION,
    id: v.id,
    name,
    crest: isCrest(v.crest) ? v.crest : 'fire',
    created,
    xp: count(v.xp),
    matches,
    wins: Math.min(matches, count(v.wins)),
    kills: count(v.kills),
    stand: normalizeStand(v.stand),
    assault: normalizeAssault(v.assault),
    ...rivalsOf(v.rivals), // combat-depth 32
  }
}

function rivalsOf(value: unknown): { rivals?: ElementId[] } {
  const list = Array.isArray(value) ? (['fire', 'water', 'earth', 'air'] as ElementId[]).filter((e) => (value as unknown[]).includes(e)) : []
  return list.length ? { rivals: list } : {}
}

/** combat-depth 32: the account after beating element `el`'s rival (kept once) */
export function beatRival(a: Account, el: ElementId): Account {
  const have = a.rivals ?? []
  return have.includes(el) ? a : { ...a, rivals: [...have, el] }
}

function normalizeAssault(value: unknown): Record<string, AssaultBest> {
  const out: Record<string, AssaultBest> = {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return out
  for (const [name, b] of Object.entries(value as Record<string, unknown>).slice(-ASSAULT_BANDS)) {
    if (typeof b !== 'object' || b === null || name.length === 0 || name.length > 40) continue
    const r = b as Record<string, unknown>
    out[name] = { seconds: count(r.seconds), lines: count(r.lines) }
  }
  return out
}

function normalizeStand(value: unknown): Partial<Record<HeroId, StandBest>> {
  const out: Partial<Record<HeroId, StandBest>> = {}
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return out
  const v = value as Record<string, unknown>
  for (const h of HERO_IDS) {
    const b = v[h]
    if (typeof b !== 'object' || b === null) continue
    const r = b as Record<string, unknown>
    out[h] = { wave: count(r.wave), kills: count(r.kills) }
  }
  return out
}

/** Total experience needed to reach a level (level 1 needs 0). */
export function xpForLevel(level: number): number {
  const n = Math.max(1, Math.floor(level)) - 1
  return (ACCOUNT.step * n * (n + 1)) / 2
}

/** Level, rank and progress to the next level for an amount of experience. */
export function levelFor(xp: number): { level: number; rank: string; into: number; need: number } {
  let level = 1
  while (xpForLevel(level + 1) <= xp) level++
  let rank = RANKS[0].title
  for (const r of RANKS) if (level >= r.from) rank = r.title
  const into = xp - xpForLevel(level)
  return { level, rank, into, need: xpForLevel(level + 1) - xpForLevel(level) }
}

export interface MatchResult {
  won: boolean
  kills: number
  seconds: number
  /** Enemy cores broken (Siege). */
  cores: number
  /** Posts taken (Conquest). */
  posts: number
  /** Last Stand (9.2): waves held; its experience comes from stand.ts `standXp`. */
  waves?: number
  /** Last Stand (9.7): the hero played, for the records. */
  hero?: HeroId
  /** Fortress Siege (10.12): lines taken (each earns like a post), and the war band's name for the records. */
  lines?: number
  band?: string
}

/** Which Fortress Siege records a match beat (none the first time a war band plays: that only sets them). */
export interface AssaultRecord {
  /** a faster win than this band's best (or its first win after losses) */
  time: boolean
  lines: boolean
  before: AssaultBest | null
}

/** Which Last Stand records a match beat (none before the hero has a record: the first match only sets them). */
export interface StandRecord {
  wave: boolean
  kills: boolean
  /** The hero's record before the match (null if this was the first). */
  before: StandBest | null
}

/** Experience for one finished match. Playing always earns something; time counts only up to a cap. */
export function xpForMatch(r: MatchResult): number {
  const x = ACCOUNT.xp
  if (r.waves !== undefined) return x.played + standXp(r.waves, count(r.kills), r.won)
  return (
    x.played +
    (r.won ? x.win : 0) +
    Math.min(count(r.kills), x.killCap) * x.kill +
    count(r.cores) * x.core +
    (count(r.posts) + count(r.lines)) * x.post +
    Math.min(Math.floor(count(r.seconds) / 60), x.minuteCap) * x.minute
  )
}

/** The account after a match, and what changed (for the end screen). */
export function afterMatch(
  a: Account,
  r: MatchResult,
): { account: Account; gained: number; levelUp: boolean; record: StandRecord | null; fort: AssaultRecord | null } {
  const gained = xpForMatch(r)
  const before = levelFor(a.xp).level
  const account: Account = {
    ...a,
    xp: a.xp + gained,
    matches: a.matches + 1,
    wins: a.wins + (r.won ? 1 : 0),
    kills: a.kills + count(r.kills),
    stand: { ...a.stand },
    assault: { ...a.assault },
  }
  let fort: AssaultRecord | null = null
  if (r.lines !== undefined && typeof r.band === 'string' && r.band.length > 0) {
    const band = r.band.slice(0, 40)
    const old = a.assault[band] ?? null
    const lines = count(r.lines)
    const secs = r.won ? Math.max(1, count(r.seconds)) : 0
    const best = { seconds: secs && old?.seconds ? Math.min(secs, old.seconds) : secs || (old?.seconds ?? 0), lines: Math.max(lines, old?.lines ?? 0) }
    delete account.assault[band]
    account.assault[band] = best
    const names = Object.keys(account.assault)
    for (const n of names.slice(0, Math.max(0, names.length - ASSAULT_BANDS))) delete account.assault[n]
    fort = { time: !!old && secs > 0 && (old.seconds === 0 || secs < old.seconds), lines: !!old && lines > old.lines, before: old }
  }
  let record: StandRecord | null = null
  if (r.waves !== undefined && r.hero && HERO_IDS.includes(r.hero)) {
    const old = a.stand[r.hero] ?? null
    const wave = count(r.waves)
    const kills = count(r.kills)
    account.stand[r.hero] = { wave: Math.max(wave, old?.wave ?? 0), kills: Math.max(kills, old?.kills ?? 0) }
    record = { wave: !!old && wave > old.wave, kills: !!old && kills > old.kills, before: old }
  }
  return { account, gained, levelUp: levelFor(account.xp).level > before, record, fort }
}

/** The end screen's line for a new Last Stand record, or ''. `name` is the hero's name. */
export function standBestLine(record: StandRecord | null, name: string, waves: number, kills: number): string {
  if (!record || (!record.wave && !record.kills)) return ''
  if (record.wave && record.kills) return `New bests for ${name}: wave ${waves} and ${kills} foes.`
  return record.wave ? `New best for ${name}: wave ${waves}.` : `New best for ${name}: ${kills} foes in one match.`
}

/** The end screen's line for a new Fortress Siege record, or ''. `secs` formatted m:ss. */
export function assaultBestLine(fort: AssaultRecord | null, band: string, seconds: number, lines: number): string {
  if (!fort || (!fort.time && !fort.lines)) return ''
  const t = `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  if (fort.time) return `New best for ${band}: the Throne broken in ${t}.`
  return `New best for ${band}: ${lines} line${lines === 1 ? '' : 's'} taken.`
}

// ---- transfer code: the whole account as one line of text, with a check so typos are caught ----

const CODE_PREFIX = 'EB1-'

function checksum(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h % 1679616).toString(36).padStart(4, '0')
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/** A code that carries the account to another device. */
export function encodeAccount(a: Account): string {
  const body = toBase64Url(JSON.stringify(a))
  return `${CODE_PREFIX}${body}.${checksum(body)}`
}

/** The account in a transfer code, or why it cannot be read. */
export function decodeAccount(raw: string): { account: Account } | { error: string } {
  const code = raw.replace(/\s+/g, '')
  if (!code.startsWith(CODE_PREFIX)) return { error: 'That is not an Elemental Bastions account code.' }
  const dot = code.lastIndexOf('.')
  if (dot < 0) return { error: 'The code is cut short. Copy all of it.' }
  const body = code.slice(CODE_PREFIX.length, dot)
  if (checksum(body) !== code.slice(dot + 1)) return { error: 'The code has a typo or is cut short. Copy all of it.' }
  try {
    const account = normalizeAccount(JSON.parse(fromBase64Url(body)))
    return account ? { account } : { error: 'The code does not hold an account.' }
  } catch {
    return { error: 'The code could not be read.' }
  }
}
