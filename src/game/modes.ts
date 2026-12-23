// Pure match-mode rules: what each mode is, which systems it switches on, how it is won or lost,
// who is on whose side, and the numbers it runs on. No DOM, no Three, no I/O. game.ts reads the
// current mode and team setup from here instead of hard-coding "four-way, break the cores".
// Tests in modes.test.ts.

import { normalizeClass, type ClassId } from './classes.ts'
import { BASE_POS, CAP, ELEMENTS, ORDER, RIVAL, STAT, type ElementId } from './elements.ts'
import type { MatchPhase } from './sim.ts'
import { normalizeWeather, type WeatherSetting } from './weather.ts'
import { mapDefById, normalizeMap, sidePartner } from './map-defs.ts'
import type { StandPhase } from './stand.ts'
import { normalizeDifficulty, type Difficulty } from './bot-skill.ts'
import { normalizeBender, type BenderKind } from './harmonist.ts'

export type ModeId = 'siege' | 'conquest' | 'stand' | 'assault' | 'duel' | 'depth' | 'trial' | 'trial2'

/** How a match is decided. `cores`: knock every enemy bastion out (core broken, or troops spent).
 * `tickets`: run every enemy team out of tickets (posts.ts; MASTER_PLAN 5.2).
 * `waves`: hold your core (the Heartstone) through every wave (stand.ts; MASTER_PLAN 9.2).
 * `throne`: take the fortress line by line and break the Hollow Throne before the tickets or the time run out
 * (assault.ts; Fortress Siege, MASTER_PLAN 10.6). */
export type WinRule = 'cores' | 'tickets' | 'waves' | 'throne' | 'duel' // combat-depth 35: duel.ts rounds

/** Where a fallen player comes back. `core`: at home, and only while the home core stands.
 * `posts`: at the nearest post the team holds (home if none), while the team has tickets.
 * `revive`: a fallen hero is downed where they fell until a teammate brings them back or the wave ends (game.ts).
 * `spawns`: at the war band's furthest open spawn (the camp, then each line's forward spawn), while it has tickets. */
export type RespawnRule = 'core' | 'posts' | 'revive' | 'spawns'

/** Which game systems a mode switches on. */
export interface ModeSystems {
  /** Bastion cores can be damaged and broken. */
  cores: boolean
  /** Walls and towers (B). */
  building: boolean
  /** Summon a soldier (Q). */
  summon: boolean
  /** Ore income. */
  ore: boolean
  /** Command posts (posts.ts). */
  posts: boolean
  /** Team tickets (posts.ts). */
  tickets: boolean
}

/** Soldier numbers per bastion. The player is not counted. */
export interface ModeBots {
  /** Most soldiers alive at once per bastion. */
  cap: number
  /** Soldiers each bastion starts with (one defender, two marching, one skirmisher). */
  start: number
  /**
   * Troops per bastion for the whole match, starting soldiers included. Each reinforcement uses
   * one; soldiers the player summons with ore do not. A bastion whose troops are spent and whose
   * last soldier has fallen is out, as if its core had broken.
   */
  pool: number
  /** Seconds before the first reinforcement. */
  firstWave: number
  /** Seconds between reinforcements for the player's bastion. */
  playerEvery: number
  /** Seconds between reinforcements for the other bastions. */
  rivalEvery: number
}

export interface ModeDef {
  id: ModeId
  name: string
  /** One line for the mode picker. */
  blurb: string
  win: WinRule
  respawn: RespawnRule
  /** Seconds a fallen player waits before coming back. */
  respawnDelay: number
  /** Match length in seconds; null = no limit. */
  timeLimit: number | null
  systems: ModeSystems
  bots: ModeBots
  /** Team setups this mode can be played with. */
  teams: readonly TeamSetup[]
}

// ---- Team setups ----------------------------------------------------------------------------

/** `ffa`: every bastion for itself. `duo`: you and an ally against the other two. `solo`: you against all three. */
export type TeamSetup = 'ffa' | 'duo' | 'solo'

export const TEAM_SETUPS: Record<TeamSetup, { name: string; short: string; blurb: string }> = {
  ffa: { name: 'Free-for-all', short: 'FFA', blurb: 'Every bastion for itself. The other three fight each other too.' },
  duo: { name: '2 v 2', short: '2v2', blurb: 'You and an allied bastion against the other two.' },
  solo: { name: '1 v 3', short: '1v3', blurb: 'You alone. The other three fight together against you.' },
}

