// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/audio/siege-audio.test.ts
import assert from 'node:assert/strict'
import { COMBAT_SOUNDS, isCombatSound } from '../../../audio/combat-sounds.ts'
import { SIEGE_SFX } from '../../../game/siege-sfx.ts'
import { SOUND_FILES } from '../../../game/sound-files.ts'
import { barkSound } from '../../../game/voice-lines.ts'
import { FACTION_IDS } from '../../core/index.ts'
import {
  BREACH_CALLS, CALLOUTS, CALL_RULES, COMMANDERS, HEARD, LIMITS, MOMENTS, ORDER_CALLS, SiegeAudio, VoiceRoom, costOf, siegeMood,
  type Callout, type HeardFrom, type SiegeAudioOptions, type SiegeBus, type SiegeHeard, type SiegeMoment, type SiegeOrder, type SiegeSide,
} from './index.ts'

interface Heard { what: string; x?: number; z?: number }

function rig(o: Partial<SiegeAudioOptions> = {}) {
  const log: Heard[] = []
  const calls: Callout[] = []
  const note = (what: string, at?: { x: number; z: number }): void => void log.push({ what, x: at?.x, z: at?.z })
  const audio: SiegeBus = {
    siege: (cue, _size, at) => note(`siege:${cue}`, at),
    element: (cue, _size, at) => note(`el:${cue}`, at),
    event: (kind, at) => note(`event:${kind}`, at),
    grunt: (kind, _w, _who, at) => { note(`grunt:${kind}`, at); return true },
    bark: (line) => { note(`bark:${line}`); return true },
    duck: () => note('duck'),
  }
  const s = new SiegeAudio({ audio, side: 'attacker', attackers: 'flame', defenders: 'tide', onCallout: (c) => calls.push(c), ...o })
  const run = (seconds: number): void => { for (let i = 0; i < Math.round(seconds * 20); i++) s.step(0.05, { x: 0, z: 0 }) }
  const has = (what: string): boolean => log.some((h) => h.what === what)
  return { s, log, calls, run, has }
}

// every moment sounds, for every faction, and each sound it names exists in the game
for (const m of Object.keys(MOMENTS) as SiegeMoment[]) {
  const r = MOMENTS[m]
  for (const f of FACTION_IDS) {
    const list = [...(r.by?.[f] ?? []), ...r.sounds]
    assert(list.length > 0, `${m} is silent for ${f}`)
    for (const s of list) {
      if (s.play === 'siege') assert(SIEGE_SFX[s.cue], `${m}: ${s.cue}`)
      if (s.play === 'pack') assert(isCombatSound(s.id) && COMBAT_SOUNDS[s.id], `${m}: ${s.id}`)
      const [voices, seconds] = costOf(s)
      assert(voices > 0 && seconds > 0 && voices <= LIMITS.room[r.rank], `${m}: a sound that never has room`)
    }
    const { s, log } = rig()
    s.moment(m, { x: 5, z: 5 }, f)
    assert(log.some((h) => h.what !== 'duck'), `${m} was not heard`)
  }
  // what matters most opens with one voice, so it always gets in
  if (r.rank === 3) assert.equal(costOf(r.sounds[0])[0], 1, `${m} opens with a big sound`)
}
for (const from of Object.keys(HEARD) as HeardFrom[]) {
  for (const [m] of Object.values(HEARD[from])) assert(MOMENTS[m], `${from}: ${m}`)
}

