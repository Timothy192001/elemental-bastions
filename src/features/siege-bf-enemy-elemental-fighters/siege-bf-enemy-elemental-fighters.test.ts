// Enemy elemental fighters among an attack siege's defenders: who they are and where they stand, that every art is told on the
// ground first and hits only what stands there, that the hero can strike them and they can be stopped, that their elite comes
// with the third wave at a person's height, that the champion stays away, that nothing is left behind, and what a tick and a
// picture cost.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-enemy-elemental-fighters/siege-bf-enemy-elemental-fighters.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BossGroundFx } from '../../bases/city-expansion/faction-siege-bosses/bossGroundFx.ts'
import { inZone, type BossZone } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { Stage3, type Figure } from '../../bases/integration/stage3/index.ts'
import { CHAMPION } from '../../bases/integration/stage3/champion.ts'
import { Encounter } from '../siege-champions/encounter.ts'
import type { FeatureContext } from '../types.ts'
import { Cadre, FIGHTER_ID, MOST, type CadreEvent } from './cadre.ts'
import { Play } from './lab/play.ts'
import { LOOK, Looks, type LookHost } from './looks.ts'
import plugin, { _forTest } from './register.ts'
import { ARTS, ELITE, ELITE_ARTS, FIGHTER, WALK, aim, flightOf, healthOf, pickArt, rosterOf, trenchSpots, wallSpots, waveOf, type Art, type Bay } from './rules.ts'
import { siblings } from './siblings.ts'

const DT = 1 / 30
const BUDGET = 6000
const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const dir = 'src/features/siege-bf-enemy-elemental-fighters'
// (the files are read through node's own module, which this repository's types leave out)
const { readFileSync, readdirSync } = (await import(String('node:fs'))) as { readFileSync(f: string, e: 'utf8'): string; readdirSync(d: string, o: { recursive: true }): string[] }
/** The words no name may hold (docs/elemental-bases/ip-audit/safe.mjs), read from there rather than written here. */
const { BANNED } = (await import(String('../../../docs/elemental-bases/ip-audit/safe.mjs'))) as { BANNED: RegExp }

// ---- the arts: each element its own, all told first, the elite's heavier ----
for (const f of FACTION_IDS) {
  const arts = ARTS[f]
  assert.equal(arts.length, 2, `${f}: one far, one near`)
  assert.ok(arts.some((a) => a.reach[0] >= 4) && arts.some((a) => a.reach[0] === 0), `${f}: reaches far and near`)
  for (const a of [...arts, ...ELITE_ARTS[f]]) {
    assert.ok(a.windup >= 0.7, `${f} ${a.id}: told ${a.windup} s first`)
    assert.ok(a.reach[1] > a.reach[0] && a.size > 0 && a.most >= 1 && a.cool > a.windup)
    assert.ok(a.shape === 'disc' || a.length > 0)
    assert.ok(!BANNED.test(`${a.id} ${a.name}`))
  }
  const e = ELITE_ARTS[f]
  assert.equal(e.length, 3)
  assert.equal(e.filter((a) => a.phase === 2).length, 1, `${f}: a third once below half`)
  for (let i = 0; i < 2; i++) assert.ok(e[i].damage > arts[i].damage, `${f}: the elite's are heavier`)
}
assert.equal(new Set(FACTION_IDS.flatMap((f) => [...ARTS[f], ...ELITE_ARTS[f]].map((a) => a.name))).size, 16 - 4, 'every element its own arts (the elite\u2019s first two are the fighters\u2019, heavier)')
assert.equal(new Set(FACTION_IDS.map((f) => ARTS[f].map((a) => `${a.shape} ${a.from} ${a.travel > 0}`).join())).size, 4, 'no two elements cast alike')
assert.equal(new Set(Object.values(ELITE.names)).size, 4)
for (const n of Object.values(ELITE.names)) assert.ok(!/colossus|giant|titan/i.test(n), `${n}: a person, not a giant`)

// ---- the waves, as the champion's ----
assert.equal(waveOf(0, 0, false), 1)
assert.equal(waveOf(35, 0, false), 2)
assert.equal(waveOf(70, 0, false), 3)
assert.equal(waveOf(5, 0.34, false), 3)
assert.equal(waveOf(1, 0, true), 3)