/** Team setups in the order the picker shows them. */
export const TEAM_ORDER: readonly TeamSetup[] = ['ffa', 'duo', 'solo']

// ---- Modes ----------------------------------------------------------------------------------

export const MODES: Record<ModeId, ModeDef> = {
  siege: {
    id: 'siege',
    name: 'Bastion Siege',
    blurb: 'Break the enemy cores or wipe out their troops. If your core falls, the march is over.',
    win: 'cores',
    respawn: 'core',
    respawnDelay: STAT.respawn,
    timeLimit: null,
    systems: { cores: true, building: true, summon: true, ore: true, posts: false, tickets: false },
    bots: { cap: CAP.soldiers, start: 4, pool: 40, firstWave: 11, playerEvery: 14, rivalEvery: 10 },
    teams: ['ffa', 'duo', 'solo'],
  },
  conquest: {
    id: 'conquest',
    name: 'Conquest',
    blurb: 'Hold the command posts. Every fallen fighter costs a ticket, and teams holding fewer posts than the leader bleed tickets. Run the enemy out.',
    win: 'tickets',
    respawn: 'posts',
    respawnDelay: STAT.respawn,
    timeLimit: null,
    // cores cannot be broken: the posts decide it
    systems: { cores: false, building: true, summon: true, ore: true, posts: true, tickets: true },
    // tickets, not troops, limit the armies (pool is never reached)
    bots: { cap: CAP.soldiers, start: 4, pool: 9999, firstWave: 8, playerEvery: 11, rivalEvery: 8 },
    teams: ['ffa', 'duo', 'solo'],
  },
  stand: {
    id: 'stand',
    name: 'Last Stand',
    blurb: 'Five heroes hold the Heartstone in the middle of a ruined fortress against ten waves pouring in through its gates, up to 100 at once. A fallen hero is only down: stand beside them to bring them back.',
    win: 'waves',
    respawn: 'revive',
    respawnDelay: 0,
    timeLimit: null,
    systems: { cores: true, building: false, summon: false, ore: false, posts: false, tickets: false },
    // the heroes: two per city on your side, no reinforcements (the waves are sent by stand.ts)
    bots: { cap: 2, start: 2, pool: 2, firstWave: 9999, playerEvery: 9999, rivalEvery: 9999 },
    teams: ['duo'],
  },
  assault: {
    id: 'assault',
    name: 'Fortress Siege',
    blurb: 'Lead your war band through the Hollow Citadel: trenches, watch forts, a star fort, the curtain wall and the inner ward, line by line, to break the Hollow Throne. Every fall costs a ticket; every line taken wins some back.',
    win: 'throne',
    respawn: 'spawns',
    respawnDelay: STAT.respawn,
    timeLimit: 25 * 60,
    // the Throne is the garrison's core; the lines' zones are assault.ts's own, not Conquest posts
    systems: { cores: true, building: false, summon: false, ore: false, posts: false, tickets: true },
    // the war band (warband.ts) and the garrison are sent by game.ts, not by the reinforcement clock
    bots: { cap: 24, start: 0, pool: 9999, firstWave: 9999, playerEvery: 9999, rivalEvery: 9999 },
    teams: ['duo'],
  },
  // the new fighting as its own mode, on Bastion Siege's rules, to compare with the classic modes
  depth: {
    id: 'depth',
    name: 'Combat Depth',
    blurb: 'Bastion Siege with the new fighting: Balance and guard breaks, heavies and enders, Surge and Ultimates, Ending Strikes, peril attacks and a rival who hunts you.',
    win: 'cores',
    respawn: 'core',
    respawnDelay: STAT.respawn,
    timeLimit: null,
    systems: { cores: true, building: true, summon: true, ore: true, posts: false, tickets: false },
    bots: { cap: CAP.soldiers, start: 4, pool: 40, firstWave: 11, playerEvery: 14, rivalEvery: 10 },
    teams: ['ffa', 'duo', 'solo'],
  },  // combat-depth 35 (D12): you against one captain or rival in rounds, in the Ruined Plain's courtyard
  duel: {
    id: 'duel',
    name: 'Duel',
    blurb: 'You against one captain or rival, in rounds: 99 seconds each, best of three. Your Surge carries between rounds.',
    win: 'duel',
    respawn: 'revive',
    respawnDelay: 0,
    timeLimit: null,
    systems: { cores: false, building: false, summon: false, ore: false, posts: false, tickets: false },
    // nobody but the two of you: game.ts sets the opponent up (duel.ts)
    bots: { cap: 0, start: 0, pool: 0, firstWave: 9999, playerEvery: 9999, rivalEvery: 9999 },
    teams: ['ffa'],
  },
  // Trial (Tim 16 Dec): the Duel's rounds with the Fogline people in samurai armour, each element moving its own
  // way, on its own arena (the Drowned Field, map-defs.ts TRIAL_FIELD)
  trial: {
    id: 'trial',
    name: 'Trial',
    blurb: 'A duel on the Drowned Field: realistic samurai, each element moving its own way, on a sunlit field of flooded craters. Best of three.',
    win: 'duel',
    respawn: 'revive',
    respawnDelay: 0,
    timeLimit: null,
    systems: { cores: false, building: false, summon: false, ore: false, posts: false, tickets: false },
    bots: { cap: 0, start: 0, pool: 0, firstWave: 9999, playerEvery: 9999, rivalEvery: 9999 },
    teams: ['ffa'],
  },
  // Trial 2, Stone and Tide (Tim 22 Dec; Fire and Air since 23 Dec): bender against bender, eighteen moves of their own, each a real
  // clip with its shapes, cover and hits tied to the clip's frames (bending-moves.ts, bending-run.ts)
  trial2: {
    id: 'trial2',
    name: 'Trial 2',
    blurb: 'Every bending move on one button, and most flow on into a second. Raise stone, throw the sea, breathe fire, ride the wind. Any element against any other, in rounds.',
    win: 'duel',
    respawn: 'revive',
    respawnDelay: 0,
    timeLimit: null,
    systems: { cores: false, building: false, summon: false, ore: false, posts: false, tickets: false },
    bots: { cap: 0, start: 0, pool: 0, firstWave: 9999, playerEvery: 9999, rivalEvery: 9999 },
    teams: ['ffa'],
  },
}

