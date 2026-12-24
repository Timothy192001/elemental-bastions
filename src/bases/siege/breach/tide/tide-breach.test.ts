import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../../core/index.ts'
import {
  BREACH_DENY_TEXT, TIDE_BREACH, TIDE_BREACH_COOLDOWN, makeBreachLook, makeTideBreach, releaseTideBreach, startTideBreach,
  stepTideBreach, tideBreachDenies, tideBreachLook, tideBreachReady,
  type BreachEvent, type BreachWielder, type TideBreach, type TideBreachHost,
} from './index.ts'

/** A front wall part 10 m long at z 40-43, out toward +z. `k` is what the walls make of a blow (element, resistance). */
function field(k = 1, hp = 2000) {
  const wall = { id: 'w', box: { minX: -5, maxX: 5, minZ: 40, maxZ: 43 }, outX: 0, outZ: 1, maxHp: 2000, hp }
  const blows: { damage: number; element: string | null }[] = []
  const host: TideBreachHost = {
    wall: (id) => (id === 'w' ? wall : null),
    hit(id, damage, element) {
      assert.equal(id, 'w')
      assert.ok(damage > 0 && Number.isFinite(damage))
      blows.push({ damage, element })
      wall.hp = Math.max(0, wall.hp - damage * k)
    },
  }
  return { wall, host, blows }
}
const tide = (o: Partial<BreachWielder> = {}): BreachWielder => ({ faction: 'tide', x: 0, z: 50, stamina: 100, able: true, ...o })

function run(b: TideBreach, seconds: number, who: BreachWielder, host: TideBreachHost, dt = 1 / 60): BreachEvent[] {
  const all: BreachEvent[] = []
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    stepTideBreach(b, dt, who, host)
    all.push(...b.events)
  }
  return all
}
const whole: BreachEvent[] = ['surge', 'freeze', 'crack', 'crack', 'crack', 'shatter', 'opened']
const total = TIDE_BREACH.surge.time + TIDE_BREACH.freeze.time + TIDE_BREACH.shatter.time

// Both phases, in order, and the wall is open: at any frame rate, whatever the walls make of a blow, from any health.
for (const dt of [1 / 120, 1 / 60, 1 / 30, 0.25, 10])
  for (const k of [0.05, 0.7, 1, 1.35, 1.9])
    for (const hp of [2000, 700, 60, 1]) {
      const { wall, host } = field(k, hp)
      const b = makeTideBreach()
      assert.equal(startTideBreach(b, tide(), host, 'w'), null)
      const seen = run(b, Math.max(dt, total + 0.5), tide(), host, dt)
      assert.deepEqual(seen, whole, `dt ${dt} k ${k} hp ${hp}: ${seen.join()}`)
      assert.equal(wall.hp, 0)
      if (dt < 1) assert.equal(b.phase, 'idle')
    }

// The surge weakens the wall but leaves it standing; the ice comes after, as Tide's own element.
{
  const { wall, host, blows } = field()
  const b = makeTideBreach()
  startTideBreach(b, tide(), host, 'w')
  run(b, TIDE_BREACH.surge.time - 0.1, tide(), host)
  assert.equal(b.phase, 'surge')
  assert.ok(blows.every((h) => h.element === null))
  run(b, 0.2, tide(), host)
  assert.equal(b.phase, 'freeze')
  assert.ok(Math.abs(wall.hp - 2000 * (1 - TIDE_BREACH.surge.damage)) < 1, `${wall.hp}`)
  run(b, TIDE_BREACH.freeze.time - 0.2, tide(), host)
  assert.equal(b.phase, 'freeze')
  assert.ok(wall.hp > 0)
  run(b, 0.2, tide(), host)
  assert.equal(b.phase, 'shatter')
  assert.equal(wall.hp, 0)
  assert.equal(blows.filter((h) => h.element === 'tide').length, TIDE_BREACH.freeze.bites)
}

// Requirements. A refusal starts nothing.
{
  const { wall, host } = field()
  const b = makeTideBreach()
  const denied = (who: BreachWielder, id = 'w') => {
    const no = startTideBreach(b, who, host, id)
    assert.equal(b.phase, 'idle')
    assert.equal(b.cooldownLeft, 0)
    if (no) assert.ok(BREACH_DENY_TEXT[no].length > 0)
    return no
  }
  for (const faction of FACTION_IDS) if (faction !== 'tide') assert.equal(denied(tide({ faction })), 'faction')
  assert.equal(denied(tide({ able: false })), 'unable')
  assert.equal(denied(tide(), 'nowhere'), 'no-wall')
  assert.equal(denied(tide({ z: 38 })), 'inside')
  assert.equal(denied(tide({ z: 43 + TIDE_BREACH.range + 0.1 })), 'range')
  assert.equal(denied(tide({ stamina: TIDE_BREACH.stamina - 1 })), 'stamina')
  wall.hp = 0
  assert.equal(denied(tide()), 'no-wall')
  wall.hp = 2000
  assert.equal(tideBreachDenies(b, tide({ z: 43 + TIDE_BREACH.range, stamina: TIDE_BREACH.stamina }), wall), null)
}

