// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/arena-team-modes/arena-team-modes.test.ts
import assert from 'node:assert/strict'
import { ARENA_MODES } from '../../bases/arena-gate/index.ts'
import { SKILL } from '../../game/bot-skill.ts'
import { BRAIN, assess, retreatDecision } from '../../game/brain.ts'
import { DUEL } from '../../game/duel.ts'
import type { ElementId } from '../../game/elements.ts'
import { mapDefById } from '../../game/map-defs.ts'
import { MINDS, NAMES, SIZES, SIZE_TEXT, SPACING, TEAM, clock, endText, hitScale, lace, markOf, restAfter, shareOf, standing, stepIn, stepOut, toSize, verdict, type Health } from './rules.ts'
import { ring } from './signs.ts'

const up = (hp = 100): Health => ({ hp, maxHp: 100, alive: true })
const down: Health = { hp: 0, maxHp: 100, alive: false }

// the sizes are the base's own doors, in the same words
for (const n of SIZES) {
  const door = ARENA_MODES[SIZE_TEXT[n].tag as '1v1']
  assert.equal(door.perSide, n)
  assert.equal(door.name, SIZE_TEXT[n].name)
}
assert.deepEqual([toSize(2), toSize(3), toSize(4), toSize('2'), toSize(0), toSize(undefined)], [2, 3, 1, 1, 1, 1])

// the two lines: everybody inside the ring, apart, facing the other side
for (const n of SIZES) {
  const all = (['mine', 'theirs'] as const).flatMap((s) => Array.from({ length: n }, (_, i) => ({ s, ...markOf(s, n, i, DUEL.start) })))
  all.forEach((a, i) => {
    assert.ok(Math.hypot(a.x - DUEL.start.x, a.z - DUEL.start.z) < DUEL.ring - 8, 'well inside the ring')
    const at = a.s === 'mine' ? 1 : -1
    assert.ok(Math.abs(Math.sin(a.yaw) - at) < 1e-9, 'faces the other side')
    for (const b of all.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 3, 'nobody in another')
  })
}
assert.equal(markOf('mine', 3, 0, { x: 0, z: 0 }).z, 0)
assert.ok(mapDefById('ruined-plain'))

// blows: lighter the more there are, harder from the other side on a harder setting, never harder than a duel's foe on Medium
assert.ok(hitScale('theirs', 2, 'samurai') < DUEL.foeDamage && hitScale('theirs', 3, 'samurai') < hitScale('theirs', 2, 'samurai'))
for (const level of Object.keys(SKILL)) assert.ok(TEAM.hard[level] > 0, level)
assert.ok(hitScale('theirs', 3, 'master') > hitScale('theirs', 3, 'recruit'))
assert.equal(hitScale('mine', 3, 'master'), hitScale('mine', 3, 'recruit'))

// the game's own brain under these numbers: across the ring, the nearest, live ones only, and not all on one
{
  const back = lace(BRAIN as unknown as Record<string, number>, MINDS)
  const unit = (id: number, faction: ElementId, x: number, z: number, alive = true, role = 'defend') => ({ id, faction, x, z, alive, role, hp: 100, maxHp: 100 })
  const me = unit(1, 'fire', 0, 0)
  const pick = (units: ReturnType<typeof unit>[], attackers?: Map<number, { id: number; x: number; z: number }[]>, currentId = -1) =>
    assess(me as never, [me, ...units] as never, { currentId, attackers: attackers as never, seed: 1 }).target?.id
  assert.equal(pick([unit(2, 'water', 0, 38)]), 2, 'seen across the ring')
  assert.equal(pick([unit(2, 'water', 0, 4, false), unit(3, 'water', 0, 12)], undefined, 2), 3, 'the dead are let go')
  assert.equal(pick([unit(2, 'fire', 0, 2), unit(3, 'water', 0, 12)]), 3, 'never an ally')
  assert.equal(pick([unit(2, 'water', 0, 14, true, 'player'), unit(3, 'water', 0, 5)]), 3, 'the player is one of three')
  const busy = new Map([[2, [{ id: 7, x: 0, z: 0 }, { id: 8, x: 0, z: 0 }, { id: 9, x: 0, z: 0 }]]])
  assert.equal(pick([unit(2, 'water', 0, 6), unit(3, 'water', 4, 6)], busy), 3, 'a crowded one is left to the others')
  // nobody told to hold the ring runs from it
  assert.equal(retreatDecision({ hpFrac: 0.05, defending: true, nearestEnemy: 2, cooling: false, seed: 1 }).retreat, false)
  back()
}
for (const [k, v] of Object.entries({ engageRange: 11, leashRange: 13, wPlayer: 0.3 })) assert.equal((BRAIN as unknown as Record<string, number>)[k], v, `${k} is put back`)