/** Modes in the order the picker shows them. */
export const MODE_ORDER: readonly ModeId[] = ['siege', 'conquest', 'stand', 'assault', 'depth', 'duel', 'trial', 'trial2']

/** The Duel's rules: you against one, in rounds (the Duel, the Trial on its own arena, and Trial 2's bending). */
export function isDuelMode(id: ModeId): boolean {
  return id === 'duel' || id === 'trial' || id === 'trial2'
}

/** The modes whose fighters wear the Trial's people (captain.ts `useTrialLook`). */
export function trialPeople(id: ModeId): boolean {
  return id === 'trial' || id === 'trial2'
}

/** Modes that play with the new fighting (combat depth: Balance, heavies, Surge, Endings, perils, rivals);
 *  every other mode keeps the classic fighting, so the two can be compared. Trial 2 has neither: its fight is
 *  the eighteen bending moves (bending-run.ts) and a plain punch. */
export function usesDepth(id: ModeId): boolean {
  return id === 'depth' || (isDuelMode(id) && id !== 'trial2')
}

/** Who a bender meets in Trial 2 unless another was picked: stone against tide, fire against water, air against fire. */
export const BEND_RIVAL: Record<ElementId, ElementId> = { earth: 'water', water: 'earth', fire: 'water', air: 'fire' }

export const DEFAULT_MODE: ModeId = 'siege'

export function isModeId(value: unknown): value is ModeId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MODES, value)
}

/** The mode for an id, falling back to the default (e.g. a saved choice from an older build). */
export function getMode(id: unknown): ModeDef {
  return MODES[isModeId(id) ? id : DEFAULT_MODE]
}

// ---- Match setup (what the player picks before a match) ----------------------------------

