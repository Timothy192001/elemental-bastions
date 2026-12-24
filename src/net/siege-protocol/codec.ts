// Siege messages to text and back. Everything that arrives, on either side, goes through one of the four `decode`s.
import { FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import type { StanceId } from '../../bases/war-gate/index.ts'
import { cleanName, parseClient } from '../protocol.ts'
import {
  SIEGE_NET, SIEGE_PROTOCOL,
  type AttackSquadPlan, type BasePlan, type BaseSnap, type BreachSnap, type CommandRefusal, type HeroSnap,
  type SiegeClientMsg, type SiegeCommandId, type SiegeEndReason, type SiegeLane, type SiegeLobbyClientMsg,
  type SiegeLobbyServerMsg, type SiegeNetEvent, type SiegePhase, type SiegeRefusal, type SiegeResultMsg, type SiegeRival,
  type SiegeServerMsg, type SiegeSide, type SquadPlan, type SquadSnap, type SquadTask, type TroopRole, type TroopStack,
  type TurretInfo, type TurretPlan, type TurretSnap, type WallInfo, type WallKind, type WallSnap, type WallState,
} from './messages.ts'
import { flag, int, isObj, kinds, list, num, obj, opt, orNull, text, word, type Read } from './read.ts'

/** `version`: the two sides are of different builds; the server answers with `refused`, the page asks for a reload. */
export type Decoded<M> = { ok: true; msg: M } | { ok: false; why: 'bad' | 'version' }

type AnySiegeMsg = SiegeLobbyClientMsg | SiegeClientMsg | SiegeLobbyServerMsg | SiegeServerMsg

/** To text. Numbers keep three decimals (a millimetre), which about halves a snapshot. */
export function encodeSiege(msg: AnySiegeMsg): string {
  return JSON.stringify(msg, (_key, v: unknown) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))
}

// ---- words and numbers -------------------------------------------------------------------------------------------

const FACTIONS = Object.fromEntries(Object.keys(FACTION_NAMES).map((f) => [f, true])) as Record<FactionId, true>
const faction = word<FactionId>(FACTIONS)
const side = word<SiegeSide>({ attacker: true, defender: true })
const lane = word<SiegeLane>({ left: true, middle: true, right: true })
const stance = word<StanceId>({ sally: true, lockdown: true })
const role = word<TroopRole>({ vanguard: true, ranged: true, shieldbearer: true, breacher: true })
const wallKind = word<WallKind>({ wall: true, gate: true })
const wallState = word<WallState>({ intact: true, cracked: true, burning: true, frozen: true, breached: true })
const task = word<SquadTask>({ hold: true, gather: true, march: true, advance: true, attack: true, follow: true, fallback: true })
const phase = word<SiegePhase>({
  intro_cutscene: true, stage1_outer_siege: true, breach_transition: true, stage2_inner_citadel: true, results: true,
})
const command = word<SiegeCommandId>({
  'shield-march': true, scatter: true, 'flank-left': true, 'flank-right': true, 'focus-turrets': true, 'attack-wall': true,
  regroup: true, 'follow-hero': true, sally: true, lockdown: true,
})
const commandRefusal = word<CommandRefusal>({
  'not-yours': true, 'not-now': true, 'no-squads': true, 'unknown-squad': true, 'needs-two': true, cooldown: true,
  'unknown-lane': true, 'unknown-target': true, 'target-down': true, 'no-target': true, 'no-hero': true, 'no-way': true,
})
const refusal = word<SiegeRefusal>({ version: true, 'no-room': true, taken: true, gone: true, busy: true, bad: true })
const reason = word<SiegeEndReason>({
  'citadel-captured': true, 'troops-lost': true, 'time-up': true, retreat: true, forfeit: true,
})

const id = text(/^[a-z0-9][a-z0-9_-]{0,31}$/i)
const room = text(/^[a-z0-9_-]{1,64}$/i)
const token = text(/^[a-z0-9_-]{0,64}$/i)
/** Never refused: made fit to be shown, as in Online 1v1. */
const name: Read<string> = (v) => cleanName(v)

