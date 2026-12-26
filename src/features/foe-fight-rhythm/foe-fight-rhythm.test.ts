// Each faction fights in its own time, shows every blow and can be stepped out of; harder foes wait less and hit no harder;
// practice is left alone; nothing stays behind; what a tick costs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/foe-fight-rhythm/foe-fight-rhythm.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import * as YUKA from 'yuka'
import { FACTION_IDS, toElement, type FactionId } from '../../bases/core/index.ts'
import { Raid, RAID, type Raider } from '../../bases/integration/city-defense/raid.ts'
import { CHAMPION, hurtChampion, makeChampion, type Champion } from '../../bases/integration/stage3/champion.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { DUEL_PACE } from '../../game/duel-pace.ts'
import { KitRunner } from '../../game/kit-run.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import type { FeatureContext } from '../types.ts'
import { HeroMind } from './champion-mind.ts'
import { DuelRhythm } from './duel.ts'
import type { Walker } from './footwork.ts'
import { RaidTurns } from './raid-turns.ts'
import { createFoeRhythm } from './register.ts'
import { APART, covered, FOOTING, HERO, HERO_RHYTHM, ofWave, pace, RAID_TURNS, RAIDER_RHYTHM, shownFor } from './rhythm.ts'
import { SiegeRhythm } from './siege.ts'
import { Signs } from './signs.ts'

/** Bytes a tick (the motion graph's limit, taken for this too). */
const BUDGET = 6000
const DT = 1 / 60
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const steer = yukaSteering(YUKA as unknown as YukaLib)

// ---- the numbers ----
for (const f of FACTION_IDS) {
  const r = HERO_RHYTHM[f]
  for (const trophies of [0, 1300, 2600, 9999]) {
    const k = pace(trophies)
    assert.ok(shownFor(r, 0, k) >= HERO.leastWind, `${f}: the first blow is shown ${shownFor(r, 0, k)}`)
    for (let i = 1; i <= r.next.length; i++) assert.ok(shownFor(r, i, k) >= HERO.leastNext)
    // what it could do to somebody who never moves: never more than the old blow every 0.95 s
    let time = ((r.measure[0] + r.measure[1]) / 2 + r.open) * k
    for (let i = 0; i <= r.next.length; i++) time += shownFor(r, i, k)
    const rate = (r.power * (r.next.length + 1)) / time
    assert.ok(rate <= 1 / CHAMPION.every, `${f} at ${trophies}: ${rate.toFixed(2)} blows' worth a second`)
  }
  assert.ok(pace(0) > pace(1300) && pace(1300) > pace(2600) && pace(2600) === pace(9999))
  for (let w = 1; w <= RAID.waves; w++) assert.ok(RAIDER_RHYTHM[f].wind * ofWave(RAID_TURNS.shown, w) >= 0.3)
}
const winds = (o: Readonly<Record<FactionId, { wind: number }>>): string => [...FACTION_IDS].sort((a, b) => o[b].wind - o[a].wind).join(' ')
assert.equal(winds(HERO_RHYTHM), 'stone tide gale flame')
assert.equal(winds(RAIDER_RHYTHM), 'stone tide gale flame')
assert.ok(covered(0, 0, 0, 3, 0.5, 0, 2) && !covered(0, 0, 0, 3, 0.5, 2, 0) && !covered(0, 0, 0, 3, 0.5, 0, 4) && covered(0, 0, 0, 3, Math.PI, 0, -2))

