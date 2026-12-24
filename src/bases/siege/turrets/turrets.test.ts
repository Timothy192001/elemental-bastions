import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import {
  TURRETS,
  blastShare,
  damageTurret,
  makeTurret,
  makeTurretField,
  pickTarget,
  squadMotion,
  stepTurrets,
  turretsLeft,
  type SiegeSquad,
  type TurretEvent,
  type TurretField,
  type TurretScale,
} from './index.ts'

const near = (a: number, b: number, eps: number, what: string): void =>
  assert.ok(Math.abs(a - b) <= eps, `${what}: ${a}, expected ${b}`)

const squad = (id: string, x: number, z: number, more: Partial<SiegeSquad> = {}): SiegeSquad => ({
  id, x, z, y: 0, vx: 0, vz: 0, radius: 1.2, hp: 1e6, shield: 0, ...more,
})

const field = (kind: FactionId, scale?: TurretScale): TurretField =>
  makeTurretField([makeTurret('t', kind, { x: 0, y: 6, z: 0 }, scale)])

/** Runs a siege the way a host does: walk (slowed), shove, then the turrets. */
function run(f: TurretField, squads: SiegeSquad[], seconds: number, dt = 1 / 60, each?: () => void): TurretEvent[] {
  const all: TurretEvent[] = []
  for (let i = 0, n = Math.round(seconds / dt); i < n; i++) {
    for (const s of squads) {
      const m = squadMotion(f, s.id)
      s.x += s.vx * m.speedK * dt + m.shoveX
      s.z += s.vz * m.speedK * dt + m.shoveZ
    }
    all.push(...stepTurrets(f, squads, dt))
    each?.()
  }
  return all
}
const count = (ev: TurretEvent[], type: TurretEvent['type']): number => ev.filter((e) => e.type === type).length

/** Lets a turret fire exactly once and the shot land. */
function oneShot(kind: FactionId, squads: SiegeSquad[], scale?: TurretScale): { f: TurretField; ev: TurretEvent[] } {
  const f = field(kind, scale)
  const ev: TurretEvent[] = []
  while (!count(ev, 'fired')) ev.push(...stepTurrets(f, squads, 1 / 60))
  f.turrets[0].phase = 'destroyed'
  while (f.shots.length) ev.push(...stepTurrets(f, squads, 1 / 60))
  return { f, ev }
}

// The table: four different turrets of about the same worth.
assert.equal(new Set(FACTION_IDS.map((k) => TURRETS[k].name)).size, 4)
for (const k of FACTION_IDS) {
  const s = TURRETS[k]
  near(s.damage * s.fireRate, 10, 1.5, `${k} damage a second`)
  assert.ok(s.windup < 1 / s.fireRate && s.minRange < s.range, k)
}
assert.ok(TURRETS.gale.speed > 343, 'faster than sound')
for (const k of FACTION_IDS) if (k !== 'gale') assert.ok(TURRETS.gale.fireRate >= 3 * TURRETS[k].fireRate, `gale outpaces ${k}`)
for (const k of FACTION_IDS) if (k !== 'stone') assert.ok(TURRETS.stone.damage > TURRETS[k].damage, `stone hits harder than ${k}`)

// Targets: unshielded first, then closest; not the dead, nor those out of reach or under an arc.
{
  const t = makeTurret('t', 'flame', { x: 0, y: 6, z: 0 })
  const a = squad('a', 0, 8, { shield: 50 })
  const b = squad('b', 0, 20)
  const c = squad('c', 0, 15)
  assert.equal(pickTarget(t, [a, b, c])?.id, 'c', 'the closest unshielded')
  assert.equal(pickTarget(t, [a, b])?.id, 'b', 'unshielded before closer')
  assert.equal(pickTarget(t, [b, a])?.id, 'b', 'in any order')
  assert.equal(pickTarget(t, [squad('d', 0, 12, { shield: 5 }), a])?.id, 'a', 'all shielded: the closest')
  assert.equal(pickTarget(t, [{ ...c, hp: 0 }, b])?.id, 'b')
  assert.equal(pickTarget(t, [squad('far', 0, 24.1), squad('under', 0, 4.9)]), null)
  assert.equal(pickTarget(makeTurret('g', 'gale', { x: 0, y: 6, z: 0 }), [squad('under', 0, 1)])?.id, 'under')
  assert.equal(pickTarget(t, []), null)
}