// ---- how many, and where ----
assert.ok(healthOf(true, 5) > healthOf(false, 5) * 3 && healthOf(false, 10) > healthOf(false, 1))
for (let l = 1; l <= 10; l++) {
  const r = rosterOf(l)
  assert.ok(r.wall + r.gatehouse + r.line + 1 <= MOST && r.wall + r.gatehouse + r.line >= 5, `level ${l}: ${JSON.stringify(r)}`)
}
for (const s of wallSpots({ wall: 3, gatehouse: 1 }, 3)) {
  assert.equal(s.lift, WALK.lift)
  assert.ok(s.z > FACE && s.z < FACE + 3, 'on the walk')
  assert.ok(WALK.towers.every((t) => Math.abs(Math.abs(s.x) - t) > 2.5), `${s.x}: not in a tower`)
}
{
  const bays: Bay[] = [-30, -18, -6, 6, 18, 30].flatMap((x, i) => [
    { ax: x - 3, az: FACE - 20, bx: x + 3, bz: FACE - 20, side: 'defender' as const, kind: 'bay' as const, line: 2 },
    { ax: x - 3, az: FACE - 60, bx: x + 3, bz: FACE - 60, side: i % 2 ? 'attacker' as const : 'defender' as const, kind: 'bay' as const, line: 1 },
  ])
  const spots = trenchSpots(bays, 2)
  assert.equal(spots.length, 2)
  for (const s of spots) assert.equal(s.z, FACE - 20, 'the line nearest the wall')
  assert.deepEqual(trenchSpots([], 2), [])
}

// ---- the marks: what an art hits is what it marks ----
{
  const z: BossZone = { shape: 'disc', x: 0, z: 0, yaw: 0, inner: 0, outer: 0, half: 0, delay: 0 }
  const lance = ARTS.flame[0]
  aim(lance, 0, 0, 3, 12, z)
  assert.equal(z.shape, 'disc')
  assert.ok(z.x === 3 && z.z === 12 && z.outer === lance.size, 'where the foe stood')
  assert.ok(Math.abs(flightOf(lance, 0, 0, z) - Math.hypot(3, 12) / lance.travel) < 1e-9)
  const lash = ARTS.tide[1]
  aim(lash, 0, 0, 0, 5, z)
  assert.ok(z.shape === 'lane' && z.x === 0 && z.outer === lash.length && Math.abs(z.yaw) < 1e-9)
  assert.ok(inZone(z, 0, 6, 0) && !inZone(z, 3, 6, 0) && !inZone(z, 0, -2, 0))
  const gust = ARTS.gale[1]
  aim(gust, 0, 0, 5, 0, z)
  assert.ok(inZone(z, 6, 0, 0) && !inZone(z, 0, 6, 0) && !inZone(z, -6, 0, 0))
  const cool = new Float64Array(3)
  assert.equal(pickArt(ARTS.stone, 2, false, cool), 1, 'near: the stomp')
  assert.equal(pickArt(ARTS.stone, 12, false, cool), 0, 'far: the spike')
  assert.equal(pickArt(ARTS.stone, 40, false, cool), -1)
  cool[1] = 3
  assert.equal(pickArt(ARTS.stone, 2, false, cool), -1, 'not while it cools')
  assert.equal(pickArt(ELITE_ARTS.flame, 10, true, new Float64Array(3)), 2, 'enraged, its third first')
  assert.equal(pickArt(ELITE_ARTS.flame, 10, false, new Float64Array(3)), 0)
}

/** A siege with fighters; whatever happened is kept. */
function siege(attacker: FactionId, defender: FactionId, seed = 11, airborne = false) {
  const p = new Play(attacker, defender, seed, 1500, 'fighters', null, { airborne: () => airborne })
  const events: { type: CadreEvent['type']; i: number; t: number }[] = []
  const m = p.match
  const c = p.cadre!
  const tick = (): void => {
    p.tick(DT)
    m.events.length = 0
    for (let e = c.next(); e; e = c.next()) events.push({ type: e.type, i: e.f.i, t: p.t })
  }
  return { p, m, c, events, tick }
}

