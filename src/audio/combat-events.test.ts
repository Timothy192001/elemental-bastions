import assert from 'node:assert/strict'
import { BLOCK_SOUND, BOOST_SOUND, BREAK_SOUND, CUE_BED, FINISH_SOUND, FLIP_SOUND, PARRY_SOUND, STEP_SOUND, WITH_SOUND, packSound, withPack } from './combat-events.ts'
import { COMBAT_SOUND_IDS, isCombatSound, type CombatSound } from './combat-sounds.ts'
import { bendCues } from '../game/bending-sfx.ts'
import { BEND_ORDER, type BendMoveId } from '../game/bending-moves.ts'
import { SIGNATURE_IDS } from '../game/bending-signature-moves.ts'
import { FIRE_AIR_MOVES } from '../game/bending-fireair-moves.ts'
import { newBendFighter, stepFighter } from '../game/bending-fight.ts'
import { press } from '../game/bending.ts'
import { groundPound, newBendWorld, stepBendWorld, type BendFx } from '../game/bending-world.ts'

// play every move of all four elements at a foe 4 m ahead and listen
const OF = { earth: /^earth/, water: /^water|^ice/, fire: /^fire|^lightning|^thunder/, air: /^air/ }
const used = new Set<string>()
const heard = new Map<string, Set<string>>()
const listen = (id: string, fx: BendFx[]): void => {
  const got = heard.get(id) ?? new Set<string>()
  heard.set(id, got)
  for (const e of fx) {
    const plain = bendCues(e)
    const cues = withPack(e, plain)
    assert.ok(cues.length <= 3, `${id}: ${e.type} is at most three sounds`)
    assert.ok(cues.length >= Math.min(1, plain.length), `${id}: ${e.type} loses no sound`)
    assert.ok(cues.filter((q) => isCombatSound(q.cue)).length <= 1, `${id}: ${e.type} has one of the pack's sounds`)
    const own = cues.find((q) => isCombatSound(q.cue))?.cue
    // each element sounds of itself, and lightning is not ice
    if (own && own !== 'ground-pound') assert.ok(OF[e.el].test(own), `${id}: ${e.type} of ${e.el} is not ${own}`)
    if (own && e.el === 'fire') assert.ok(!cues.some((q) => q.cue === 'crack'), `${id}: lightning is not ice`)
    for (const q of cues) {
      assert.ok(q.size > 0 && q.size <= 1.5, `${id}: ${e.type} ${q.cue} has a sane size`)
      got.add(q.cue)
      used.add(q.cue)
    }
  }
}
for (const id of [...BEND_ORDER, ...(Object.keys(FIRE_AIR_MOVES) as BendMoveId[]), ...SIGNATURE_IDS]) {
  const w = newBendWorld(5)
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = 4
  press(a.state, id)
  for (let t = 0; t < 4; t += 1 / 60) {
    stepFighter(w, a, 1 / 60, { grounded: true, stun: 0, live: true }, 0, [a.body, b.body])
    stepBendWorld(w, 1 / 60, [a.body, b.body])
    listen(id, w.fx)
    w.fx.length = w.hits.length = 0
  }
}
const has = (id: BendMoveId, s: CombatSound): void => assert.ok(heard.get(id)!.has(s), `${id} has ${s}: ${[...heard.get(id)!].join(' ')}`)
has('stone-wall', 'earth-pillar')
has('mountain-spikes', 'earth-spikes')
has('slab-shot', 'earth-slab')
has('water-jet', 'water-jet')
has('tidal-rush', 'water-wave')
has('ice-wall', 'ice-freeze')
has('fire-ball', 'fire-burst')
has('fire-arc', 'fire-crescent')
for (const id of ['fire-lightning', 'fire-static', 'fire-chain'] as const) has(id, 'lightning-crack')
has('fire-thunder', 'thunderbolt')
has('air-blade', 'air-blade')
has('air-cyclone', 'air-cyclone')
has('air-hurricane', 'air-cyclone')
has('air-updraft', 'air-updraft')
// every move but the plain dodge and the bare kick has a sound of the pack's
for (const [id, got] of heard) if (id !== 'dodge' && id !== 'stone-kick') assert.ok([...got].some(isCombatSound), `${id} has one of the pack's`)
// the ground pound of every element is the same great boom, once
for (const el of ['earth', 'water', 'fire', 'air'] as const) {
  const w = newBendWorld(1)
  const a = newBendFighter(1, 0)
  a.body.el = el
  groundPound(w, a.body, [a.body])
  const booms = w.fx.map(packSound).filter((q) => q?.cue === 'ground-pound')
  assert.ok(booms.length >= 1, `${el} booms`)
  listen('pound', w.fx)
}

// every sound of the pack has a place in the game
for (const s of Object.values(CUE_BED)) used.add(s)
for (const table of [BLOCK_SOUND, PARRY_SOUND, BREAK_SOUND, BOOST_SOUND, FLIP_SOUND, FINISH_SOUND]) {
  assert.equal(new Set(Object.values(table)).size, 4, 'each element has its own')
  for (const s of Object.values(table)) used.add(s)
}
for (const [s, more] of Object.entries(WITH_SOUND)) {
  assert.ok(used.has(s) && !(more.id in WITH_SOUND))
  // it belongs to the blow, or is far enough behind it to be an answer
  assert.ok(more.delay <= 0.1 || more.delay >= 0.4, `${more.id} is not a stumble`)
  used.add(more.id)
}
assert.equal(new Set(Object.values(STEP_SOUND)).size, 6, 'every ground has its own step')
for (const s of Object.values(STEP_SOUND)) used.add(s)
// (played by name in audio.ts and kit-run.ts)
for (const s of ['punch-swish', 'kick-swish', 'hit-thud', 'hit-heavy', 'deflect-clang', 'flip-whip', 'guard-break', 'jump-off', 'land-soft', 'land-heavy', 'hit-bass']) used.add(s)
for (const id of COMBAT_SOUND_IDS) assert.ok(used.has(id), `${id} is heard somewhere`)

console.log('combat events ok')
