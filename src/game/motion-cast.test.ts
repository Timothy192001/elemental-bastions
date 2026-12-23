// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-cast.test.ts
import assert from 'node:assert/strict'
import { BEND_FOLLOW } from './bending-follow.ts'
import { BEND_MOVES, markFrame, type BendMoveId } from './bending-moves.ts'
import { planBook } from './bending.ts'
import { libraryMode, pickCharacter, pickOutfit, wornName } from './motion-cast.ts'
import { timeFollows, type PlanClip } from './motion-plans.ts'
import { EXTRAS, type Bend } from './motion-roles.ts'

// ---- who wears what
{
  const c = (id: string, bends: Bend[] = [], state = 'waiting') => ({ id, bends, state })
  const v68 = c('v68', ['earth', 'stone', 'water', 'ice'])
  const all = [v68, c('fire', ['fire']), c('water', ['water']), c('earth', ['earth']), c('monk')]
  // Trial 2's player: V68 whenever it is there, whichever side
  assert.equal(pickCharacter(all, 'earth', 'player'), 'v68')
  assert.equal(pickCharacter(all, 'water', 'player'), 'v68')
  // everyone else: their element's own, never V68
  assert.equal(pickCharacter(all, 'water', 'foe', 'v68'), 'water')
  assert.equal(pickCharacter(all, 'fire', 'foe'), 'fire')
  assert.equal(pickCharacter(all, 'air', 'foe'), null, 'the game has its own captain for air')
  assert.equal(pickCharacter([v68], 'water', 'foe', 'v68'), null)
  assert.equal(pickCharacter([v68], 'earth', 'foe'), null)
  // the bending library's five: V68 is its stone bender. In Trial 2 it is earth, on either side of the fight
  const five = [c('air', ['air']), c('earth', ['earth']), c('fire', ['fire']), c('stone', ['stone']), c('water', ['water'])]
  assert.deepEqual([pickCharacter(five, 'earth', 'player'), pickCharacter(five, 'water', 'foe', 'stone')], ['stone', 'water'])
  assert.deepEqual([pickCharacter(five, 'water', 'player'), pickCharacter(five, 'earth', 'foe', 'water')], ['water', 'stone'])
  assert.equal(pickCharacter(five, 'earth', 'foe', 'stone'), 'earth', 'stone against stone: two different people')
  // the Trial's people keep their outfits until a character has clothes of its own; V68 stays in Trial 2
  const suits = five.map((x) => ({ ...x, plain: x.id !== 'stone' }))
  for (const el of ['earth', 'water', 'fire', 'air'] as const) assert.equal(pickCharacter(suits, el, 'trial'), null, el)
  assert.equal(pickCharacter([...suits.filter((x) => x.id !== 'fire'), c('fire', ['fire'])], 'fire', 'trial'), 'fire')
  assert.equal(pickCharacter(all, 'earth', 'trial'), 'earth')
  assert.equal(pickCharacter([v68], 'earth', 'trial'), null)
  // the character designer's outfits: nobody wears one by chance, and each element finds its own
  const dressed = [...five, { ...c('fire-samurai', ['fire']), tier: 'samurai' }, { ...c('stone-samurai', ['stone']), tier: 'samurai' }, { ...c('earth-samurai', ['earth']), tier: 'samurai' }]
  for (const el of ['earth', 'water', 'fire', 'air'] as const) for (const who of ['player', 'foe', 'trial'] as const) assert.equal(pickCharacter(dressed, el, who), pickCharacter(five, el, who))
  assert.deepEqual([pickOutfit(dressed, 'fire', 'samurai', 'trial'), pickOutfit(dressed, 'fire', 'battlegear', 'trial'), pickOutfit(dressed, 'water', 'samurai', 'player')], ['fire-samurai', null, null])
  assert.deepEqual([pickOutfit(dressed, 'earth', 'samurai', 'player'), pickOutfit(dressed, 'earth', 'samurai', 'trial')], ['stone-samurai', 'earth-samurai'])
  // never the same one twice
  assert.equal(pickCharacter([c('water', ['water'])], 'water', 'foe', 'water'), null)
  // no V68: the player's element, then one for whoever wants it
  assert.equal(pickCharacter(all.slice(1), 'earth', 'player'), 'earth')
  assert.equal(pickCharacter([c('monk')], 'earth', 'player'), 'monk')
  assert.equal(pickCharacter([c('fire', ['fire'])], 'earth', 'player'), null)
  // a broken file is passed over
  assert.equal(pickCharacter([c('v68', [], 'bad'), c('earth', ['earth'])], 'earth', 'player'), 'earth')
  // the specialist before the one that does everything
  assert.equal(pickCharacter([c('sage', ['earth', 'water', 'fire', 'air']), c('fire', ['fire'])], 'fire', 'foe'), 'fire')
  assert.equal(pickCharacter([], 'earth', 'player'), null)
}

// ---- what the setup calls them: the hooded stone bender of the bending library is V68
{
  const list = [
    { id: 'stone', name: 'Stone', bends: ['stone' as const], state: 'waiting' },
    { id: 'water', name: 'Water', bends: ['water' as const], state: 'waiting' },
  ]
  assert.equal(wornName(list, 'earth'), 'V68')
  assert.equal(wornName(list, 'water'), 'Water')
  assert.equal(wornName([...list, { id: 'v68', name: 'My V68', bends: [], state: 'ready' }], 'water'), 'V68')
  assert.equal(wornName([], 'earth'), null)
}

// ---- where the library moves the bodies
{
  assert.ok(libraryMode('trial2', false) && libraryMode('trial2', true) && libraryMode('trial', true))
  for (const m of ['duel', 'siege', 'conquest', 'stand', 'assault', 'depth']) {
    // character-forge's fighters are worn in every mode; without the export the samurai keep their own moves
    assert.ok(libraryMode(m, true), m)
    assert.ok(!libraryMode(m, false), m)
  }
  assert.ok(!libraryMode('trial', false))
}

// ---- the follow-ups keep time with the clip that is shown
{
  const book = planBook()
  const clip = (role: PlanClip['role'], at: number): PlanClip => ({ name: role!, role, seconds: 1.4, fx: [{ t: at, name: 'blow' }], cancel: null, combo: null, stamina: null, cooldown: null })
  const timed = timeFollows(book, (role) => clip(role, 0.5))
  for (const id of Object.keys(BEND_MOVES) as BendMoveId[]) {
    const f = BEND_FOLLOW[id]
    if (!f || f.role in EXTRAS) {
      // (a clip beside the 100 has no stand-in: its plan is known by heart)
      assert.equal(timed[id], book[id], id)
      continue
    }
    const next = timed[id].next!
    assert.equal(next.clip, f.role, id)
    assert.equal(markFrame(next, f.main), 16, `${id}: half a second in`)
    assert.ok(next.cancel <= next.frames && next.aim <= next.frames, id)
  }
  // what an export has timed itself stays as it is
  const own = { ...book, splitstone: { ...book.splitstone, next: { ...book.splitstone.next!, clip: 'Earth_Fissure_v02' } } }
  assert.equal(timeFollows(own, (role) => clip(role, 0.5)).splitstone, own.splitstone)
}

console.log('motion cast: ok')