export interface MatchSetup {
  mode: ModeId
  teams: TeamSetup
  /** The allied bastion in `duo`; one of the player's two neighbours. Ignored otherwise. */
  ally: ElementId
  /** Weather for the match (MASTER_PLAN 3.7); missing means Clear. */
  weather?: WeatherSetting
  /** How well the bots fight (MASTER_PLAN 5.1); missing means Samurai. */
  difficulty?: Difficulty
  /** The player's class (MASTER_PLAN 5.4); missing means Samurai. */
  fighterClass?: ClassId
  /** Army size (step 3): fighters per side, or 'standard' (5 soldiers per bastion); missing means standard. */
  army?: ArmySize
  /** The map (MASTER_PLAN 8.7, map-defs.ts id); missing or unknown means the first map. */
  map?: string
  /** Bending (MASTER_PLAN 9.5): the bastion's element, or the Harmonist (all four); missing means element. */
  bender?: BenderKind
  /** Last Stand (9.7): Endless keeps the waves coming past the tenth, for a high score; missing means ten waves. */
  endless?: boolean
  /** combat-depth 35 (D12): the duel's opponent ("fire" / "rival-water"), skill comes from `difficulty`, rounds 1 / 3 / 5,
   * a standoff to open each round, and the Dojo's dummy behaviour (null = a real duel) */
  duel?: { foe: string; rounds: 1 | 3 | 5; standoff: boolean; dojo: string | null }
  /** Trial 2 fixes most of the above itself: what was picked before it, for the other modes (`lastChoices`). */
  before?: Partial<MatchSetup>
}

/** What a mode's setup starts from: the last match's choices. Trial 2 leaves the other modes' as they were. */
export function lastChoices(mode: ModeId, last: unknown): Partial<MatchSetup> {
  const was = (last && typeof last === 'object' ? last : {}) as Partial<MatchSetup>
  const { difficulty } = was
  if (mode === 'trial2') return was.mode === 'trial2' ? was : { difficulty, ...(was.mode ? { before: was } : {}) }
  return was.mode === 'trial2' ? { ...was.before, difficulty } : was
}

// ---- Army size (step 3 of Tim's list: how many fighters per team) ------------------------------
//
// A size counts every fighter on a side, the player's captain included, so 1 v 3 at 25 is 25 against 25
// (the three enemy bastions share their 25). What costs frame time is the total on the field, so a size
// is only offered where teams x size stays within FIELD_MAX. FIELD_MAX comes from the crowd benchmark
// (tools/shots/crowd.cjs; HANDOFF step 3): with the crowd level and culling, 100 fighters keep a phone
// at the old 21-fighter match's draw calls and about 1.5x its frame work; 200 cost about 4x.
// MASTER_PLAN 8.3 then drew everyone but the few nearest as a GPU crowd (crowd.ts): 400 fighters cost
// about the draw calls of the old 21-fighter match (tools/shots/battle.cjs; HANDOFF 8.3), so 100 a side
// is offered in every team setup.

export type ArmySize = 'standard' | 25 | 50 | 100

export const ARMY_ORDER: readonly ArmySize[] = ['standard', 25, 50, 100]

/** Most fighters on the field at once, both sides together (players and bots): four sides of 100. */
export const FIELD_MAX = 400

export const ARMY = {
  /** Soldiers alive at once per bastion in 'standard' (the pre-step-3 game). */
  standard: CAP.soldiers,
  /** Reinforcements come faster with bigger armies, never more often than this (s). */
  minEvery: 0.7,
  /** Share of a bastion's soldiers on the field at the start (the rest march in as reinforcements). */
  startShare: 0.4,
}

export function armyName(a: ArmySize): string {
  return a === 'standard' ? 'Standard' : `${a} a side`
}

/** Sides in a team setup. */
export function sideCount(teams: TeamSetup): number {
  return teams === 'ffa' ? 4 : 2
}

/** Army sizes a team setup can be played with (within FIELD_MAX). */
export function armySizesFor(teams: TeamSetup): ArmySize[] {
  return ARMY_ORDER.filter((a) => a === 'standard' || a * sideCount(teams) <= FIELD_MAX)
}

export function normalizeArmy(raw: unknown, teams: TeamSetup): ArmySize {
  const ok = armySizesFor(teams)
  return ok.includes(raw as ArmySize) ? (raw as ArmySize) : 'standard'
}