// ---- the enemy hero, man to man ----
interface Told { at: number; seconds: number; reach: number; half: number }
interface Spar { c: Champion; mind: HeroMind; told: Told[]; struck: { at: number; hit: boolean }[]; damage: number; t: number }
function spar(faction: FactionId, sec: number, hero: { x: number; z: number }, each: (s: Spar) => void = () => undefined, trophies = 1300, seed = 4): Spar {
  const c = makeChampion('defender', 0, 9, Math.PI, 1)
  const s: Spar = { c, mind: null as unknown as HeroMind, told: [], struck: [], damage: 0, t: 0 }
  s.mind = new HeroMind(faction, trophies, seed, {
    sign: (_c, seconds, reach, half) => void s.told.push({ at: s.t, seconds, reach, half }),
    aim: () => undefined,
    struck: (_c, hit) => void s.struck.push({ at: s.t, hit }),
    broken: () => void s.struck.push({ at: -1, hit: false }),
  })
  for (; s.t < sec; s.t += DT) {
    each(s)
    s.mind.step(c, hero, DT, () => undefined, (damage) => (s.damage += damage))
  }
  return s
}
for (const f of FACTION_IDS) {
  const r = HERO_RHYTHM[f]
  const idle = spar(f, 40, { x: 0, z: 0 })
  assert.ok(idle.mind.attacks > 6, `${f} attacks (${idle.mind.attacks})`)
  assert.equal(idle.mind.hits, idle.mind.blows, `${f} hits whoever stands still`)
  assert.ok(idle.told[0].at > HERO.grace, `${f}: quiet at first`)
  for (let i = 0; i < idle.struck.length; i++) {
    const shown = idle.struck[i].at - idle.told[i].at
    assert.ok(shown >= HERO.leastNext - DT * 1.5 && Math.abs(shown - idle.told[i].seconds) < DT * 2, `${f}: shown ${shown.toFixed(2)} of ${idle.told[i].seconds.toFixed(2)}`)
  }
  const old = CHAMPION.damage * (40 / CHAMPION.every)
  assert.ok(idle.damage < old && idle.damage > old * 0.35, `${f}: ${(idle.damage / old).toFixed(2)} of what it did before`)

  // harder: more often, and each blow the same
  const hard = spar(f, 40, { x: 0, z: 0 }, undefined, 2600)
  const easy = spar(f, 40, { x: 0, z: 0 }, undefined, 0)
  assert.ok(hard.mind.attacks > idle.mind.attacks && idle.mind.attacks > easy.mind.attacks, `${f}: ${easy.mind.attacks} ${idle.mind.attacks} ${hard.mind.attacks}`)
  assert.ok(Math.abs(hard.damage / hard.mind.hits - easy.damage / easy.mind.hits) < 1e-6)

  // whoever sees the sign, waits for the turn to be over and rolls gets out of the first blow, at every strength
  for (const trophies of [0, 1300, 2600]) {
    const me = { x: 0, z: 0 }
    let first = -1
    const slip = spar(f, 30, me, (s) => {
      if (!s.told.length || s.mind.phase !== 'wind') return
      // (a quarter of a second to see that it has begun)
      const n = s.told.length - 1
      if (s.t - s.told[n - (n % (r.next.length + 1))].at < 0.25) return
      // (a roll is about 4.5 m in 0.45 s: away from a ring or a sweep, sideways out of a narrow line)
      const dx = me.x - s.c.x
      const dz = me.z - s.c.z
      const d = Math.sqrt(dx * dx + dz * dz) || 1
      const side = f === 'flame'
      me.x += (side ? dz / d : dx / d) * 9 * DT
      me.z += (side ? -dx / d : dz / d) * 9 * DT
      first = s.told.length
    }, trophies)
    assert.ok(first > 0)
    const opening = slip.struck.filter((_q, i) => i % (r.next.length + 1) === 0)
    const met = opening.filter((q) => q.hit).length
    assert.ok(opening.length > 3 && met <= opening.length * 0.15, `${f} at ${trophies}: ${met} of ${opening.length} first blows hit somebody who rolls away`)
    assert.ok(slip.mind.hits <= slip.mind.blows * 0.5, `${f} at ${trophies}: ${slip.mind.hits} of ${slip.mind.blows} in all`)
  }

  // a stagger as it draws back breaks the blow, but not Stone's
  const shaken = spar(f, 20, { x: 0, z: 0 }, (s) => {
    if (s.mind.phase === 'wind' && s.c.stun <= 0) hurtChampion(s.c, 0.01, 0, 0, 0, 0.45)
  })
  if (r.firm) assert.ok(shaken.mind.breaks === 0 && shaken.mind.hits > 0, 'nothing stops Stone')
  else assert.ok(shaken.mind.breaks > 3 && shaken.mind.hits === 0, `${f}: ${shaken.mind.breaks} broken`)
}
{
  // Stone's guard: from the front, while it measures, and not as it strikes
  const s = spar('stone', 1.2, { x: 0, z: 0 })
  assert.equal(s.mind.phase, 'measure')
  assert.equal(s.mind.takes(s.c, 0, 0), 0.5)
  assert.equal(s.mind.takes(s.c, s.c.x, s.c.z + 4), 1, 'from behind')
  let open = 0
  spar('stone', 12, { x: 0, z: 0 }, (q) => {
    if (q.mind.phase === 'wind' || q.mind.phase === 'open') {
      open++
      assert.equal(q.mind.takes(q.c, 0, 0), 1)
    }
  })
  assert.ok(open > 60)
  assert.ok(!spar('tide', 1, { x: 0, z: 0 }).mind.guards)
  // Gale is never where you left it; Stone hardly moves round you
  const round = (f: FactionId): number => {
    let gone = 0
    let was = Math.PI
    spar(f, 20, { x: 0, z: 0 }, (q) => {
      const a = Math.atan2(q.c.x, q.c.z)
      gone += Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was)))
      was = a
    })
    return gone
  }
  assert.ok(round('gale') > 2 * round('stone'), `${round('gale').toFixed(1)} against ${round('stone').toFixed(1)}`)
}

