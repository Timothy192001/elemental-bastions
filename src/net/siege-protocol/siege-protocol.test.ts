// Online sieges: every message there and back, and what must not get through.
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { STANCE_IDS } from '../../bases/war-gate/war-gate.ts'
import { PROTOCOL } from '../protocol.ts'
import {
  COMMANDS_OF, SIEGE_NET, SIEGE_PROTOCOL, decodeSiegeClient, decodeSiegeLobbyClient, decodeSiegeLobbyServer,
  decodeSiegeServer, encodeSiege, mayCommand,
  type BasePlan, type BaseSnap, type BreachSnap, type Decoded, type SiegeClientMsg, type SiegeLobbyClientMsg,
  type SiegeLobbyServerMsg, type SiegeNetEvent, type SiegeResultMsg, type SiegeRival, type SiegeServerMsg, type SiegeSnapMsg,
} from './index.ts'

const v = SIEGE_PROTOCOL
type Decode = (raw: unknown) => Decoded<unknown>
/** By kind, so that the types ask for a new sample when a message is added. */
type Samples<M extends { t: string }> = { [K in M['t']]: Extract<M, { t: K }>[] }

// ---- one or more of every message

const plan: BasePlan = {
  faction: 'stone', seed: 0xffffffff, level: 4, walls: 10, turretLevel: 1, stance: 'lockdown',
  turrets: [{ id: 'left-1', x: -20.5, z: 41, yaw: 0.25 }],
  garrison: [{ id: 'guard-1', troops: [{ role: 'shieldbearer', tier: 1, count: 4 }, { role: 'ranged', tier: 3, count: 2 }] }],
}
const breach: BreachSnap = { id: 'front-left-2', kind: 'wall', el: 'flame', x: -21, z: 41.5, width: 6.4, outX: 0, outZ: 1 }
const base: BaseSnap = {
  faction: 'stone', seed: 7, level: 4, stance: 'sally',
  walls: [{ id: 'war-gate', kind: 'gate', hp: 3000, max: 3000, st: 'intact' }, { id: 'front-left-2', kind: 'wall', hp: 0, max: 2000, st: 'breached' }],
  turrets: [{ id: 'left-1', hp: 12.5, max: 400, x: -20.5, z: 41, yaw: 0.25 }],
  breaches: [breach],
}
const rival: SiegeRival = { name: 'Tomoe', faction: 'gale', rating: 1210, level: 5, ai: false }
const events: { [K in SiegeNetEvent['k']]: Extract<SiegeNetEvent, { k: K }> } = {
  phase: { k: 'phase', to: 'breach_transition' },
  breach: { k: 'breach', first: true, at: { ...breach, el: null } },
  'turret-down': { k: 'turret-down', id: 'left-1' },
  fell: { k: 'fell', squad: 'a1', count: 2 },
  shield: { k: 'shield', squad: 'a1', up: false, broken: true },
  post: { k: 'post', post: 0 },
  order: { k: 'order', side: 'attacker', c: 'shield-march', squads: ['a1'] },
}
const snap: SiegeSnapMsg = {
  t: 'snap', ms: 123456, ph: 'stage1_outer_siege', left: 201.5, capture: 0,
  squads: [{
    id: 'a1', side: 'attacker', faction: 'tide', n: 4, of: 6, hp: 0.61, sh: 0.5, mo: 0.9, up: true,
    x: 3.125, z: 71.5, yaw: -3.1, vx: 0, vz: -2.1, task: 'march', target: 'war-gate',
  }],
  heroes: [{ side: 'attacker', on: true, hp: 1, x: 0, y: 1.5, z: 80, yaw: 3.14, vx: 0, vz: -5 }, { side: 'defender', on: false, hp: 0, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 }],
  walls: [{ id: 'war-gate', hp: 1500, st: 'burning' }],
  turrets: [{ id: 'left-1', hp: 0 }],
  ev: Object.values(events),
  ack: 88, hold: { who: 'defender', left: 12.5 },
}
const result: SiegeResultMsg = {
  t: 'result', winner: 'attacker', reason: 'citadel-captured', endedIn: 'stage2_inner_citadel', defenderLevel: 4, destructionPct: 62.5,
  captured: 1, stage1Time: 140, stage2Time: 66.5, squads: [{ id: 'a1', side: 'attacker', deployed: 6, survivors: 3 }],
  turretsDestroyed: 2, guardsFelled: 8, breaches: ['front-left-2', 'war-gate'],
}