const share = num(0, 1)
const place = num(-SIEGE_NET.far, SIEGE_NET.far)
const speed = num(-100, 100)
const angle = num(-1000, 1000)
const health = num(0, 1e7)
const seconds = num(0, 1e5)
const clock = num(-1e15, 1e15)
const count = int(0, 9999)
const level = int(1, SIEGE_NET.maxLevel)
const rating = int(0, 99999)
const seed = int(0, 0xffffffff)
const version = int(1)
const trip: Read<number> = (v) => (typeof v === 'number' ? Math.round(Math.min(9999, Math.max(0, v))) : 0)

const byId = (v: { id: string }): string => v.id
const ids = list(id, SIEGE_NET.squads, 1, (v) => v)

// ---- what the two bring ------------------------------------------------------------------------------------------

const stack = obj<TroopStack>({ role, tier: int(1, SIEGE_NET.maxTier), count: int(1, SIEGE_NET.squadSize) })
const troops = list(stack, SIEGE_NET.squadSize, 1)
const fits = (s: SquadPlan): boolean => s.troops.reduce((sum, t) => sum + t.count, 0) <= SIEGE_NET.squadSize
const squadPlan = obj<SquadPlan>({ id, troops }, fits)
const attackSquad = obj<AttackSquadPlan>({ id, troops, lane }, fits)
const turretPlan = obj<TurretPlan>({ id, x: place, z: place, yaw: angle })
const basePlan = obj<BasePlan>({
  faction, seed, level, walls: level, turretLevel: level, stance,
  turrets: list(turretPlan, SIEGE_NET.turrets, 0, byId),
  garrison: list(squadPlan, SIEGE_NET.squads, 0, byId),
})

// ---- how things stand --------------------------------------------------------------------------------------------

const whole = (v: { hp: number; max: number }): boolean => v.max > 0 && v.hp <= v.max
const wall = obj<WallSnap>({ id, hp: health, st: wallState })
const wallInfo = obj<WallInfo>({ id, hp: health, st: wallState, kind: wallKind, max: health }, whole)
const turret = obj<TurretSnap>({ id, hp: health })
const turretInfo = obj<TurretInfo>({ id, hp: health, max: health, x: place, z: place, yaw: angle }, whole)
const breach = obj<BreachSnap>({
  id, kind: wallKind, el: orNull(faction), x: place, z: place, width: num(0, 100), outX: num(-1, 1), outZ: num(-1, 1),
})
const baseSnap = obj<BaseSnap>({
  faction, seed, level, stance,
  walls: list(wallInfo, SIEGE_NET.parts, 1, byId),
  turrets: list(turretInfo, SIEGE_NET.turrets, 0, byId),
  breaches: list(breach, SIEGE_NET.parts, 0, byId),
})
const squad = obj<SquadSnap>(
  {
    id, side, faction, n: int(0, SIEGE_NET.squadSize), of: int(1, SIEGE_NET.squadSize), hp: share, sh: share, mo: share, up: flag,
    x: place, z: place, yaw: angle, vx: speed, vz: speed, task, target: orNull(id),
  },
  (s) => s.n <= s.of,
)
const hero = obj<HeroSnap>({ side, on: flag, hp: share, x: place, y: place, z: place, yaw: angle, vx: speed, vz: speed })
const event = kinds<SiegeNetEvent, 'k'>('k', {
  phase: { to: phase },
  breach: { first: flag, at: breach },
  'turret-down': { id },
  fell: { squad: id, count: int(1, SIEGE_NET.squadSize) },
  shield: { squad: id, up: flag, broken: flag },
  post: { post: count },
  order: { side, c: command, squads: ids },
})
const rival = obj<SiegeRival>({ name, faction, rating, level, ai: flag })
/** Both sides' squads. */
const bothSides = SIEGE_NET.squads * 2
const fate = obj<SiegeResultMsg['squads'][number]>(
  { id, side, deployed: int(1, SIEGE_NET.squadSize), survivors: int(0, SIEGE_NET.squadSize) },
  (s) => s.survivors <= s.deployed,
)