/**
 * Soldiers each bastion keeps on the field at once for an army size: the side's size shared by its
 * bastions, the player's captain counted in the player's bastion. 'standard' is the mode's own cap.
 */
export function armyCaps(mode: ModeDef, setup: MatchSetup, player: ElementId): Record<ElementId, number> {
  const teams = teamsFor(setup, player)
  const army = normalizeArmy(setup.army, setup.teams)
  const out = {} as Record<ElementId, number>
  for (const id of ORDER) {
    if (army === 'standard') {
      out[id] = mode.bots.cap
      continue
    }
    const mates = ORDER.filter((o) => teams[o] === teams[id])
    // fighters for this bastion: an even share, the first bastions taking any remainder
    const share = Math.floor(army / mates.length) + (mates.indexOf(id) < army % mates.length ? 1 : 0)
    out[id] = Math.max(1, share - (id === player ? 1 : 0))
  }
  return out
}

/** How much bigger than 'standard' a bastion's army is (reinforcement pace, troops and tickets scale with it). */
export function armyScale(caps: Record<ElementId, number>, mode: ModeDef): number {
  return Math.max(1, Math.max(...ORDER.map((id) => caps[id])) / mode.bots.cap)
}

/** The mode's soldier numbers for a bigger army: more troops, faster reinforcements, a bigger opening. */
export function scaledBots(mode: ModeDef, scale: number): ModeBots {
  if (scale <= 1) return mode.bots
  const b = mode.bots
  return {
    cap: Math.round(b.cap * scale),
    start: Math.max(b.start, Math.round(b.cap * scale * ARMY.startShare)),
    pool: b.pool >= 9999 ? b.pool : Math.round(b.pool * scale),
    firstWave: b.firstWave,
    playerEvery: Math.max(ARMY.minEvery, b.playerEvery / scale),
    rivalEvery: Math.max(ARMY.minEvery, b.rivalEvery / scale),
  }
}

/** The two bastions next to `id` around the map (not the one across the middle). */
export function neighbours(id: ElementId): [ElementId, ElementId] {
  const far = ORDER.reduce((best, o) =>
    o !== id && dist(o, id) > dist(best, id) ? o : best, ORDER.find((o) => o !== id) as ElementId)
  const [a, b] = ORDER.filter((o) => o !== id && o !== far)
  return [a, b]
}

function dist(a: ElementId, b: ElementId): number {
  return Math.hypot(BASE_POS[a].x - BASE_POS[b].x, BASE_POS[a].z - BASE_POS[b].z)
}

/** The map a mode is played on when none (or none that will do) was picked. */
export function homeMap(mode: ModeId): string {
  return mode === 'trial2' ? 'tide-meadow' : mode === 'trial' ? 'drowned-field' : mode === 'duel' || mode === 'stand' ? 'ruined-plain' : 'bastions'
}

/** A duel's map: its own field, or the Map Forge arena that was picked (src/maps). */
function duelMap(mode: ModeId, picked: unknown): string {
  const def = mapDefById(picked)
  return def.forge && modeOnMap(mode, def.id) ? def.id : homeMap(mode)
}