// distance between two exchanges
assert.equal(stepOut(1.2, 1, true), 0, 'not in the middle of a blow')
assert.equal(stepOut(1.2, 0.1, false), 0, 'not when the next one is due')
assert.equal(stepOut(SPACING.near, 1, false), 0, 'not from outside reach')
assert.equal(stepOut(1.2, 1, false), SPACING.step)
assert.ok(stepOut(SPACING.near - 0.2, 1, false) < SPACING.step / 2, 'eases out at the edge')

for (const n of SIZES) for (const side of ['mine', 'theirs'] as const) for (let i = 0; i < n; i++) {
  const m = markOf(side, n, i, DUEL.start)
  assert.equal(stepIn(Math.hypot(m.x - DUEL.centre.x, m.z - DUEL.centre.z), DUEL.ring), 0, 'free where they start')
}
assert.ok(stepIn(DUEL.ring, DUEL.ring) === 5 && stepIn(DUEL.ring - 3, DUEL.ring) < 2, 'the edge brings them back')
assert.equal(restAfter(0, 0.3, 1), 0, 'the next blow of a chain comes at once')
assert.equal(restAfter(2, 1.98, 1), 0, 'once, not every frame')
assert.ok(restAfter(0, 1.1, 0) === SPACING.rest && restAfter(0, 1.1, 1) === SPACING.rest + SPACING.more)

// the end: a whole side down, never one of it
assert.equal(verdict([down, up()], [up(), up()], 60), null, 'the player down, an ally up')
assert.equal(verdict([up(), down], [down, up(1)], 60), null)
assert.equal(verdict([down, down, down], [up(5), down, down], 60), 'lose')
assert.equal(verdict([down, down, up(1)], [down, down, down], 60), 'win')
assert.equal(verdict([down, down], [down, down], 60), 'lose', 'both at once is no win')
assert.equal(verdict([up(90), down], [up(40), up(40)], 0), 'win', 'time: more health left')
assert.equal(verdict([up(50), down], [up(50), down], 0), 'lose')
assert.equal(standing([up(), down, up()]), 2)
assert.equal(shareOf({ hp: 50, maxHp: 100, alive: false }), 0)
assert.equal(shareOf({ hp: 150, maxHp: 100, alive: true }), 1)
assert.deepEqual([clock(TEAM.time), clock(9.2), clock(-1)], ['3:00', '0:10', '0:00'])

// words
assert.equal(new Set(Object.values(NAMES).flat()).size, 12, 'twelve names')
assert.match(endText(2, true, 1, false).body, /^All two rivals are down\. 1 of 2 of yours still stands\.$/)
assert.match(endText(3, false, 2, false).body, /^2 of their 3 still stand\.$/)
assert.match(endText(3, true, 2, true).body, /^Time ran out, and your side/)

// the rings: whole for one side, in pieces for the other (told apart without the colour)
const whole = ring(1).getIndex()!.count
const broken = ring(4).getIndex()!.count
assert.equal(whole, broken)
const xs = ring(4).getAttribute('position')
let widest = 0
for (let i = 0; i + 2 < xs.count; i += 2) widest = Math.max(widest, Math.hypot(xs.getX(i) - xs.getX(i + 2), xs.getZ(i) - xs.getZ(i + 2)))
assert.ok(widest > 0.25, 'gaps')

console.log('arena-team-modes ok')