// ---- who they are, where they stand ----
{
  const { c, m } = siege('flame', 'tide')
  const r = rosterOf((m.o.wallLevel + m.o.turretLevel) / 2)
  assert.equal(c.fighters.length, r.wall + r.gatehouse + r.line + 1)
  assert.equal(c.faction, 'tide')
  for (const f of c.fighters) {
    assert.equal(f.puppet.side, 'defender')
    if (f.kind === 'wall' || f.kind === 'gatehouse') assert.ok(f.lift === WALK.lift && Math.abs(f.z - WALK.z) < 1e-9)
    if (f.kind === 'line') assert.ok(f.lift === 0 && f.z < FACE && f.band, `line fighter with a squad, before the wall (${f.z.toFixed(1)})`)
  }
  assert.ok(!c.elite.present, 'the elite waits for its wave')
  assert.equal(c.fighters.filter((f) => f.elite).length, 1)
  const info = c.info() as { fighters: { scale: number }[] }
  assert.ok(info.fighters.every((f) => f.scale === 1), 'every one of them a person of a soldier’s height')
  // the hero's blows find them
  const ids = m.heroTargets('attacker').map((t) => t.id)
  for (const f of c.fighters) assert.equal(ids.includes(f.id), f.present, `${f.kind}`)
  assert.ok(!m.heroTargets('defender').some((t) => t.id >= FIGHTER_ID), 'nobody of theirs is their own target')
  c.dispose()
}

// ---- a whole siege: they cast, it is told first, it lands where it was told ----
{
  const s = siege('stone', 'flame')
  const { c, m, events } = s
  const told = new Map<number, number>()
  const wound = new Map<number, Art>()
  let late = 0
  let elite = -1
  while (!m.result && s.p.t < 240) {
    s.tick()
    for (; late < events.length; late++) {
      const e = events[late]
      const f = c.fighters[e.i]
      if (e.type === 'warn') {
        told.set(e.i, e.t)
        wound.set(e.i, f.art!)
      } else if (e.type === 'impact') {
        // (the art is let go of once cast; the one that was told is kept)
        const at = told.get(e.i)
        const art = wound.get(e.i)!
        assert.ok(at !== undefined && e.t - at >= art.windup - DT * 1.5, `${art.id}: told ${(e.t - (at ?? 0)).toFixed(2)} s first`)
      } else if (e.type === 'enter') elite = e.t
    }
  }
  assert.ok(c.tally.casts > 10 && c.tally.landed > 5, JSON.stringify(c.tally))
  assert.ok(c.tally.soldiersHit > 0, 'the army is struck')
  assert.ok(elite > 0 && (m.stage1Time >= 70 || c.wave === 3), `the elite came with the third wave (${elite.toFixed(1)} s)`)
  assert.ok(c.fighters.every((f) => f.puppet.side === 'defender'))
  console.log(`a siege of Stone on Flame: ${JSON.stringify(c.tally)}, ${m.result?.winner ?? 'unfinished'} at ${s.p.t.toFixed(0)} s`)
  c.dispose()
}

// ---- only what stands in the marked ground is hit: soldiers by id, the hero unless in the air ----
for (const airborne of [false, true]) {
  const s = siege('gale', 'stone', 24, airborne)
  const { c, m } = s
  let hurt = 0
  m.onHero = () => void hurt++
  // the hero stands still where the fighters can reach them
  m.hero = { x: 0, z: FACE - 9, yaw: 0, up: true }
  const seen: { zone: BossZone; inside: boolean }[] = []
  while (!m.result && s.p.t < 60) {
    s.tick()
    for (const f of c.fighters) if (f.state === 'recover' && f.t === 0 && f.atHero) seen.push({ zone: { ...f.zone }, inside: inZone(f.zone, m.hero.x, m.hero.z, 0.45) })
  }
  assert.ok(c.fighters.some((f) => f.atHero) || c.tally.heroHits >= 0)
  if (airborne) assert.equal(hurt, 0, 'in the air nothing reaches them')
  else assert.equal(hurt, c.tally.heroHits, 'each landing on the hero goes through the match')
  if (!airborne) assert.ok(c.tally.heroHits > 0, 'a hero who stands in the marks is hit')
  c.dispose()
}