/** A valid setup for `player` from anything (a saved object, partial input); fills in defaults. */
export function normalizeSetup(raw: unknown, player: ElementId): MatchSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  // Trial 2: two benders on the open meadow, under its own clear sky; `dojo` is practice (they stand still)
  if (r.mode === 'trial2') {
    const d = (r.duel && typeof r.duel === 'object' ? r.duel : {}) as Record<string, unknown>
    const rounds = d.rounds === 1 || d.rounds === 5 ? d.rounds : 3
    const was = (r.before && typeof r.before === 'object' ? r.before : {}) as Partial<MatchSetup>
    const before = was.mode && was.mode !== 'trial2' ? { before: was } : {}
    return { ...before, mode: 'trial2', teams: 'ffa', ally: neighbours(player)[0], weather: 'clear', difficulty: normalizeDifficulty(r.difficulty), fighterClass: 'samurai', army: 'standard', map: duelMap('trial2', r.map), bender: 'element', duel: { foe: ORDER.find((e) => e === d.foe && e !== player) ?? BEND_RIVAL[player], rounds, standoff: false, dojo: d.dojo === 'stand' ? 'stand' : null } }
  }
  // combat-depth 35: a duel is always in the Ruined Plain's courtyard, you against one
  if (r.mode === 'duel' || r.mode === 'trial') {
    const d = (r.duel && typeof r.duel === 'object' ? r.duel : {}) as Record<string, unknown>
    const foe = typeof d.foe === 'string' && /^(rival-)?(fire|water|earth|air)$/.test(d.foe) ? d.foe : ORDER.find((e) => e !== player) ?? 'fire'
    const rounds = d.rounds === 1 || d.rounds === 5 ? d.rounds : 3
    const dojo = typeof d.dojo === 'string' && ['stand', 'block', 'attack2s', 'peril5s', 'bot'].includes(d.dojo) ? d.dojo : null
    // the Trial always plays under its own clear midday sky (17 Dec): a remembered rain or mist would grey it again
    const trial = r.mode === 'trial'
    return { mode: trial ? 'trial' : 'duel', teams: 'ffa', ally: neighbours(player)[0], weather: trial ? 'clear' : normalizeWeather(r.weather), difficulty: normalizeDifficulty(r.difficulty), fighterClass: normalizeClass(r.fighterClass), army: 'standard', map: duelMap(trial ? 'trial' : 'duel', r.map), bender: normalizeBender(r.bender), duel: { foe, rounds, standoff: d.standoff !== false, dojo: trial ? null : dojo } }
  }
  const map = normalizeMap(r.map)
  // a map made for some modes only (the Ruined Plain's arena: Last Stand) plays the first of them otherwise
  const only = mapDefById(map).modes
  const asked = getMode(r.mode).id
  // Fortress Siege needs a fortress map (10.6); elsewhere it falls back to the default mode
  const mode = getMode(only && !only.includes(asked) ? only[0] : modeOnMap(asked, map) ? asked : DEFAULT_MODE)
  // your side against the other (8.8 / 9.2): on a two-sided map, and in Last Stand, always 2 v 2 with the city beside yours
  if (sidesLocked(mode.id, map)) {
    const ally = sidePartner(player, mapDefById(map))
    // Last Stand's heroes and Fortress Siege's war band (warband.ts) set their own numbers
    const army = mode.id === 'stand' || mode.id === 'assault' ? 'standard' : normalizeArmy(r.army, 'duo')
    return { mode: mode.id, teams: 'duo', ally, weather: normalizeWeather(r.weather), difficulty: normalizeDifficulty(r.difficulty), fighterClass: normalizeClass(r.fighterClass), army, map, bender: normalizeBender(r.bender), ...(mode.id === 'stand' ? { endless: r.endless === true } : {}) }
  }
  const teams = mode.teams.includes(r.teams as TeamSetup) ? (r.teams as TeamSetup) : mode.teams[0]
  const near = neighbours(player)
  const ally = near.includes(r.ally as ElementId) ? (r.ally as ElementId) : near[0]
  return { mode: mode.id, teams, ally, weather: normalizeWeather(r.weather), difficulty: normalizeDifficulty(r.difficulty), fighterClass: normalizeClass(r.fighterClass), army: normalizeArmy(r.army, teams), map, bender: normalizeBender(r.bender) }
}

/** Are the teams fixed as your side against the other? (a two-sided map, or Last Stand) */
export function sidesLocked(mode: ModeId, map: string): boolean {
  const def = mapDefById(map)
  if (isDuelMode(mode)) return false // combat-depth 35: you against one, everyone else hostile
  return mode === 'stand' || mode === 'assault' || def.sides === true || !!def.arena || !!def.fortress
}

/** Can a mode be played on a map? Fortress Siege needs a fortress; a map may name its own modes. */
export function modeOnMap(mode: ModeId, map: string): boolean {
  const def = mapDefById(map)
  if (def.modes && !def.modes.includes(mode)) return false
  if (def.forge) return mode !== 'assault'
  if (mode === 'duel') return !!def.arena && !def.trial // combat-depth 35
  if (mode === 'trial') return !!def.trial && !def.meadow
  if (mode === 'trial2') return !!def.meadow
  return mode !== 'assault' || !!def.fortress
}