// ---- the messages ------------------------------------------------------------------------------------------------

const ping = { c: clock, r: trip }

const lobbyClient = kinds<SiegeLobbyClientMsg, 't'>('t', {
  queue: { v: version, name, faction, side, rating, level },
  unqueue: {},
  ping,
})
const client = kinds<Exclude<SiegeClientMsg, { t: 'input' }>, 't'>('t', {
  join: { v: version, name, faction, side, token },
  base: { base: basePlan },
  army: { squads: list(attackSquad, SIEGE_NET.squads, 1, byId) },
  command: { n: int(1), c: command, squads: opt(ids), lane: opt(lane), target: opt(id) },
  skip: {},
  retreat: {},
  ping,
  leave: {},
})
const lobbyServer = kinds<SiegeLobbyServerMsg, 't'>('t', {
  queued: { v: version, searching: int(0), waits: list(seconds, 32) },
  matched: { room, side, rival },
  pong: { c: clock },
  refused: { why: refusal },
})
const server = kinds<SiegeServerMsg, 't'>('t', {
  welcome: { v: version, side, token, room, resumed: flag, ack: int(0), rival: orNull(rival) },
  base: { base: baseSnap },
  ordered: { n: int(1), why: orNull(commandRefusal), wait: seconds },
  snap: {
    ms: num(0, 1e15), ph: phase, left: seconds, capture: share,
    squads: list(squad, bothSides, 0, byId),
    heroes: list(hero, 2, 0, (h) => h.side),
    walls: list(wall, SIEGE_NET.parts, 0, byId),
    turrets: list(turret, SIEGE_NET.turrets, 0, byId),
    ev: list(event, SIEGE_NET.events),
    ack: int(0),
    hold: orNull(obj<{ who: SiegeSide; left: number }>({ who: side, left: seconds })),
  },
  result: {
    winner: side, reason, endedIn: phase, defenderLevel: level, destructionPct: num(0, 100), captured: share,
    stage1Time: seconds, stage2Time: seconds,
    squads: list(fate, bothSides, 0, byId),
    turretsDestroyed: count, guardsFelled: count,
    breaches: list(id, SIEGE_NET.parts, 0, (v) => v),
  },
  pong: { c: clock },
  refused: { why: refusal },
})

function decode<M>(raw: unknown, most: number, read: Read<M>): Decoded<M> {
  const bad: Decoded<M> = { ok: false, why: 'bad' }
  if (typeof raw !== 'string' || raw.length > most) return bad
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return bad
  }
  if (!isObj(v)) return bad
  // before anything else: another version's message may look quite different and still has to be told apart from rubbish
  if (version(v.v) !== undefined && v.v !== SIEGE_PROTOCOL) return { ok: false, why: 'version' }
  const msg = read(v)
  return msg === undefined ? bad : { ok: true, msg }
}

/** What a page sent to the queue. */
export const decodeSiegeLobbyClient = (raw: unknown): Decoded<SiegeLobbyClientMsg> => decode(raw, SIEGE_NET.maxFromPage, lobbyClient)
/** What a page sent to a siege. */
export const decodeSiegeClient = (raw: unknown): Decoded<SiegeClientMsg> =>
  decode<SiegeClientMsg>(raw, SIEGE_NET.maxFromPage, (v) => {
    if (!isObj(v) || v.t !== 'input') return client(v)
    const m = parseClient(raw) // (Online 1v1 reads its own message)
    return m?.t === 'input' ? m : undefined
  })
/** What the queue sent to a page. */
export const decodeSiegeLobbyServer = (raw: unknown): Decoded<SiegeLobbyServerMsg> => decode(raw, SIEGE_NET.maxFromServer, lobbyServer)
/** What a siege sent to a page. */
export const decodeSiegeServer = (raw: unknown): Decoded<SiegeServerMsg> => decode(raw, SIEGE_NET.maxFromServer, server)