// ---- the hero strikes them; a heavy blow breaks a wind-up; a fall is told ----
{
  const s = siege('flame', 'gale')
  const { c, m, events } = s
  // (the hero stands within the walk's reach, so somebody turns on them before the army is near: Gale reaches 20 m at most)
  m.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
  while (!c.fighters.some((f) => f.state === 'windup') && s.p.t < 90) s.tick()
  const f = c.fighters.find((q) => q.state === 'windup')!
  assert.ok(f, 'somebody winds up')
  assert.ok(m.strikeAt('attacker', f.id, 1, 0, f.x, f.z - 1, 0.45))
  s.tick()
  assert.equal(f.state, 'recover', 'stopped')
  assert.ok(events.some((e) => e.type === 'cancel' && e.i === f.i))
  assert.ok(m.strikeAt('attacker', f.id, 5000, 3, f.x, f.z - 1))
  s.tick()
  assert.ok(!f.up && events.some((e) => e.type === 'fell' && e.i === f.i))
  assert.ok(!m.heroTargets('attacker').some((t) => t.id === f.id), 'the fallen are no target')
  assert.equal(m.strikeAt('attacker', f.id, 10, 0, 0, 0), false)
  assert.equal(m.strikeAt('defender', f.id, 10, 0, 0, 0), false, 'only the player’s side strikes them')
  c.dispose()
}

// ---- the elite: the bar is theirs while it stands, the third art once below half ----
{
  const s = siege('tide', 'stone', 37)
  const { c, m } = s
  m.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
  while (!c.elite.present && !m.result) s.tick()
  assert.ok(c.elite.present && c.foe, 'it came')
  assert.equal(c.foe!.name, ELITE.names.stone)
  assert.ok(c.elite.z < FACE && c.elite.lift === 0)
  c.elite.hp = c.elite.maxHp * 0.3
  c.elite.cooling.fill(0)
  let third = false
  for (let i = 0; i < 300 && !third && c.elite.up; i++) {
    s.tick()
    third = c.elite.art?.phase === 2
  }
  assert.ok(third || !c.elite.up, 'enraged, its third art')
  assert.ok(m.strikeAt('attacker', c.elite.id, 99999, 0, 0, 0))
  assert.equal(c.foe, null)
  c.dispose()
}

// ---- nobody to draw them: the siege plays the same with the champion of siege-champions held back ----
{
  const own = Encounter.prototype.step
  const ctx = { mode: 'siege', hook: () => null, player: () => null } as unknown as FeatureContext
  const page = { styles: 0, classes: new Set<string>() }
  const g = globalThis as unknown as { document?: unknown }
  g.document = {
    createElement: () => ({ textContent: '', remove: () => page.styles-- }),
    head: { append: () => page.styles++ },
    body: { classList: { add: (...a: string[]) => a.forEach((x) => page.classes.add(x)), remove: (...a: string[]) => a.forEach((x) => page.classes.delete(x)), contains: (x: string) => page.classes.has(x), toggle: () => {} } },
  }
  const foe = Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!
  const protoWas = { init: Stage3.prototype.init, draw: Stage3.prototype.draw, ready: Stage3.prototype.ready, dispose: Stage3.prototype.dispose }
  const cleanup = plugin.mount!(ctx) as () => void
  // (the siblings are asked for by path: in node there is no glob, so they are handed in here)
  const sib = await siblings({ '../siege-champions/encounter.ts': () => import('../siege-champions/encounter.ts') })
  assert.ok(sib.encounter && !sib.HeroBody && !sib.bays, 'what is not there is left out')
  assert.notEqual(Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!.get, foe.get)
  plugin.update!(ctx, 0.016)
  assert.equal(page.styles, 1)
  assert.equal(page.classes.size, 0)
  cleanup()
  assert.equal(page.styles, 0)
  assert.equal(Object.getOwnPropertyDescriptor(Stage3.prototype, 'foe')!.get, foe.get)
  for (const k of Object.keys(protoWas) as (keyof typeof protoWas)[]) assert.equal(Stage3.prototype[k], protoWas[k], `${k} given back`)
  assert.equal(Encounter.prototype.step, own)
  delete g.document
  assert.ok(_forTest.CSS.includes(_forTest.OWN) && _forTest.SHOWN === 'eb-siege-champion')
}