// The cycle: wind up, fire, reload; the rate is the table's at any frame rate, and scales.
// The squad is put back each tick, or the boulders would shove it out of range.
const shotsIn40 = (f: TurretField, dt: number): number => {
  const s = squad('a', 0, 15)
  return count(run(f, [s], 40, dt, () => (s.z = 15)), 'fired')
}
for (const k of FACTION_IDS) {
  const s = TURRETS[k]
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const shots = shotsIn40(field(k), dt)
    near(shots, 40 * s.fireRate, 1, `${k} shots at ${dt}`)
  }
  near(shotsIn40(field(k, { fireRate: 2 }), 1 / 60), 80 * s.fireRate, 1, `${k} upgraded`)
}
{
  const f = field('stone')
  const t = f.turrets[0]
  stepTurrets(f, [], 1)
  assert.equal(t.phase, 'ready', 'nobody there')
  const a = squad('a', 10, 0)
  stepTurrets(f, [a], 0.5)
  assert.equal(t.phase, 'windup')
  assert.equal(f.shots.length, 0)
  near(t.yaw, Math.PI / 2, 1e-9, 'faces it')
  a.x = 60
  stepTurrets(f, [a], 0.1)
  assert.equal(t.phase, 'ready', 'nobody left: the shot is kept')
  a.x = 10
  stepTurrets(f, [a], 0.8)
  const other = squad('b', 0, 12)
  a.hp = 0
  const ev = stepTurrets(f, [a, other], 0.2)
  assert.ok(ev[0].type === 'fired' && ev[0].target === 'b', 'another squad takes the shot')
  assert.equal(t.phase, 'reload')
  assert.deepEqual(stepTurrets(f, [other], 0), [], 'no time, nothing')
}

// Every kind hits a standing squad, and a walking one it leads.
for (const k of FACTION_IDS) {
  for (const [vx, vz] of [[0, 0], [3, 0], [-2, 2], [0, -3]]) {
    const s = squad('a', -2, 17, { vx, vz })
    const f = field(k)
    const ev: TurretEvent[] = []
    while (!count(ev, 'impact')) ev.push(...run(f, [s], 1 / 60))
    const hit = ev.find((e) => e.type === 'hit')
    assert.ok(hit && hit.type === 'hit' && hit.squad === 'a', `${k} hits at ${vx},${vz}`)
    if (hit && hit.type === 'hit') near(hit.hpLost, TURRETS[k].damage, 1e-6, `${k} in full`)
  }
}

// Arcs: up and over, down on the ground, passing over whoever stands between.
for (const k of ['flame', 'stone', 'tide'] as const) {
  const f = field(k)
  const far = squad('far', 0, 20)
  const between = squad('between', 0, 10, { shield: 99 })
  let top = 0
  const ev = run(f, [far, between], 1 / TURRETS[k].fireRate + 0.5, 1 / 60, () => {
    for (const s of f.shots) top = Math.max(top, s.y)
  })
  const land = ev.find((e) => e.type === 'impact')
  assert.ok(top > 7, `${k} rises to ${top}`)
  assert.ok(land && land.type === 'impact' && Math.abs(land.y) < 1e-6 && Math.abs(land.z - 20) < 1e-6, `${k} lands on it`)
  assert.equal(between.shield, 99, `${k} clears the squad between`)
}

// Someone who turns away walks out from under a lob.
{
  const s = squad('a', 0, 20, { vx: 4 })
  const f = field('stone')
  while (!f.shots.length) run(f, [s], 1 / 60)
  s.vx = -4
  const ev = run(f, [s], 2)
  assert.equal(count(ev, 'impact'), 1)
  assert.equal(count(ev, 'hit'), 0)
}

