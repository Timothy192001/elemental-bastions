// The Orders drawer's tiles on a real siege and on the garrison's orders.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/orders-drawer/orders-drawer.test.ts
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { ORDERS } from '../../bases/siege/hud/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import type { SoldierOrder } from '../../bases/city-expansion/wall-defense/index.ts'
import { NOT_YET, TILES, attackCommand, defendTile, flankLane, giveDefend, giveRaid, raidOrder, raidTile, type RaidLike } from './rules.ts'

// ---- the same four orders in the same places, and the walls only for who holds them ----
for (const front of ['raid', 'attack', 'defend'] as const) {
  assert.deepEqual(TILES[front].slice(0, 4).map((t) => t.name), ['Charge', 'Hold Line', 'Flank', 'Rally'])
  assert.equal(TILES[front].some((t) => t.id === 'guns'), front !== 'attack')
  for (const t of TILES[front]) assert.ok(t.does.length <= 24, t.does)
}

// ---- the raid on the base ----
{
  const walls = { order: null as SoldierOrder | null }
  const raid = { walls, raid: { over: false } } as unknown as RaidLike
  let sent = 0
  const send = (o: SoldierOrder): void => {
    sent++
    walls.order = o
  }
  for (const t of TILES.raid) {
    assert.equal(giveRaid(raid, t.id, send), null)
    assert.equal(raidTile(walls.order), t.id, `${t.name} stands once it is given`)
  }
  assert.equal(sent, 5)
  // the cannons are a toggle, the others are not
  assert.equal(giveRaid(raid, 'guns', send), null)
  assert.equal(walls.order, 'hold-ramparts')
  assert.equal(giveRaid(raid, 'rally', send), null)
  assert.equal(sent, 6, 'an order that stands is not given again')
  // refused (it still cools down): the drawer is told, and the old order stands
  assert.equal(giveRaid(raid, 'charge', () => {}), NOT_YET)
  assert.equal(raidTile(walls.order), 'rally')
  assert.equal(raidOrder('guns', null), 'man-cannons')
  assert.equal(raidTile(null), null)
}

// ---- a base siege ----
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 3 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const made = (player: 'attacker' | 'defender'): SiegeMatch => {
  const m = new SiegeMatch({
    seed: 3, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g', 'h'].map(men), wallLevel: 1, turretLevel: 1,
    player, trophies: { attack: 0, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  for (let t = 0; t < 3; t++) m.step(1 / 30)
  return m
}

// storming: each tile is one of the siege's own commands, and it is taken
{
  const m = made('attacker')
  m.hero = { x: 0, z: m.ground.field.lanes.center.line[0].z, yaw: 0, up: true }
  m.step(1 / 30)
  for (const t of TILES.attack) {
    const c = attackCommand(t.id, m)
    assert.ok(ORDERS[c].name)
    assert.equal(m.command({ command: c }).ok, true, t.name)
  }
  // round the side where the wall is weaker
  const { left, right } = m.ground.field.lanes
  const of = (weak: string) => ({ hero: null, ground: m.ground, sectionShare: (s: string) => (s === weak ? 0.4 : 1) }) as unknown as Parameters<typeof flankLane>[0]
  assert.equal(flankLane(of(left.goal)), 'left')
  assert.equal(flankLane(of(right.goal)), 'right')
}

// holding: every tile shows as pressed after it, twice round, and nobody is lost to a post on the way
{
  const m = made('defender')
  const posts = () => m.lanes.squads.filter((s) => s.post).map((s) => s.post!.line)
  assert.equal(giveDefend(m, 'guns'), null)
  assert.equal(posts().filter((p) => p === 'wall').length, 3, 'a squad on each stretch of the wall')
  assert.equal(defendTile(m), 'guns')
  assert.equal(giveDefend(m, 'guns'), null)
  assert.deepEqual(posts(), [], 'and down again')
  assert.equal(giveDefend(m, 'flank'), null)
  assert.deepEqual(posts(), ['road'])
  assert.equal(defendTile(m), 'flank')
  assert.equal(giveDefend(m, 'rally'), null)
  assert.deepEqual(posts(), [])
  assert.equal(giveDefend(m, 'hold'), null)
  assert.equal(m.stances.stance, 'lockdown')
  // the stance may have to settle first; then it is told so, else it is out of the gate
  let why = giveDefend(m, 'charge')
  for (let t = 0; why && t < 40 * 30 && m.stage === 'outer'; t++) {
    m.step(1 / 30)
    if (t % 30 === 0) why = giveDefend(m, 'charge')
  }
  assert.equal(why, null)
  assert.equal(m.stances.stance, 'sally')
}
console.log('orders drawer: ok')