// ---- in a whole siege ----
const siege = (player: 'attacker' | 'defender' | null, attacker: FactionId, defender: FactionId, seed = 24): SiegeMatch => {
  const base = generateAiBase(900, seed, defender)
  const army = generateAiBase(900, seed + 77, attacker)
  const m = new SiegeMatch({
    seed, attacker, defender, attackers: army.garrison, defenders: base.garrison, wallLevel: base.wallLevel, turretLevel: base.turretLevel,
    player, trophies: { attack: 900, defend: 900 }, steering: steer,
  })
  m.begin()
  return m
}
const signs = new Signs(new THREE.Scene(), () => 0)
for (const [player, attacker, defender] of [['attacker', 'tide', 'stone'], ['defender', 'gale', 'flame'], ['defender', 'tide', 'gale'], ['attacker', 'flame', 'tide']] as const) {
  const m = siege(player, attacker, defender)
  const s = new SiegeRhythm(m, signs, () => undefined)
  const foe = s.foe!
  assert.equal(s.faction, player === 'attacker' ? defender : attacker)
  assert.equal(foe.side === player, false)
  let hurt = 0
  let byIt = 0
  m.onHero = (damage, x, z) => {
    hurt++
    if (Math.abs(x - foe.x) + Math.abs(z - foe.z) < 0.01 && damage > 0) byIt++
  }
  const hero = (m.hero = { x: 0, z: 0, yaw: 0, up: true })
  let most = 0
  for (let i = 0; i < 60 * 45 && !m.result; i++) {
    // (now and then the player goes and stands before it)
    if (i % 120 === 0) {
      hero.x = foe.x
      hero.z = foe.z + (foe.side === 'defender' ? -3 : 3)
    }
    m.step(DT)
    s.step(DT)
    m.events.length = 0
    signs.draw(DT, false)
    most = Math.max(most, signs.live)
  }
  assert.ok(s.mind!.attacks > 3 && byIt > 0, `${player} v ${s.faction}: ${s.mind!.attacks} attacks, ${byIt} of ${hurt} blows were its own`)
  assert.ok(most >= 1 && most <= 3)
  s.dispose()
  assert.equal(foe.mind, undefined)
  assert.equal(signs.live, 0)
  // (and it goes on as it always did)
  for (let i = 0; i < 30; i++) m.step(DT)
}
{
  // nobody plays: nothing of it is there
  const m = siege(null, 'stone', 'gale')
  assert.ok(m.champions.length === 2 && m.champions.every((c) => c.mind === undefined))
}

