import assert from 'node:assert/strict'
import { ART_CLIP, BEND_CLIP, CAST, KATA_HIT, KIT_CLIP, SIG_CLIP, LEG_CLIPS, bendClip, castOnTheMove, castPace, kitClip, rootTime, ROOT_CAST } from './move-anim.ts'

const ELS = ['fire', 'water', 'earth', 'air'] as const

// every clip a move can play has a hit time
for (const el of ELS) {
  for (const c of Object.values(BEND_CLIP[el])) assert.ok(KATA_HIT[c] > 0, c)
  for (const c of Object.values(KIT_CLIP[el])) if (c) assert.ok(KATA_HIT[c] > 0, c)
}

for (const c of [...Object.values(SIG_CLIP), ...Object.values(ART_CLIP)]) assert.ok(KATA_HIT[c] > 0, c)
// every element's four bends use at least three different clips (no element is all punches)
for (const el of ELS) assert.ok(new Set(Object.values(BEND_CLIP[el])).size >= 3, el)

// each element's skill moves are its own: no two elements share a wall or a control clip, and no element plays one
// clip for two skill moves
for (const move of ['wall', 'control'] as const) {
  const set = new Set(ELS.map((el) => kitClip(move, el)))
  assert.equal(set.size, 4, move)
}
for (const el of ELS) {
  const mine = Object.values(KIT_CLIP[el]).filter(Boolean)
  assert.equal(new Set(mine).size, mine.length, el)
}
// the Jet Dash and the Scooter keep the body running
assert.equal(kitClip('utility', 'fire'), null)
assert.equal(kitClip('utility', 'air'), null)
assert.equal(bendClip('earth', 'neutral'), 'Kata_StompPunch')

// pace: on time when it can be, never slower than the clip, never past its ceiling
assert.equal(castPace('Kata_Cannon', 0.4), 1)
assert.equal(castPace('Kata_Punch', 0.05), CAST.maxPace)
assert.equal(castPace('Kata_Punch', 1), CAST.minPace)
assert.ok(Math.abs(castPace('Kata_Punch', 0.115) - 2) < 1e-9)
// a skill move is not squeezed into the game's instant cast
assert.equal(castPace('Kata_EarthWall', 0.05), CAST.calmPace)
// Lightning waits for its wind-up (cast lead 0.4): plays near its own speed
assert.ok(castPace('Kata_Lightning', 0.4) <= 1.1)
// unknown clips fall back
assert.equal(castPace('Spell_Simple_Shoot', 0.2), 1)

// arm moves run on, kicks and stomps stop the legs
assert.ok(castOnTheMove('Kata_Punch') && castOnTheMove('Kata_WaterJet') && castOnTheMove('Kata_Lightning'))
assert.ok(!castOnTheMove('Kata_FrontKick') && !castOnTheMove('Kata_AxeKick') && !castOnTheMove('Kata_EarthWall'))
for (const c of LEG_CLIPS) assert.ok(KATA_HIT[c] > 0, c)
// a stomp cast holds its ground to the strike and a little after; an arm move runs on
assert.equal(rootTime('Kata_Punch', 0.1), 0)
for (const c of LEG_CLIPS) {
  const r = rootTime(c, 0.1)
  assert.ok(r > ROOT_CAST.follow && r <= ROOT_CAST.rootMax, `${c} ${r}`)
}

console.log('move-anim ok')