const lobbyClient: Samples<SiegeLobbyClientMsg> = {
  queue: [{ t: 'queue', v, name: 'Oda', faction: 'flame', side: 'attacker', rating: 1000, level: 1 }],
  unqueue: [{ t: 'unqueue' }],
  ping: [{ t: 'ping', c: 12.345, r: 40 }],
}
const lobbyServer: Samples<SiegeLobbyServerMsg> = {
  queued: [{ t: 'queued', v, searching: 3, waits: [4, 20.5] }],
  matched: [{ t: 'matched', room: 'ABCD23', side: 'defender', rival }],
  pong: [{ t: 'pong', c: 12.345 }],
  refused: [{ t: 'refused', why: 'version' }],
}
const client: Samples<SiegeClientMsg> = {
  join: [{ t: 'join', v, name: 'Oda', faction: 'flame', side: 'attacker', token: '' }],
  base: [{ t: 'base', base: plan }, { t: 'base', base: { ...plan, turrets: [], garrison: [] } }],
  army: [{ t: 'army', squads: [{ id: 'a1', lane: 'middle', troops: [{ role: 'breacher', tier: 2, count: 6 }] }] }],
  command: [
    ...[...COMMANDS_OF.attacker, ...COMMANDS_OF.defender].map((c, i) => ({ t: 'command' as const, n: i + 1, c })),
    { t: 'command', n: 99, c: 'shield-march', squads: ['a1', 'a2'], lane: 'left' },
    { t: 'command', n: 100, c: 'focus-turrets', target: 'left-1' },
  ],
  input: [{ t: 'input', f: [{ s: 1, x: 0.6, z: 0.8, sp: true, g: false, j: true }] }],
  skip: [{ t: 'skip' }],
  retreat: [{ t: 'retreat' }],
  ping: [{ t: 'ping', c: 1, r: 0 }],
  leave: [{ t: 'leave' }],
}
const server: Samples<SiegeServerMsg> = {
  welcome: [
    { t: 'welcome', v, side: 'attacker', token: 'a-b_c', room: 'ABCD23', resumed: false, ack: 0, rival },
    { t: 'welcome', v, side: 'defender', token: 'x', room: 'ABCD23', resumed: true, ack: 7, rival: null },
  ],
  base: [{ t: 'base', base }],
  ordered: [{ t: 'ordered', n: 1, why: null, wait: 0 }, { t: 'ordered', n: 2, why: 'cooldown', wait: 3.5 }],
  snap: [snap, { ...snap, squads: [], heroes: [], walls: [], turrets: [], ev: [], hold: null }],
  result: [result],
  pong: [{ t: 'pong', c: 1 }],
  refused: [{ t: 'refused', why: 'no-room' }],
}

const channels: [string, Decode, { t: string }[]][] = [
  ['lobby client', decodeSiegeLobbyClient, Object.values(lobbyClient).flat()],
  ['lobby server', decodeSiegeLobbyServer, Object.values(lobbyServer).flat()],
  ['client', decodeSiegeClient, Object.values(client).flat()],
  ['server', decodeSiegeServer, Object.values(server).flat()],
]
const bad = { ok: false, why: 'bad' }
const send = (decode: Decode, msg: unknown): Decoded<unknown> => decode(JSON.stringify(msg))

// ---- there and back

for (const [where, decode, all] of channels) {
  for (const msg of all) assert.deepEqual(decode(encodeSiege(msg as SiegeServerMsg)), { ok: true, msg }, `${where}: ${msg.t}`)
}
assert.ok(encodeSiege({ ...snap, left: 1 / 3 }).includes('"left":0.333,'), 'three decimals')