/** Team number per bastion. Bastions with the same number are allies. The player's team is 0. */
export function teamsFor(setup: MatchSetup, player: ElementId): Record<ElementId, number> {
  const out = {} as Record<ElementId, number>
  let next = 1
  for (const id of ORDER) {
    if (id === player) out[id] = 0
    else if (setup.teams === 'duo') out[id] = id === setup.ally ? 0 : 1
    else if (setup.teams === 'solo') out[id] = 1
    else out[id] = next++
  }
  return out
}

/** Are two bastions on opposite sides? */
export function hostile(teams: Record<ElementId, number>, a: ElementId, b: ElementId): boolean {
  return teams[a] !== teams[b]
}

// ---- Match state as the rules see it --------------------------------------------------------

export interface MatchView {
  /** The player's bastion. */
  player: ElementId
  /** Team number per bastion (`teamsFor`). */
  teams: Record<ElementId, number>
  /** Core health per bastion. */
  cores: Record<ElementId, { hp: number; alive: boolean }>
  /** Reinforcements each bastion has left. */
  troops: Record<ElementId, number>
  /** Soldiers of each bastion alive on the field (the player not counted). */
  fielded: Record<ElementId, number>
  /** Tickets per team (Conquest); empty in modes without tickets. */
  tickets: number[]
  /** Last Stand (9.2): where the waves stand (stand.ts `standStatus`) and the objective line. */
  stand?: { status: StandPhase; line: string }
  /** Fortress Siege (10.6): won / lost / on (assault.ts `AssaultState.phase`) and the objective line. */
  assault?: { status: 'play' | 'won' | 'lost'; line: string }
  /** combat-depth 35: the duel (duel.ts) won / lost / on and the objective line */
  duel?: { status: 'play' | 'won' | 'lost'; line: string }
}

/** Is a bastion out of the match: core broken, or troops spent with nobody left standing? */
export function bastionOut(view: MatchView, id: ElementId): boolean {
  if (!view.cores[id].alive || (view.troops[id] <= 0 && view.fielded[id] <= 0)) return true
  // Conquest: the team's tickets are gone and this bastion's last soldier has fallen
  return view.tickets.length > 0 && (view.tickets[view.teams[id]] ?? 1) <= 0 && view.fielded[id] <= 0
}

/** Has a team run out of tickets? (never, in modes without tickets) */
export function teamOut(view: MatchView, team: number): boolean {
  return view.tickets.length > 0 && (view.tickets[team] ?? 1) <= 0
}

/** Bastions against the player, in map order. */
export function enemiesOf(view: MatchView): ElementId[] {
  return ORDER.filter((id) => hostile(view.teams, id, view.player))
}

/** Is the match still on, won or lost? */
export function modeStatus(mode: ModeDef, view: MatchView): MatchPhase {
  switch (mode.win) {
    case 'cores':
      // Your core is the only way you lose: your captain keeps coming back while it stands.
      if (!view.cores[view.player].alive) return 'lose'
      return enemiesOf(view).every((id) => bastionOut(view, id)) ? 'win' : 'play'
    case 'tickets': {
      // Out of tickets loses (even if soldiers still stand); every enemy team out wins.
      if (teamOut(view, view.teams[view.player])) return 'lose'
      return enemiesOf(view).every((id) => teamOut(view, view.teams[id])) ? 'win' : 'play'
    }
    case 'waves': {
      const st = view.stand?.status
      // the Heartstone is your core: it breaking loses even before game.ts has counted it
      if (st === 'lost' || !view.cores[view.player].alive) return 'lose'
      return st === 'won' ? 'win' : 'play'
    }
    case 'throne': {
      const st = view.assault?.status
      if (st === 'lost' || teamOut(view, view.teams[view.player])) return 'lose'
      return st === 'won' ? 'win' : 'play'
    }
    case 'duel': {
      const st = view.duel?.status
      return st === 'won' ? 'win' : st === 'lost' ? 'lose' : 'play'
    }
  }
}