// the modules' events, as they send them
const heard = (from: HeardFrom, e: SiegeHeard | string, o: Partial<SiegeAudioOptions> = {}): string[] => {
  const { s, log } = rig({ where: () => ({ x: 3, z: 4 }), ...o })
  s.hear(from, e)
  return log.filter((h) => h.what !== 'duck').map((h) => h.what)
}
assert.deepEqual(heard('siege', { type: 'phase', to: 'stage1_outer_siege' }), ['event:drums'])
assert.deepEqual(heard('siege', { type: 'phase', to: 'results' }), [])
assert.deepEqual(heard('siege', { type: 'volley', lane: 'left', turret: 1, squad: 'a' }), ['el:water-jet'], "the defenders' own turrets")
assert.deepEqual(heard('turrets', { type: 'fired', kind: 'stone', turret: 't1' }), ['el:earth-slab'])
assert.deepEqual(heard('turrets', { type: 'hit', kind: 'gale', squad: 'a', shieldLost: 0, shieldBroken: false }), [])
assert.deepEqual(heard('turrets', { type: 'hit', kind: 'gale', squad: 'a', shieldLost: 5, shieldBroken: true }), ['el:guard-break'])
assert.deepEqual(heard('counter-fire', { type: 'hit', faction: 'flame', turret: 't1' }), ['el:hit-heavy'])
assert.deepEqual(heard('siege', { type: 'shield-down', squad: 'a', broken: false }), [])
assert.deepEqual(heard('walls', { type: 'state', id: 'w', to: 'burning' }), ['siege:burn'])
assert(heard('walls', { type: 'breach', id: 'w' }).includes('siege:collapse'))
const gate = heard('walls', { type: 'breach', id: 'g' }, { where: () => ({ x: 0, z: 5, gate: true }) })
assert(gate.includes('siege:splinter') && !gate.includes('siege:collapse'), 'a gate splinters')
assert.deepEqual(heard('tide', 'shatter'), ['el:ice-shatter'])
assert.deepEqual(heard('stone', { type: 'slam', x: 1, z: 1 }), ['el:slam-quake'])
assert.deepEqual(heard('walls', { type: 'toString' }), [], 'an unknown event is silent')
for (const [side, sound] of [['attacker', 'event:cheer'], ['defender', 'event:groan']] as const) {
  assert.equal(heard('siege', { type: 'result', result: { winner: 'attacker' } }, { side })[0], sound)
}

// the names a turret and a wall are asked for by
{
  const asked: string[] = []
  const where = (kind: string, id: string) => { asked.push(`${kind} ${id}`); return null }
  const { s } = rig({ where })
  s.hear('siege', { type: 'turret-down', lane: 'left', turret: 2 })
  s.hear('counter-fire', { type: 'turret-down', turret: 'north' })
  s.hear('siege', { type: 'breach', lane: 'middle' })
  s.hear('walls', { type: 'state', id: 'front-1', to: 'cracked' })
  assert.deepEqual(asked, ['turret left:2', 'turret north', 'wall middle', 'wall front-1'])
}

// one crash for one breach, however many modules tell of it; another later is heard again
{
  const { s, log, run } = rig()
  s.hear('stone', { type: 'shatter', x: 2, z: 2 })
  s.hear('walls', { type: 'breach', id: 'w' }, { x: 2, z: 2, gate: true })
  s.hear('siege', { type: 'breach', lane: 'left' })
  assert.equal(log.filter((h) => h.what === 'duck').length, 1)
  run(6)
  s.moment('breach')
  assert.equal(log.filter((h) => h.what === 'duck').length, 2)
}

// far off: a turret's shot is not heard, a breach is brought near in its own direction
{
  const { s, log } = rig()
  s.moment('turretFire', { x: 300, z: 0 })
  assert.equal(log.length, 0)
  s.moment('breach', { x: 0, y: 40, z: -300 })
  assert.equal(log[0].z, -LIMITS.near)
  assert(Math.abs(log[0].x!) < 1e-9)
}

// voice limits: a storm of shots stays within its room, and a breach in the middle of it is still heard
{
  const { s, log } = rig()
  let most = 0
  for (let i = 0; i < 400; i++) {
    s.step(0.05, { x: 0, z: 0 })
    for (const f of FACTION_IDS) {
      s.moment('turretFire', { x: 4, z: i % 9 }, f)
      s.moment('turretImpact', { x: 4, z: i % 9 }, f)
      s.moment('wallBurn', { x: 1, z: 1 })
      s.moment('wallCrack', { x: 1, z: 1 })
    }
    most = Math.max(most, s.live())
    if (i % 100 === 99) {
      log.length = 0
      s.moment('breach', { x: 1, z: 1 })
      assert(log.some((h) => h.what === 'el:earth-shatter'), 'the breach was lost in the noise')
      assert(log.some((h) => h.what === 'siege:collapse'), 'the wall fell without its rumble')
      assert(s.live() <= LIMITS.sure)
    }
  }
  assert(most > 6 && most <= LIMITS.room[3], `${most} voices`)
}
{
  const r = new VoiceRoom()
  assert(r.take(6, 1, 0, 0) && !r.take(1, 1, 0, 0) && r.take(1, 1, 1, 0))
  assert.equal(r.live(0.5), 7)
  assert.equal(r.live(1), 0)
}