// ---- a message with any one field missing or of another type is not one

/** Every place in a value, as a path of keys. */
function* places(at: unknown, path: (string | number)[] = []): Generator<(string | number)[]> {
  if (path.length) yield path
  if (typeof at !== 'object' || at === null) return
  for (const k of Object.keys(at)) yield* places((at as Record<string, unknown>)[k], [...path, Array.isArray(at) ? Number(k) : k])
}
const REMOVE = Symbol('remove')
function changed(msg: unknown, path: (string | number)[], to: unknown): unknown {
  const copy = structuredClone(msg)
  let o = copy as Record<string | number, unknown>
  for (const k of path.slice(0, -1)) o = o[k] as Record<string | number, unknown>
  const last = path[path.length - 1]
  if (to === REMOVE) delete o[last]
  else o[last] = to
  return copy
}
let broken = 0
for (const [where, decode, all] of channels) {
  for (const msg of all) {
    for (const path of places(msg)) {
      const last = path[path.length - 1]
      // made fit instead of refused: names, the measured round trip, and what is in Online 1v1's input
      if (last === 'name' || last === 'r' || (msg.t === 'input' && path[0] === 'f' && path.length > 1)) continue
      const optional = msg.t === 'command' && path.length === 1 && ['squads', 'lane', 'target'].includes(String(last))
      for (const to of [REMOVE, { a: 1 }, -1e99, 'no such word!', [[]]]) {
        if (to === REMOVE && (optional || typeof last === 'number')) continue
        const r = send(decode, changed(msg, path, to))
        assert.equal(r.ok, false, `${where} ${msg.t}.${path.join('.')} = ${String(to)}`)
        broken++
      }
    }
  }
}
assert.ok(broken > 1000, `${broken} broken messages tried`)

// ---- rubbish, and the wrong way round

for (const [where, decode] of channels) {
  for (const raw of ['', '{', '[]', 'null', '7', '"snap"', '{}', '{"t":"win"}', '{"t":"constructor"}', '{"t":"__proto__"}', '{"t":["ping"]}', undefined, null, new Uint8Array(4)]) {
    assert.deepEqual(decode(raw), bad, `${where}: ${String(raw)}`)
  }
}
assert.deepEqual(send(decodeSiegeClient, snap), bad, 'a page does not say how things stand')
assert.deepEqual(send(decodeSiegeClient, result), bad, 'nor who won')
assert.deepEqual(send(decodeSiegeClient, { t: 'base', base }), bad, 'nor how much health its walls have')
assert.deepEqual(send(decodeSiegeServer, client.command[0]), bad)

// ---- too much, twice, and out of range

const troop = { role: 'ranged', tier: 1, count: 1 }
const army = (squads: unknown[]): Decoded<unknown> => send(decodeSiegeClient, { t: 'army', squads })
const many = (n: number): unknown[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, lane: 'left', troops: [troop] }))
assert.equal(army(many(SIEGE_NET.squads)).ok, true)
assert.deepEqual(army(many(SIEGE_NET.squads + 1)), bad)
assert.deepEqual(army([]), bad)
assert.deepEqual(army([...many(1), ...many(1)]), bad, 'two squads with one id')
assert.deepEqual(army([{ id: 'a', lane: 'left', troops: [{ ...troop, count: 4 }, { ...troop, count: 3 }] }]), bad, 'seven in a squad of six')
for (const over of [{ level: 11 }, { level: 0 }, { walls: 1.5 }, { seed: -1 }, { seed: 2 ** 32 }]) {
  assert.deepEqual(send(decodeSiegeClient, { t: 'base', base: { ...plan, ...over } }), bad, JSON.stringify(over))
}
assert.deepEqual(send(decodeSiegeServer, changed(snap, ['squads', 0, 'n'], 7)), bad)
assert.deepEqual(send(decodeSiegeServer, changed(snap, ['squads', 0, 'of'], 3)), bad, 'more standing than set out')
assert.deepEqual(send(decodeSiegeServer, changed({ t: 'base', base }, ['base', 'walls', 0, 'hp'], 3001)), bad)
assert.deepEqual(decodeSiegeServer(encodeSiege({ ...snap, left: NaN })), bad, 'a number that went wrong on the server')
assert.deepEqual(decodeSiegeClient(`{"t":"skip","x":"${'a'.repeat(SIEGE_NET.maxFromPage)}"}`), bad)