// Flame: a splash that falls off, and a burn that runs its time and does not stack.
{
  assert.equal(blastShare(0, 4), 1)
  assert.equal(blastShare(4.01, 4), 0)
  near(blastShare(4, 4), 0.4, 1e-9, 'the rim')
  const mid = squad('mid', 0, 15)
  const side = squad('side', 4, 15, { shield: 1 })
  const out = squad('out', 8, 15, { shield: 1 })
  const { f, ev } = oneShot('flame', [mid, side, out])
  assert.equal(count(ev, 'hit'), 2)
  assert.ok(1e6 - side.hp < TURRETS.flame.damage, 'less at the side')
  assert.equal(out.hp + out.shield, 1e6 + 1, 'nothing outside')
  assert.ok(squadMotion(f, 'mid').burning && squadMotion(f, 'side').burning && !squadMotion(f, 'out').burning)
  const before = mid.hp
  run(f, [mid, side, out], 6)
  near(before - mid.hp, 16, 1e-6, 'burn: 4 a second for 4 s')
  assert.ok(!squadMotion(f, 'mid').burning)
  // Fireballs every 2 s keep it burning, at the same heat.
  const s = squad('a', 0, 15)
  const g = field('flame')
  const hits = count(run(g, [s], 30), 'hit')
  const burnt = 1e6 - s.hp - hits * TURRETS.flame.damage
  assert.ok(burnt > 100 && burnt < 4 * 30, `burnt ${burnt}`)
}
{
  const s = squad('a', 0, 15, { hp: TURRETS.flame.damage + 3 })
  const { f, ev } = oneShot('flame', [s])
  assert.equal(count(ev, 'squad-down'), 0)
  const later = run(f, [s], 3)
  assert.deepEqual(later, [{ type: 'squad-down', squad: 'a', by: 'flame' }], 'burns to death, once')
  assert.equal(s.hp, 0)
  assert.equal(f.status.size, 0, 'and is forgotten')
}

// Stone: crushes shields and shoves the squad away from the wall.
{
  const loss = (k: FactionId): number => {
    const s = squad('a', 0, 15, { shield: 500 })
    oneShot(k, [s])
    assert.equal(s.hp, 1e6, `${k}: the shield holds`)
    return 500 - s.shield
  }
  near(loss('stone'), 85, 1e-6, 'crush')
  near(loss('tide'), 23, 1e-6, 'no crush')
  const s = squad('a', 0, 15, { shield: 50 })
  const { ev } = oneShot('stone', [s])
  assert.deepEqual(ev.filter((e) => e.type === 'hit').map((e) => (e.type === 'hit' ? [e.shieldLost, e.shieldBroken] : [])), [[50, true]])
  near(1e6 - s.hp, 34 - 50 / 2.5, 1e-6, 'the rest goes through')
  const shoved = (shield: number, dt: number): number => {
    const q = squad('a', 0, 15, { shield })
    const { f } = oneShot('stone', [q])
    run(f, [q], 3, dt)
    near(q.x, 0, 1e-9, 'straight back')
    return q.z - 15
  }
  near(shoved(0, 1 / 60), TURRETS.stone.knock, 0.06, 'shoved')
  near(shoved(0, 1 / 20), TURRETS.stone.knock, 0.06, 'at any frame rate')
  near(shoved(500, 1 / 60), TURRETS.stone.knock / 2, 0.06, 'braced behind the shield')
}

// Gale: straight and fast, stops at the first squad, never skips one, even in a long tick.
for (const dt of [1 / 144, 1 / 20]) {
  const first = squad('first', 0, 14, { radius: 0.4, shield: 1e6 })
  const behind = squad('behind', 0, 28)
  const low = makeTurretField([makeTurret('t', 'gale', { x: 0, y: 1, z: 0 })])
  const ev = run(low, [behind, first], 5, dt)
  assert.ok(count(ev, 'hit') >= 6)
  assert.ok(ev.every((e) => e.type !== 'hit' || e.squad === 'first'), 'the one in front takes them')
  // From high up the arrow passes over the heads of the squad in front.
  const high = makeTurretField([makeTurret('t', 'gale', { x: 0, y: 12, z: 0 })])
  assert.ok(run(high, [behind, first], 5, dt).every((e) => e.type !== 'hit' || e.squad === 'behind'))
}
{
  const s = squad('a', 0, 28)
  const f = field('gale')
  let flight = 0
  while (!f.shots.length && s.hp === 1e6) stepTurrets(f, [s], 1 / 1000)
  while (s.hp === 1e6) {
    flight++
    stepTurrets(f, [s], 1 / 1000)
  }
  assert.ok(flight <= 80, `there in ${flight} ms`)
  const gone = field('gale')
  while (!gone.shots.length) stepTurrets(gone, [s], 1 / 1000)
  gone.turrets[0].phase = 'destroyed'
  run(gone, [], 1)
  assert.equal(gone.shots.length, 0, 'a miss does not fly for ever')
}