// callouts: every one speaks a recording that exists, and only words from it open the caption
const barks = [
  ...Object.values(CALLOUTS).flatMap((c) => [c.attacker, c.defender]), ...Object.values(ORDER_CALLS),
].filter((b) => b !== undefined)
for (const b of barks) {
  for (const side of ['attacker', 'defender'] as const) {
    const v = barkSound(b.voice, COMMANDERS[side])
    if (!v) throw new Error(`${b.voice} has no recording`)
    assert(v.key in SOUND_FILES, b.voice)
    assert.equal(v.key === `say-${b.voice}`, b.say !== '', `${b.voice}: spoken words`)
  }
  assert(b.more.length > 0)
}
const texts = [...barks.flatMap((b) => b.more.map((m) => `${b.say} ${m}`)), ...Object.values(BREACH_CALLS).flatMap((c) => Object.values(c.by).map((m) => `${c.say} ${m}`))]
for (const text of texts) assert(text.length <= 70, `too long for a phone: ${text}`)
// the same recorded wording for one side, always (tools/sfx/make-orders.py: the third voice says these)
assert.equal(barkSound('fallBack', COMMANDERS.attacker)!.pick, 0)
assert.equal(barkSound('fallBack', COMMANDERS.defender)!.pick, 2)

for (const side of ['attacker', 'defender'] as SiegeSide[]) {
  const { s, calls, run, has } = rig({ side })
  s.moment('stage1')
  run(0.1)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].speaker, side === 'attacker' ? 'Flame Commander' : 'Tide Commander')
  assert(has(`bark:${side === 'attacker' ? 'forward' : 'holdLine'}`))
}
// one at a time; a breach cuts in; what waited too long is dropped
{
  const { s, calls, run } = rig()
  s.moment('atWall')
  run(0.1)
  s.moment('turretDown', { x: 1, z: 1 })
  run(0.3)
  assert.equal(calls.length, 1, 'it waits')
  s.moment('breach')
  run(1)
  assert.equal(calls.length, 2)
  assert(calls[1].text.startsWith("It's open! Go!") && calls[1].text.includes('smoke'))
  s.moment('turretDown', { x: 1, z: 1 })
  run(CALL_RULES.wait + 1)
  assert.equal(calls.length, 2, 'old news')
}
// the same callout keeps its gap, then says its other line
{
  const { s, calls, run } = rig()
  s.moment('wallCrack')
  run(5)
  s.moment('wallCrack')
  run(12)
  assert.equal(calls.length, 1)
  s.moment('wallCrack')
  run(1)
  assert.equal(calls.length, 2)
  assert(calls[0].text !== calls[1].text)
}
// orders are answered; the march is called once for the order and its setting off
for (const o of Object.keys(ORDER_CALLS) as SiegeOrder[]) {
  const { s, calls, run } = rig()
  s.order(o)
  run(4)
  if (o === 'shield-march') s.hear('commands', { type: 'march' })
  run(4)
  assert.equal(calls.length, 1, o)
}
// chatter off: captions without voices
{
  const { s, calls, run, log } = rig({ speaks: () => false })
  s.moment('won')
  run(0.1)
  assert.equal(calls.length, 1)
  assert(!log.some((h) => h.what.startsWith('bark')))
}

// music
assert.deepEqual(siegeMood({ phase: 'stage1_outer_siege', fight: 0 }), { tension: 0.45, state: 'march' })
assert.deepEqual(siegeMood({ phase: 'stage2_inner_citadel', fight: 5 }), { tension: 1, state: 'walls' })
assert.equal(siegeMood({ phase: 'stage2_inner_citadel', fight: 1, losing: true }).state, 'losing')
assert.equal(siegeMood({ phase: 'results', fight: Number.NaN }).state, 'even')

console.log('siege-audio.test.ts: ok')