// ---- the raiders on the gate road ----
interface Road { raid: Raid; turns: RaidTurns | null; hits: { ahead: number; by: Raider | undefined; damage: number }[]; busy: number }
function road(faction: FactionId, sec: number, wave: number, on = true, slips = false): Road {
  const hero = { id: 0, x: 0, z: 58 }
  let t = 0
  const shown = new Map<Raider, number>()
  const out: Road = { raid: null as unknown as Raid, turns: null, hits: [], busy: 0 }
  const raid = (out.raid = new Raid({
    onGate: () => undefined, onPot: () => undefined, targets: () => [], field: () => [hero],
    onMan: (id, damage) => {
      assert.equal(id, 0)
      const by = raid.raiders.find((r) => r.kind === 'blade' && r.since === 0 && Math.hypot(r.x - hero.x, r.z - hero.z) < 2.6)
      out.hits.push({ ahead: t - (by && shown.get(by) || 0), by, damage })
    },
  }, 3))
  raid.wave = wave - 1
  raid.sound()
  const turns = on ? new RaidTurns(raid, faction, () => hero, {
    sign: (_i, r) => void shown.set(r, t),
    over: () => undefined,
  }) : null
  out.turns = turns
  for (; t < sec; t += DT) {
    raid.update(DT)
    turns?.step(DT)
    if (slips) {
      // one of them alone, and a hero who sees the blow coming and walks back from it
      if (raid.raiders.length > 1) raid.raiders.length = 1
      const q = turns!.turns[0]
      if (q.who && q.t > 0.18) hero.z -= 5 * DT
      else if (!q.who && raid.raiders[0]) hero.z = Math.min(58, hero.z + 5 * DT, raid.raiders[0].z - 1.2)
    }
    if (turns) out.busy = Math.max(out.busy, turns.turns.filter((q) => q.who).length)
  }
  return out
}
for (const f of FACTION_IDS) for (const wave of [1, 3, 5]) {
  const r = road(f, 40, wave)
  assert.ok(r.hits.length > 5, `${f}: ${r.hits.length}`)
  assert.ok(r.busy <= ofWave(RAID_TURNS.most, wave) && r.busy > 0, `${f} wave ${wave}: ${r.busy} at once`)
  for (const h of r.hits) {
    assert.equal(h.damage, RAID.blade.man, 'as hard as ever')
    assert.ok(h.by, 'whoever looks for the striker finds one (their `since` is 0)')
    assert.ok(h.ahead >= RAID_TURNS.least - DT * 2, `${f}: shown ${h.ahead.toFixed(2)} s before`)
  }
  assert.ok(r.hits.length < road(f, 40, wave, false).hits.length, `${f}: a crowd takes turns`)
}
for (const f of FACTION_IDS) {
  const r = road(f, 40, 1, true, true)
  assert.ok(r.turns!.missed > 4 && r.turns!.landed <= r.turns!.missed * 0.35, `${f}: ${r.turns!.landed} landed, ${r.turns!.missed} missed somebody who steps back`)
}
{
  // one that is staggered or falls loses its blow; and the raid gets its own line back
  const { raid, turns } = road('stone', 0, 1)
  const own = (raid as unknown as { host: { onMan: unknown } }).host.onMan
  for (let i = 0; i < 60 * 60 && !turns!.turns.some((q) => q.who); i++) raid.update(DT)
  const q = turns!.turns.find((o) => o.who)!
  const r = q.who!
  raid.hurt(r.id, { damage: 1, stagger: 0.5 })
  turns!.step(DT)
  assert.ok(q.who === null && r.wait === RAID_TURNS.broken && turns!.landed === 0)
  turns!.dispose()
  assert.notEqual((raid as unknown as { host: { onMan: unknown } }).host.onMan, own)
}