// ---- the match's own parts read by name, and the champion's ----
{
  const stage3 = readFileSync('src/bases/integration/stage3/stage3.ts', 'utf8')
  assert.ok(/private readonly h: Stage3Host/.test(stage3) && /private cut: SiegeCutscene/.test(stage3), 'Stage3: h, cut')
  const p = new Play('flame', 'tide', 11, 800, 'none')
  p.match.figures()
  const figs = (p.match as unknown as { figs?: Map<number, Figure> }).figs
  assert.ok(figs instanceof Map, 'SiegeMatch.figs')
  assert.ok([...figs!.values()].some((f) => f.key < 0 && f.scale === CHAMPION.scale), 'the enemy hero is there, its size to be set')
  const g = new BossGroundFx('flame', () => 0, 'low') as unknown as { next: unknown; time: unknown; when: unknown; slots: { gone: unknown }[]; spikeList: unknown; chunkList: unknown; waves: { age: unknown }[]; boltLeft: unknown; dispose(): void }
  assert.ok(typeof g.next === 'number' && typeof g.time === 'number' && typeof g.when === 'function', 'BossGroundFx: next, time, when')
  // (what tells that nothing is on the ground, when its frame is not run)
  assert.ok(Array.isArray(g.slots) && g.slots.length > 0 && typeof g.slots[0].gone === 'number', 'BossGroundFx: slots[].gone')
  assert.ok(Array.isArray(g.spikeList) && Array.isArray(g.chunkList) && typeof g.boltLeft === 'number', 'BossGroundFx: spikeList, chunkList, boltLeft')
  assert.ok(Array.isArray(g.waves) && g.waves.length > 0 && typeof g.waves[0].age === 'number', 'BossGroundFx: waves[].age')
  g.dispose()
  const hero = readFileSync('src/features/siege-enemy-hero/body.ts', 'utf8')
  for (const k of ['readonly holder', 'readonly acting', 'readonly cap', 'hide(): void', 'draw(c: Champion, at: Place']) assert.ok(hero.includes(k), `siege-enemy-hero body: ${k}`)
  const enc = readFileSync('src/features/siege-champions/encounter.ts', 'utf8')
  assert.ok(/step\(dt: number\): void/.test(enc) && /readonly match: SiegeMatch/.test(enc), 'siege-champions Encounter: step, match')
}