// Tide: slows, for a while, and does not stack.
{
  const s = squad('a', 0, 15)
  const { f } = oneShot('tide', [s])
  near(squadMotion(f, 'a').speedK, 0.55, 1e-9, 'chilled')
  run(f, [s], 2.9)
  assert.ok(squadMotion(f, 'a').chilled)
  run(f, [s], 0.2)
  assert.deepEqual(squadMotion(f, 'a'), { speedK: 1, shoveX: 0, shoveZ: 0, burning: false, chilled: false })
  const walk = (k: FactionId): number => {
    const q = squad('a', 0, 23, { vz: -1.5 })
    let slowest = 1
    const g = field(k)
    run(g, [q], 9, 1 / 60, () => (slowest = Math.min(slowest, squadMotion(g, 'a').speedK)))
    near(slowest, k === 'tide' ? 0.55 : 1, 1e-9, `${k} slowest`)
    return q.z
  }
  assert.ok(walk('tide') > walk('gale') + 2, 'chilled squads get less far')
}

// Health and destruction.
{
  const f = makeTurretField(FACTION_IDS.map((k, i) => makeTurret(k, k, { x: i * 3, y: 6, z: 0 }, { hp: 2 })))
  const s = squad('a', 4, 16)
  assert.equal(f.turrets[0].hp, TURRETS.stone.hp * 2)
  assert.equal(damageTurret(f, 'stone', 100), false)
  assert.equal(f.turrets[0].hp, TURRETS.stone.hp * 2 - 100)
  assert.equal(damageTurret(f, 'stone', -5), false)
  assert.equal(damageTurret(f, 'stone', NaN), false)
  assert.equal(damageTurret(f, 'nobody', 5), false)
  while (!f.shots.some((x) => x.kind === 'stone')) run(f, [s], 1 / 60)
  assert.equal(damageTurret(f, 'stone', 1e5), true)
  assert.equal(damageTurret(f, 'stone', 1e5), false, 'only once')
  assert.equal(f.turrets[0].hp, 0)
  assert.equal(f.turrets[0].phase, 'destroyed')
  assert.equal(turretsLeft(f), 3)
  const ev = run(f, [s], 10)
  assert.ok(ev.every((e) => e.type !== 'fired' || e.kind !== 'stone'), 'silent')
  assert.equal(ev.filter((e) => e.type === 'impact' && e.kind === 'stone').length, 1, 'the boulder in the air still lands')
}

// Upgrades reach damage, burn and range.
{
  const s = squad('a', 0, 15)
  const { f } = oneShot('flame', [s], { damage: 2 })
  const hit = 1e6 - s.hp
  near(hit, 36, 1e-6, 'damage')
  run(f, [s], 5)
  near(1e6 - s.hp - hit, 32, 1e-6, 'burn')
  assert.equal(pickTarget(makeTurret('t', 'flame', { x: 0, y: 6, z: 0 }, { range: 1.5 }), [squad('b', 0, 35)])?.id, 'b')
}

// A whole siege: squads walk in on all four and fall, nothing piles up, and it plays the same twice.
{
  const siege = (): string => {
    const f = makeTurretField(FACTION_IDS.map((k, i) => makeTurret(k, k, { x: i * 6 - 9, y: 6, z: 0 })))
    const squads = Array.from({ length: 6 }, (_, i) =>
      squad(`s${i}`, i * 5 - 12, 40 + i, { hp: 200, shield: i % 2 ? 80 : 0, vz: -1 }))
    const ev = run(f, squads, 60, 1 / 60, () => {
      for (const s of squads) assert.ok(s.hp >= 0 && s.shield >= 0 && Number.isFinite(s.x + s.z), 'sane')
    })
    assert.equal(count(ev, 'squad-down'), 6, 'all fall, each once')
    assert.equal(f.shots.length + f.status.size, 0, 'nothing left over')
    assert.ok(f.turrets.every((t) => t.phase === 'ready' || t.phase === 'reload'))
    return JSON.stringify(ev)
  }
  assert.equal(siege(), siege())
}

console.log('siege turrets: ok')