// ---- the Duel ----
const fighter = (id: number, role: string, faction: FactionId, z: number): Walker => ({
  id, role, faction: toElement(faction), x: 0, z, yaw: role === 'player' ? 0 : Math.PI, alive: true, swing: -1, cooldown: 0, period: 0.8, castFaceT: 0, stunT: 0, downT: -1, chargeCd: 0, strafeSide: 0, strafePickT: 0, slideRoll: 1,
})
function court(faction: FactionId, practice = false): { d: DuelRhythm; me: Walker; foe: Walker; heard: string[] } {
  const me = fighter(1, 'player', faction === 'stone' ? 'tide' : 'stone', 0)
  const foe = fighter(2, 'captain', faction, 3)
  const heard: string[] = []
  const d = new DuelRhythm(signs, (f) => void heard.push(f))
  d.field = { units: () => [me, foe], foe: (a, b) => a !== b }
  d.begin('samurai', practice)
  return { d, me, foe, heard }
}
/** One blow, the last of its chain, and what the fighter does about it afterwards: how long it is held away. */
function after(faction: FactionId, practice = false): { held: number; sides: Set<number>; rushed: boolean } {
  const { d, foe } = court(faction, practice)
  const sides = new Set<number>()
  let held = 0
  let rushed = false
  for (let n = 0; n < 4; n++) {
    foe.swing = 0
    foe.cooldown = 0.9
    foe.slideRoll = 1
    for (let i = 0; i < 180; i++) {
      if (foe.swing >= 0 && (foe.swing += DT) > 0.4) foe.swing = -1
      foe.cooldown = Math.max(0, foe.cooldown - DT)
      d.step(DT)
      if (n === 3 && foe.swing < 0 && foe.cooldown >= APART - 1e-6 && d.feet.apart > -1 && foe.strafePickT > 0) held += DT
      if (foe.strafeSide) sides.add(foe.strafeSide)
      foe.strafePickT = Math.max(0, foe.strafePickT - DT * 60)
      if (foe.slideRoll === 0) rushed = true
    }
    assert.equal(foe.cooldown, 0, `${faction} may strike again once it is through`)
  }
  d.end()
  return { held, sides, rushed }
}
{
  const by = Object.fromEntries(FACTION_IDS.map((f) => [f, after(f)])) as Record<FactionId, ReturnType<typeof after>>
  assert.ok(by.gale.held > by.tide.held && by.tide.held > by.stone.held, FACTION_IDS.map((f) => `${f} ${by[f].held.toFixed(2)}`).join(' '))
  assert.deepEqual([...by.tide.sides].sort(), [-1, 1], 'Tide comes round the other way each time')
  assert.equal(by.stone.sides.size, 0, 'Stone does not circle')
  assert.ok(by.flame.rushed && !by.tide.rushed && !by.gale.rushed, 'Flame rushes in')
  // it never waits longer than the Duel's own rest and the time it looks for a flank
  for (const f of FACTION_IDS) assert.ok(by[f].held <= FOOTING[f].apart * DUEL_PACE.rest.samurai * DUEL_PACE.restOf[toElement(f)] + FOOTING[f].flank + 0.05)
  // a practice partner is left as it was set
  for (const f of FACTION_IDS) assert.deepEqual(after(f, true), { held: 0, sides: new Set(), rushed: false })
}
{
  // a chain is not cut in two: the gap in it is no rest
  const { d, foe } = court('tide')
  foe.swing = 0
  foe.cooldown = foe.period * 0.5
  for (let i = 0; i < 24; i++) {
    foe.swing = i < 20 ? foe.swing + DT : -1
    foe.cooldown = Math.max(0, foe.cooldown - DT)
    d.step(DT)
  }
  assert.ok(d.feet.apart <= 0 && foe.cooldown < 0.1)
  d.end()
}
for (const f of FACTION_IDS) for (const practice of [false, true]) {
  // the sign: at a heavy, at the first blow of a chain, never the player's own, gone with whoever is staggered
  const { d, me, foe, heard } = court(f, practice)
  d.told(me.id, 'heavy', me.faction, 0.6)
  assert.equal(signs.live, 0)
  d.told(foe.id, 'heavy', foe.faction, 0.5)
  assert.ok(signs.live === 1 && heard.join() === f)
  for (let i = 0; i < 29; i++) d.step(DT)
  assert.ok(signs.has(foe.id), 'it stands until the blow')
  for (let i = 0; i < 20; i++) d.step(DT)
  assert.equal(signs.live, 0, 'and no longer')
  d.told(foe.id, 'light', foe.faction, 0.27)
  assert.equal(signs.live, 0, 'a quick one inside a chain has the glint alone')
  for (let i = 0; i < 60; i++) d.step(DT)
  d.told(foe.id, 'light', foe.faction, 0.27)
  assert.equal(signs.live, 1, 'the first of a chain')
  foe.stunT = 0.5
  for (let i = 0; i < 10; i++) d.step(DT)
  assert.equal(signs.live, 0)
  foe.stunT = 0
  d.told(foe.id, 'unblockable', foe.faction, 1)
  d.feint(foe.id)
  for (let i = 0; i < 10; i++) d.step(DT)
  assert.equal(signs.live, 0, 'a feint')
  d.end()
}