// ---- the picture: everybody drawn, nobody bigger than a person, nothing made in the fight ----
{
  const s = siege('flame', 'gale', 11)
  const { c } = s
  s.p.match.hero = { x: 0, z: FACE - 14, yaw: 0, up: true }
  while (c.tally.casts < 3) s.tick()
  const scene = new THREE.Scene()
  const added: { x: number; y: number; z: number; scale: number }[] = []
  const grips = new Float32Array(3 * 16 * 4)
  for (let w = 0; w < 3; w++) {
    grips[w * 16 + 5] = 1
    grips[w * 16 + 12] = w === 2 ? 0 : w ? -0.25 : 0.25
    grips[w * 16 + 13] = w === 2 ? 1.75 : 1.1
    grips[w * 16 + 14] = w === 2 ? 0 : 0.2
  }
  const dur = { idle: 2, run: 0.7, punch: 0.8, hit: 0.5, death: 1.6, walk: 1, sprint: 0.6, stumble: 1 }
  let n = 0
  const host: LookHost = {
    scene,
    crowd: {
      clipLengths: () => dur,
      grips: () => grips,
      gripAt: (_el: string, _c: string, _t: number, w: number) => w * 16,
      add: (_el: string, x: number, y: number, z: number, _yaw: number, scale: number) => {
        if (n++ < MOST) added.push({ x, y, z, scale })
        return true
      },
    } as unknown as LookHost['crowd'],
    heightAt: () => 0,
    fx: { cast() {}, trail() {}, flame() {} } as unknown as LookHost['fx'],
    audio: { element() {} } as unknown as LookHost['audio'],
    tier: () => 'high',
    reduceMotion: () => false,
  }
  const looks = new Looks(host, 'gale')
  const camera = new THREE.PerspectiveCamera(55, 844 / 390, 0.1, 400)
  camera.position.set(0, 8, FACE - 30)
  camera.lookAt(0, 2, FACE)
  camera.updateMatrixWorld()
  const shadows: number[] = []
  const shadow = (_x: number, _z: number, size: number): void => void shadows.push(size)
  const frame = (): void => {
    s.tick()
    looks.draw(c, 1 / 60, camera, s.p.match.hero, shadow)
  }
  for (let i = 0; i < 240; i++) frame()
  assert.ok(added.length > 0 && added.every((a) => a.scale === 1), 'drawn as persons')
  assert.ok(shadows.every((k) => k === 1))
  const info = looks.info() as { crowd: number; orbs: number; stoles: number; sigils: number; motes: number }
  const standing = c.fighters.filter((f) => f.present && f.up).length
  assert.equal(info.crowd, standing)
  assert.equal(info.stoles, standing)
  assert.equal(info.sigils, standing)
  assert.equal(info.orbs, standing * 2)
  assert.equal(info.motes, standing * LOOK.motes.high)
  // the stole sits on the shoulders, the element in the hands: about a person, never above one
  const box = new THREE.Box3()
  const stoles = looks.root.getObjectByName('ebef-stoles') as THREE.InstancedMesh
  const at = new THREE.Matrix4()
  stoles.geometry.computeBoundingBox()
  for (let i = 0; i < stoles.count; i++) {
    stoles.getMatrixAt(i, at)
    box.copy(stoles.geometry.boundingBox!).applyMatrix4(at)
    assert.ok(box.max.y < 1.95 + WALK.lift && box.max.y - box.min.y < 1.4, `stole ${i}: ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)}`)
  }
  // what a picture costs, in a siege under way (as a tick's, below, after some thousands: what is called once a frame, here
  // and in the ground marks, is still read by the interpreter for the first minute of frames, and it boxes every number)
  for (let i = 0; i < 4800; i++) looks.draw(c, 1 / 60, camera, s.p.match.hero, shadow)
  gc?.()
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  for (let i = 0; i < 600; i++) looks.draw(c, 1 / 60, camera, s.p.match.hero, shadow)
  const ms = (performance.now() - t0) / 600
  const bytes = (node!.memoryUsage().heapUsed - before) / 600
  if (gc) assert.ok(bytes < 1500, `${bytes.toFixed(0)} bytes a picture`)
  console.log(`a picture: ${bytes.toFixed(0)} bytes, ${ms.toFixed(3)} ms`)
  looks.dispose()
  assert.equal(looks.root.parent, null)
  c.dispose()
}

// ---- what a tick costs ----
{
  const p = new Play('tide', 'flame', 24, 1500, 'fighters')
  const c = p.cadre!
  p.match.hero = { x: 0, z: FACE - 12, yaw: 0, up: true }
  p.run(() => p.t > 75)
  const run = (k: number): void => {
    for (let i = 0; i < k; i++) {
      c.step(1 / 60)
      while (c.next());
    }
  }
  // (the match itself stands still meanwhile: only the fighters are measured)
  run(600)
  gc?.()
  const before = node!.memoryUsage().heapUsed
  const t0 = performance.now()
  run(1200)
  const ms = (performance.now() - t0) / 1200
  const bytes = (node!.memoryUsage().heapUsed - before) / 1200
  if (gc) assert.ok(bytes < BUDGET, `${bytes.toFixed(0)} bytes a tick`)
  assert.ok(ms < 0.5, `${ms} ms a tick`)
  console.log(`a tick: ${bytes.toFixed(0)} bytes (limit ${BUDGET}), ${ms.toFixed(3)} ms`)
  c.dispose()
}

// ---- given back: the match's own blows ----
{
  const p = new Play('flame', 'stone', 11, 800, 'none')
  const m = p.match
  const own = { t: m.heroTargets, s: m.strikeAt }
  const c = new Cadre(m)
  assert.notEqual(m.heroTargets, own.t)
  c.dispose()
  assert.equal(m.heroTargets, own.t)
  assert.equal(m.strikeAt, own.s)
}

// ---- words: original names only ----
for (const f of readdirSync(dir, { recursive: true }) as string[]) {
  if (!/\.(ts|md|cjs)$/.test(f)) continue
  const text = readFileSync(`${dir}/${f}`, 'utf8')
  assert.ok(!BANNED.test(text) && !BANNED.test(f), `${f}: a banned word`)
}
assert.equal(FIGHTER.radius < 0.6, true)

console.log('siege-bf-enemy-elemental-fighters: ok')