const names = (ids: ElementId[]) =>
  ids.map((id) => ELEMENTS[id].bastion).join(ids.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1')

/** The objective line at the top of the HUD. */
export function objectiveLine(mode: ModeDef, view: MatchView): string {
  switch (mode.win) {
    case 'cores': {
      const mine = ELEMENTS[view.player].bastion
      const enemies = enemiesOf(view)
      const left = enemies.filter((id) => !bastionOut(view, id))
      const fallen = enemies.filter((id) => bastionOut(view, id))
      if (!view.cores[view.player].alive) return `${mine} has fallen.`
      if (left.length === 0) return `${mine} holds the field.`
      if (fallen.length === 0) {
        const allies = ORDER.filter((id) => id !== view.player && !hostile(view.teams, id, view.player))
        if (allies.length > 0) return `With ${names(allies)}, break ${names(enemies)}. ${mine} must stand.`
        if (enemies.length === 3 && new Set(enemies.map((id) => view.teams[id])).size === 1) {
          return `Alone against three. Break the rival cores. ${mine} must stand.`
        }
        return `Break the rival cores. ${mine} must stand.`
      }
      return `${names(fallen)} fallen. ${left.length} still stand${left.length === 1 ? 's' : ''}.`
    }
    case 'tickets': {
      const mine = view.tickets[view.teams[view.player]] ?? 0
      if (mine <= 0) return 'Out of tickets.'
      const foes = [...new Set(enemiesOf(view).map((id) => view.teams[id]))].filter((t) => !teamOut(view, t))
      if (foes.length === 0) return 'The field is yours.'
      const best = Math.max(...foes.map((t) => view.tickets[t]))
      return `Hold the posts. ${mine} tickets to their ${best}.`
    }
    case 'waves':
      return view.stand?.line ?? 'Hold the Heartstone.'
    case 'throne':
      return view.assault?.line ?? 'Break the Hollow Throne.'
    case 'duel':
      return view.duel?.line ?? 'Win the duel.'
  }
}

/** Can a fallen fighter of `faction` come back yet? */
export function canRespawn(mode: ModeDef, view: MatchView, faction: ElementId, deadFor: number): boolean {
  if (deadFor < mode.respawnDelay) return false
  switch (mode.respawn) {
    case 'core':
      return view.cores[faction].alive
    case 'posts':
      return !teamOut(view, view.teams[faction])
    case 'revive':
      // downed heroes come back through game.ts (a teammate's revive, or the break between waves)
      return false
    case 'spawns':
      return !teamOut(view, view.teams[faction]) && view.assault?.status !== 'lost'
  }
}

/** Seconds until a bastion's next reinforcement after one arrives. */
export function reinforceEvery(mode: ModeDef, faction: ElementId, player: ElementId): number {
  return faction === player ? mode.bots.playerEvery : mode.bots.rivalEvery
}

/** Can a bastion still send reinforcements? */
export function canReinforce(mode: ModeDef, view: MatchView, faction: ElementId): boolean {
  if (view.troops[faction] <= 0) return false
  if (mode.systems.tickets && teamOut(view, view.teams[faction])) return false
  return mode.systems.cores ? view.cores[faction].alive : true
}

/**
 * Which enemy bastion a marching soldier of `faction` attacks: its usual rival if that one is an
 * enemy and still in, otherwise the nearest enemy bastion still in. Null if none is left.
 * In a free-for-all with every core standing this is exactly `sim.rivalTarget`.
 */
export function enemyBastion(faction: ElementId, view: MatchView): ElementId | null {
  const live = (id: ElementId) => id !== faction && hostile(view.teams, id, faction) && !bastionOut(view, id)
  // Last Stand: the horde goes for the Heartstone (the player's city)
  if (view.stand && hostile(view.teams, faction, view.player)) return live(view.player) ? view.player : null
  if (live(RIVAL[faction])) return RIVAL[faction]
  let best: ElementId | null = null
  let bestD = Infinity
  for (const id of ORDER) {
    if (!live(id)) continue
    const d = dist(id, faction)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

/** A fresh view for a new match: every core whole, troops full minus the starting army. */
export function freshView(mode: ModeDef, setup: MatchSetup, player: ElementId): MatchView {
  const per = <T>(f: (id: ElementId) => T) =>
    Object.fromEntries(ORDER.map((id) => [id, f(id)])) as Record<ElementId, T>
  return {
    player,
    teams: teamsFor(setup, player),
    cores: per(() => ({ hp: STAT.coreHp, alive: true })),
    troops: per(() => Math.max(0, mode.bots.pool - mode.bots.start)),
    fielded: per(() => mode.bots.start),
    tickets: [],
  }
}