// ---- on and off ----
{
  const scene = new THREE.Scene()
  let mode = 'menu'
  let match: SiegeMatch | null = null
  const ctx = {
    scene, camera: new THREE.PerspectiveCamera(), renderer: null, hud: null, get phase() { return mode === 'duel' ? 'play' : 'menu' }, get mode() { return mode }, element: 'earth', paused: false,
    player: () => null,
    hook: (name: string) => (name === 'siegeMatch' ? match : name === 'snapshot' ? { setup: { difficulty: 'master', duel: { dojo: null } } } : null),
  } as unknown as FeatureContext
  const was = [Stage3.prototype.strike, TellVisuals.prototype.add, TellVisuals.prototype.feint, KitRunner.prototype.update]
  const plugin = createFoeRhythm()
  assert.ok(!('document' in globalThis), 'no page is touched')
  for (let i = 0; i < 2; i++) {
    const undo = plugin.mount!(ctx) as () => void
    assert.equal(scene.children.length, 1)
    for (mode of ['duel', 'city', 'siege', 'menu']) for (let k = 0; k < 3; k++) plugin.update!(ctx, DT)
    undo()
    assert.equal(scene.children.length, 0)
    assert.deepEqual([Stage3.prototype.strike, TellVisuals.prototype.add, TellVisuals.prototype.feint, KitRunner.prototype.update], was)
    assert.equal(plugin.info(), null)
  }
  match = null
}

// ---- what a tick leaves behind ----
if (gc && node) {
  const m = siege('attacker', 'tide', 'stone')
  const s = new SiegeRhythm(m, signs, () => undefined)
  const c = s.foe!
  const hero = { x: c.x, z: c.z - 4, yaw: 0, up: true }
  m.hero = hero
  const { d, foe } = court('gale')
  const strike = (): void => undefined
  const collide = (): void => undefined
  const tick = (i: number): void => {
    s.mind!.step(c, hero, DT, collide, strike)
    s.step(DT)
    if (i % 60 === 0) {
      foe.swing = 0
      foe.cooldown = 0.9
      d.told(foe.id, 'heavy', foe.faction, 0.5)
    } else if (i % 60 === 20) foe.swing = -1
    d.step(DT)
    signs.draw(DT, false)
  }
  for (let i = 0; i < 6000; i++) tick(i)
  let best = Infinity
  for (let k = 0; k < 5; k++) {
    gc()
    const from = node.memoryUsage().heapUsed
    for (let i = 0; i < 600; i++) tick(i)
    best = Math.min(best, (node.memoryUsage().heapUsed - from) / 600)
  }
  assert.ok(best < BUDGET / 4, `${Math.round(best)} bytes a tick`)
  d.end()
  s.dispose()
  console.log(`  ${Math.max(0, Math.round(best))} bytes a tick for the siege's hero, a duel's opponent and the signs`)
}
signs.dispose()
console.log('foe-fight-rhythm: ok')