/** The fullest messages still fit. */
const wide = 'x'.repeat(32)
const names = (n: number): string[] => Array.from({ length: n }, (_, i) => `${wide}${i}`.slice(-32))
const fullPlan: SiegeClientMsg = {
  t: 'base',
  base: {
    ...plan,
    turrets: names(SIEGE_NET.turrets).map((id) => ({ id, x: -100.123, z: -100.123, yaw: -3.123 })),
    garrison: names(SIEGE_NET.squads).map((id) => ({ id, troops: Array.from({ length: 6 }, () => ({ role: 'shieldbearer', tier: 3, count: 1 })) })),
  },
}
assert.equal(decodeSiegeClient(encodeSiege(fullPlan)).ok, true, `${encodeSiege(fullPlan).length} characters`)
const fullSnap: SiegeSnapMsg = {
  ...snap,
  squads: names(SIEGE_NET.squads * 2).map((id) => ({ ...snap.squads[0], id })),
  walls: names(SIEGE_NET.parts).map((id) => ({ id, hp: 1234.567, st: 'breached' })),
  turrets: names(SIEGE_NET.turrets).map((id) => ({ id, hp: 1234.567 })),
  ev: Array.from({ length: SIEGE_NET.events }, () => events.breach),
}
assert.equal(decodeSiegeServer(encodeSiege(fullSnap)).ok, true, `${encodeSiege(fullSnap).length} characters`)

// ---- made fit, and left behind

assert.deepEqual(send(decodeSiegeLobbyClient, { ...lobbyClient.queue[0], name: '<b>  Oda \n Nobunaga the Great', gold: 1e9 }), {
  ok: true, msg: { ...lobbyClient.queue[0], name: 'b Oda Nobunaga t' },
})
assert.deepEqual(send(decodeSiegeClient, { t: 'ping', c: 5, r: -3 }), { ok: true, msg: { t: 'ping', c: 5, r: 0 } })
assert.deepEqual(send(decodeSiegeClient, { t: 'input', f: [{ s: 1, x: 3, z: 4 }] }), { ok: true, msg: { t: 'input', f: [{ s: 1, x: 0.6, z: 0.8, sp: false, g: false }] } })

// ---- versions

assert.ok(v > PROTOCOL * 1000 && v < (PROTOCOL + 1) * 1000)
for (const other of [1, v - 1, v + 1, (PROTOCOL + 1) * 1000 + 1]) {
  const old = { ok: false, why: 'version' }
  assert.deepEqual(send(decodeSiegeLobbyClient, { ...lobbyClient.queue[0], v: other }), old)
  assert.deepEqual(send(decodeSiegeClient, { ...client.join[0], v: other }), old)
  assert.deepEqual(send(decodeSiegeLobbyServer, { ...lobbyServer.queued[0], v: other }), old)
  assert.deepEqual(send(decodeSiegeServer, { ...server.welcome[0], v: other }), old)
  assert.deepEqual(send(decodeSiegeClient, { t: 'enter', v: other, clan: 3 }), old, 'also when it looks nothing like ours')
}
for (const none of ['1', 0, -2, 1.5, null]) assert.deepEqual(send(decodeSiegeClient, { ...client.join[0], v: none }), bad)

// ---- who may order what

for (const s of STANCE_IDS) {
  assert.equal(mayCommand('defender', s), true)
  assert.equal(mayCommand('attacker', s), false)
}
assert.equal(mayCommand('defender', 'shield-march'), false)
assert.equal(mayCommand('attacker', 'shield-march'), true)
for (const faction of FACTION_IDS) assert.equal(send(decodeSiegeClient, { ...client.join[0], faction }).ok, true)

console.log(`siege protocol ok (${broken} broken messages refused)`)