// The cooldown runs from the cast; it says once when it is over.
{
  const { wall, host } = field()
  const b = makeTideBreach()
  startTideBreach(b, tide(), host, 'w')
  assert.equal(tideBreachDenies(b, tide(), wall), 'busy')
  assert.equal(tideBreachReady(b), 0)
  run(b, total + 1, tide(), host)
  wall.hp = 2000
  assert.equal(tideBreachDenies(b, tide(), wall), 'cooldown')
  const rest = run(b, TIDE_BREACH_COOLDOWN, tide(), host)
  assert.deepEqual(rest, ['ready'])
  assert.equal(tideBreachReady(b), 1)
  assert.equal(startTideBreach(b, tide(), host, 'w'), null)
}

// The surge can be broken: a flinch is not enough; a stun, walking off, slipping inside or letting go is.
{
  const cast = () => {
    const f = field()
    const b = makeTideBreach()
    startTideBreach(b, tide(), f.host, 'w')
    run(b, 1, tide(), f.host)
    return { ...f, b }
  }
  const flinch = cast()
  assert.deepEqual(run(flinch.b, 0.3, tide({ able: false }), flinch.host), [])
  assert.deepEqual(run(flinch.b, 4, tide(), flinch.host), whole.slice(1))

  for (const who of [tide({ able: false }), tide({ z: 43 + TIDE_BREACH.leash + 1 }), tide({ z: 38 })]) {
    const { b, host, wall } = cast()
    assert.deepEqual(run(b, 5, who, host), ['broken'])
    assert.ok(wall.hp > 0 && wall.hp < 2000, 'the harm done stays')
    assert.ok(b.cooldownLeft > 0 && b.cooldownLeft <= TIDE_BREACH_COOLDOWN * TIDE_BREACH.brokenCooldown)
  }
  const let_go = cast()
  assert.equal(releaseTideBreach(let_go.b), true)
  assert.deepEqual(run(let_go.b, 1, tide(), let_go.host), ['broken'])

  // Once the ice has started the wielder no longer matters.
  const ice = cast()
  run(ice.b, 2.1, tide(), ice.host)
  assert.equal(ice.b.phase, 'freeze')
  assert.equal(releaseTideBreach(ice.b), false)
  assert.ok(run(ice.b, 2, tide({ able: false, z: 500 }), ice.host).includes('opened'))
}

// A wall that falls to someone else ends it; a wall nothing gets through is reported as held.
{
  const { wall, host } = field()
  const b = makeTideBreach()
  startTideBreach(b, tide(), host, 'w')
  run(b, 1, tide(), host)
  wall.hp = 0
  assert.deepEqual(run(b, 1, tide(), host), ['too-late'])
  assert.equal(b.phase, 'idle')

  const hard = field(0)
  const h = makeTideBreach()
  startTideBreach(h, tide(), hard.host, 'w')
  const seen = run(h, total + 0.5, tide(), hard.host)
  assert.ok(seen.includes('held') && !seen.includes('opened'))
}

// The look stays 0-1, builds up in order and is gone afterwards. A bad dt does nothing.
{
  const { host } = field()
  const b = makeTideBreach()
  const look = makeBreachLook()
  startTideBreach(b, tide(), host, 'w')
  stepTideBreach(b, NaN, tide(), host)
  assert.equal(b.t, 0)
  let soak = 0
  let cracks = 0
  for (let i = 0; i < 60 * (total + 0.5); i++) {
    stepTideBreach(b, 1 / 60, tide(), host)
    assert.equal(tideBreachLook(b, look), look)
    for (const [key, v] of Object.entries(look)) assert.ok(v >= 0 && v <= 1, `${key} ${v}`)
    if (b.phase === 'surge') assert.equal(look.ice, 0)
    if (b.phase !== 'idle') {
      assert.ok(look.soak >= soak && look.cracks >= cracks)
      soak = look.soak
      cracks = look.cracks
    }
  }
  assert.deepEqual(look, makeBreachLook())
}

console.log('tide-breach: ok')
