import assert from 'node:assert/strict'
import { ART_SFX, ELEMENT_SFX, FLIGHT_SFX, landCues, shotSize, type Cue } from './element-sfx.ts'
import { BENDS } from './bend.ts'

const ALL: Cue[] = ['ignite', 'flame', 'fireHit', 'boom', 'sizzle', 'pull', 'splash', 'hiss', 'wave', 'crack', 'shatter', 'groan', 'grind', 'crumble', 'quake', 'blade', 'thump', 'rustle']
const used = new Set<Cue>()
const els = ['fire', 'water', 'earth', 'air'] as const
const dirs = ['neutral', 'forward', 'back', 'air'] as const

// every move of every element makes a sound when cast, and every projectile that can land has a landing
for (const el of els) {
  for (const d of dirs) {
    const s = ELEMENT_SFX[el][d]
    assert.ok(s.cast.length > 0, `${el} ${d} has a cast sound`)
    for (const x of [...s.cast, ...(s.fly ?? []), ...(s.land ?? [])]) {
      used.add(x.cue)
      assert.ok(x.size > 0 && x.size <= 2 && (x.delay ?? 0) >= 0 && (x.delay ?? 0) < 0.5)
    }
    const m = BENDS[el][d]
    if (m.kind === 'projectile' && m.blast > 0) assert.ok((s.land ?? []).length > 0, `${el} ${d} explodes, so it has a landing sound`)
  }
  for (const x of ART_SFX[el]) used.add(x.cue)
}
for (const f of Object.values(FLIGHT_SFX)) for (const x of f.start) used.add(x.cue)
used.add('sizzle') // from landCues
for (const cue of ALL) assert.ok(used.has(cue), `${cue} is used somewhere`)

// the plan's list: meteor booms, ice spear shatters, tidal wave crashes, boulder grinds, wind blade rises
assert.ok(ELEMENT_SFX.fire.air.land!.some((x) => x.cue === 'boom'))
assert.ok(ELEMENT_SFX.water.air.land!.some((x) => x.cue === 'shatter'))
assert.ok(ELEMENT_SFX.water.back.cast.some((x) => x.cue === 'wave'))
assert.ok(ELEMENT_SFX.water.forward.fly!.some((x) => x.cue === 'hiss'))
assert.ok(ELEMENT_SFX.earth.forward.fly!.some((x) => x.cue === 'grind'))
assert.ok(ELEMENT_SFX.air.forward.cast.some((x) => x.cue === 'blade'))

// fire on water sizzles (and its burst is quieter); rock in water also splashes; dry ground is unchanged
const wetFire = landCues('fire', 'neutral', true)
assert.equal(wetFire[0].cue, 'sizzle')
assert.ok(wetFire.find((x) => x.cue === 'fireHit')!.size < ELEMENT_SFX.fire.neutral.land![0].size)
assert.ok(landCues('earth', 'air', true).some((x) => x.cue === 'splash'))
assert.deepEqual(landCues('earth', 'air', false), ELEMENT_SFX.earth.air.land)
assert.deepEqual(landCues('air', 'forward', true), [], 'a wind blade makes no landing sound')

// size: a charged (bigger) shot is bigger in sound, within limits
const base = { radius: 0.5, blast: 2 }
assert.equal(shotSize(0.5, 2, base), 1)
assert.ok(shotSize(0.8, 3, base) > 1 && shotSize(0.8, 3, base) <= 2)
assert.ok(shotSize(0.01, 0.01, base) >= 0.4)
assert.equal(shotSize(0.6, 0, { radius: 0.6, blast: 0 }), 1, 'no blast: radius only')

console.log('element sound tests passed')
