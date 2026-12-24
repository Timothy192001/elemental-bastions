// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/faction-siege-bosses/faction-siege-bosses.test.ts
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { BOSS_ATTACKS, SiegeBossFight, inZone, placeZone, type BossAttack, type BossEvent, type BossTarget, type BossZone } from './bossAttackPatterns.ts'
import { BOSS, SIEGE_BOSSES, bossHealth, bossReward, isBossWave, levelOf, type BossReward } from './bossConfig.ts'
import { BONE, BONES, BossRig, FRAMES, hasClip, type RigView } from './bossRig.ts'

const DT = 1 / 60
const hero = (x: number, z: number): BossTarget => ({ id: 'hero', kind: 'hero', x, z, r: 0.4 })
const make = (faction: FactionId, more: Partial<ConstructorParameters<typeof SiegeBossFight>[0]> = {}): SiegeBossFight =>
  new SiegeBossFight({ faction, x: 0, z: 0, seed: 5, ...more })
/** Steps until `stop` says so; every event on the way. */
function run(f: SiegeBossFight, seconds: number, targets: readonly BossTarget[], stop: (e: BossEvent) => boolean = () => false, dt = DT): BossEvent[] {
  const all: BossEvent[] = []
  for (let t = 0; t < seconds; t += dt) {
    const now = [...f.step(dt, targets)]
    all.push(...now)
    if (now.some(stop)) break
  }
  return all
}
const only = (f: SiegeBossFight, a: BossAttack): void => {
  Object.assign(f, { attacks: [{ ...a, phase: 1 }] })
}

// ---- the table ----
for (const id of FACTION_IDS) {
  const attacks = BOSS_ATTACKS[id]
  assert.equal(attacks.length, 3)
  assert.deepEqual(attacks.map((a) => a.phase), [1, 1, 2], `${id}: one is kept for the second half`)
  for (const a of attacks) {
    assert.ok(a.windup * BOSS.enrage.windup >= 0.85, `${a.id}: time enough to see it and walk`)
    assert.ok(a.recover >= 1, `${a.id}: leaves an opening`)
    assert.ok(hasClip(a.id), `${a.id} has a body`)
    // a slam's own disc can be left on foot in the time given (a run is about 7 m/s; 0.3 s to notice)
    const z = a.zones[0]
    if (z.shape === 'disc') assert.ok((z.outer + 0.4) / 7 + 0.3 < a.windup, `${a.id} can be outrun from its middle`)
  }
  assert.ok(SIEGE_BOSSES[id].height > 4.5, `${id} towers over a soldier`)
}
assert.equal(new Set(FACTION_IDS.flatMap((id) => BOSS_ATTACKS[id].map((a) => a.id))).size, 12)

// ---- zones ----
{
  const at = (p: Parameters<typeof placeZone>[0], yaw = 0): BossZone => placeZone(p, 10, 20, yaw)
  const disc = at({ shape: 'disc', ahead: 3, outer: 2 }, Math.PI / 2)
  assert.ok(Math.abs(disc.x - 13) < 1e-9 && Math.abs(disc.z - 20) < 1e-9, 'ahead at yaw 90 degrees is +x')
  assert.ok(inZone(disc, 14.9, 20) && !inZone(disc, 15.1, 20))
  const ring = at({ shape: 'ring', inner: 4, outer: 8 })
  assert.ok(!inZone(ring, 10, 20) && inZone(ring, 10, 26) && !inZone(ring, 10, 28.5), 'the middle of a ring is safe')
  const cone = at({ shape: 'cone', outer: 8, half: 0.5 }, Math.PI)
  assert.ok(inZone(cone, 10, 14) && !inZone(cone, 10, 26) && !inZone(cone, 14, 17), 'a cone hits before it, not behind')
  const lane = at({ shape: 'lane', inner: 2, outer: 9, half: 1 })
  assert.ok(inZone(lane, 10.9, 25) && !inZone(lane, 11.1, 25) && !inZone(lane, 10, 21) && !inZone(lane, 10, 18))
  assert.ok(inZone(ring, 10, 31, 4, true) && !inZone(ring, 10, 31, 4), 'a wall is hit by any touch, a fighter is not')
}

// ---- every attack: told, then hits just those on the marked ground, once ----
for (const id of FACTION_IDS) for (const a of BOSS_ATTACKS[id]) {
  const f = make(id)
  only(f, a)
  const bait = hero(0, f.radius + 0.4 + Math.min(a.reach[1], a.reach[0] + 3))
  const told = run(f, 30, [bait], (e) => e.type === 'telegraph').find((e) => e.type === 'telegraph')
  assert.ok(told?.type === 'telegraph', `${a.id} is told`)
  if (told?.type !== 'telegraph') continue
  const start = f.clock
  assert.equal(told.zones.length, a.zones.length)
  // a crowd standing all over the place, each asked in the first zone that takes it
  const crowd: BossTarget[] = []
  for (let x = -19; x <= 19; x += 1.3) for (let z = -19; z <= 19; z += 1.3) crowd.push({ id: `${x}/${z}`, kind: 'guard', x: f.x + x, z: f.z + z, r: 0.4 })
  crowd.push({ id: 'flier', kind: 'hero', x: told.zones[0].x, z: told.zones[0].z + (told.zones[0].inner + told.zones[0].outer) / 2, r: 0.4, airborne: true })
  const hit = new Map<string | number, number>()
  let landed = -1
  while (f.state === 'windup' || f.pending.length) for (const e of f.step(DT, crowd)) {
    if (e.type === 'impact' && e.first) landed = f.clock - start
    if (e.type === 'hit') hit.set(e.target.id, (hit.get(e.target.id) ?? 0) + 1)
  }
  assert.ok(Math.abs(landed - a.windup) < 0.05, `${a.id} lands when its ring is full (${landed})`)
  assert.ok(hit.size > 0)
  for (const c of crowd) {
    const marked = c.airborne ? 0 : told.zones.filter((q) => inZone(q, c.x, c.z, c.r)).length
    assert.equal(hit.get(c.id) ?? 0, marked, `${a.id}: ${c.id} is hit exactly by the ground that was drawn under it`)
  }
}

// ---- a man who steps off the marked ground is never touched ----
for (const id of FACTION_IDS) {
  const f = make(id, { level: 10 })
  const me = hero(0, 7)
  let zones: readonly BossZone[] = []
  let telegraphs = 0
  let enraged = false
  for (let t = 0; t < 150 && f.alive; t += DT) {
    // (he is given a spot in one go: how fast one can walk out is checked above)
    for (const e of f.step(DT, [me])) {
      if (e.type === 'telegraph') {
        zones = e.zones
        telegraphs++
      }
      if (e.type === 'enraged') enraged = true
      assert.ok(e.type !== 'hit', `${id} touched him off its marks`)
    }
    if (zones.some((q) => inZone(q, me.x, me.z, me.r))) {
      search: for (let r = 1; r < 22; r += 0.5) for (let k = 0; k < 24; k++) {
        const [x, z] = [f.x + Math.sin(k * 0.262) * r, f.z + Math.cos(k * 0.262) * r]
        if (!zones.some((q) => inZone(q, x, z, me.r))) {
          me.x = x
          me.z = z
          break search
        }
      }
    }
    f.hurt((f.maxHp / 90) * DT)
  }
  assert.ok(telegraphs > 12 && enraged, `${id}: a real fight (${telegraphs} attacks)`)
}

// ---- hurting it ----
for (const id of FACTION_IDS) {
  const paid: BossReward[] = []
  const f = make(id, { level: 4, onDefeat: (r) => paid.push(r) })
  assert.equal(f.maxHp, bossHealth(id, 4))
  assert.equal(f.hurt(500), 0, 'nothing touches it while it comes in')
  run(f, BOSS.enter + 0.1, [])
  assert.equal(f.hurt(Number.NaN), 0)
  assert.equal(f.hurt(-5), 0)
  // quick blows break its stance and the attack with it
  run(f, 20, [hero(0, 5)], (e) => e.type === 'telegraph')
  for (let i = 0; i < 14 && f.y <= 0 && f.state === 'windup'; i++) f.hurt(f.maxHp * 0.01)
  assert.equal(f.state, 'broken')
  let now = [...f.step(DT, [])].map((e) => e.type)
  assert.deepEqual(now, ['cancelled', 'broken'])
  assert.equal(f.pending.length, 0, 'nothing comes of a blow that was broken off')
  assert.ok(Math.abs(f.hurt(10) - 10 * BOSS.poise.taken) < 1e-9)
  // half: it roars, once
  f.hurt(f.hp - f.maxHp * 0.49)
  assert.ok(f.enraged && f.state === 'roar')
  now = [...f.step(DT, [])].map((e) => e.type)
  assert.deepEqual(now, ['enraged'])
  // the end: one reward, whatever still hits it
  f.hurt(1e9)
  assert.equal(f.hurt(1e9), 0)
  assert.equal(f.state, 'dying')
  assert.equal(paid.length, 1)
  assert.deepEqual(paid[0].loot, bossReward(id, 4, true, 0).loot)
  const last = run(f, BOSS.dying + 1, [hero(0, 1)]).map((e) => e.type)
  assert.deepEqual(last, ['defeated', 'gone'])
  assert.equal(paid.length, 1)
}
{
  // broken while its later rings still fill up: they are taken back too
  const f = make('stone')
  only(f, BOSS_ATTACKS.stone[2])
  run(f, 30, [hero(0, 7)], (e) => e.type === 'impact')
  assert.ok(f.pending.length === 2)
  f.hurt(f.maxHp * 0.14)
  assert.deepEqual([...f.step(DT, [hero(0, 7)])].map((e) => e.type), ['cancelled', 'broken'])
  // beaten in the air it comes down
  const g = make('gale')
  only(g, BOSS_ATTACKS.gale[0])
  run(g, 30, [hero(0, 9)], (e) => e.type === 'telegraph')
  while (g.y < 3) g.step(DT, [])
  g.hurt(1e9)
  g.step(DT, [])
  assert.ok(g.y > 2)
  run(g, 1, [])
  assert.equal(g.y, 0)
}

// ---- the reward ----
{
  const f = make('flame')
  let r: BossReward | null = null
  Object.assign((f as unknown as { setup: object }).setup, { onDefeat: (x: BossReward) => { r = x } })
  run(f, 30, [hero(0, 5)], (e) => e.type === 'hit')
  f.hurt(1e9)
  assert.equal(r!.flawless, false, 'its slam touched the hero')
  assert.ok(bossReward('flame', 3, true, 9).loot.gold > bossReward('flame', 3, false, 9).loot.gold)
  assert.ok(bossReward('flame', 9, false, 9).loot.gold > bossReward('flame', 3, false, 9).loot.gold)
  assert.deepEqual([levelOf(Number.NaN), levelOf(-3), levelOf(99), levelOf(4.7)], [1, 1, 10, 4])
  assert.deepEqual([1, 2, 3, 0, 4].map((w) => isBossWave(w, 3)), [false, false, true, false, false])
  assert.deepEqual([4, 5, 6, 10].map((w) => isBossWave(w, null)), [false, true, false, true])
}

// ---- the way to the gate, walls, the same fight twice, and any frame rate ----
for (const id of FACTION_IDS) {
  const f = make(id, { goal: { x: 0, z: 25 } })
  const steps = run(f, 25, []).filter((e) => e.type === 'footfall')
  assert.ok(Math.abs(f.z - 25) < 0.6, `${id} reaches the gate (${f.z})`)
  assert.ok(steps.length > 8 && steps.every((e, i) => i === 0 || (e.type === 'footfall' && e.left) !== ((steps[i - 1] as { left: boolean }).left)), 'left, right, left')
  const wall: BossTarget = { id: 'gate', kind: 'wall', x: 0, z: 27, r: 1.5 }
  const blows = run(f, 20, [wall]).filter((e) => e.type === 'hit')
  assert.ok(blows.length > 1 && blows.every((e) => e.type === 'hit' && e.knock === 0 && e.damage > e.attack.damage), `${id} breaks the gate`)

  const story = (dt: number): string[] => {
    const g = make(id, { seed: 11, level: 3 })
    const out: string[] = []
    const me = hero(0, 6)
    for (let i = 0; i < Math.round(60 / dt); i++) for (const e of g.step(dt, [me])) if (e.type === 'telegraph') out.push(e.attack.id)
    return out
  }
  assert.deepEqual(story(DT), story(DT))
  const [slow, quick] = [story(1 / 20).length, story(1 / 120).length]
  assert.ok(Math.abs(slow - quick) <= 2, `${id}: as many attacks at 20 as at 120 a second (${slow}, ${quick})`)
}

// ---- the body: whole, on the ground, and never jumping, in every state ----
for (const id of FACTION_IDS) {
  const f = make(id, { goal: { x: 0, z: 60 } })
  const rig = new BossRig(id)
  const v: RigView = { state: 'enter', at: 0, attack: null, walked: 0, pace: 0, speed: SIEGE_BOSSES[id].speed, enraged: false, y: 0, sinceHurt: 99 }
  const was = rig.pos.map((p) => p.clone())
  const me = hero(0, 0)
  const seen = new Set<string>()
  const tip = new Vector3()
  const pace = BONES.map(() => 0)
  let snap = 0
  let where = ''
  let lowest = 0
  let i = 0
  for (let t = 0; t < 140; t += DT, i++) {
    // (a man who keeps changing his distance, so that it uses all it has)
    me.x = f.x
    me.z = f.z + 3 + (Math.floor(t / 5) % 3) * 3.5
    f.step(DT, t > 12 ? [me] : [])
    if (f.alive) f.hurt((f.maxHp / 95) * DT)
    seen.add(f.attack && f.state !== 'walk' ? f.attack.id : f.state)
    const at = f.state === 'windup' ? f.charge : f.state === 'recover' ? 1 + f.t / f.attack!.recover
      : f.state === 'enter' ? f.t / BOSS.enter : f.state === 'roar' ? f.t / BOSS.enrage.roar : f.state === 'broken' ? f.t / BOSS.poise.broken : f.state === 'dying' ? f.t / BOSS.dying : 0
    Object.assign(v, { state: f.state, at, attack: f.attack?.id ?? null, walked: f.walked, pace: f.pace, enraged: f.enraged, y: f.y, sinceHurt: f.sinceHurt })
    rig.update(DT, v)
    rig.pos.forEach((p, b) => {
      assert.ok(Number.isFinite(p.x + p.y + p.z) && Number.isFinite(rig.rot[b].x + rig.rot[b].w), `${id} ${BONES[b]} at ${f.state}`)
      // a swing may be quick, but it has to gather speed
      const now = i > 0 ? p.distanceTo(was[b]) / DT : 0
      if (now - pace[b] > snap) [snap, where] = [now - pace[b], `${BONES[b]} in ${v.attack ?? v.state} at ${at.toFixed(2)}`]
      pace[b] = now
      was[b].copy(p)
    })
    for (const b of [BONE.footL, BONE.footR, BONE.handL, BONE.handR, BONE.pelvis]) lowest = Math.min(lowest, rig.pos[b].y)
    if (FRAMES[id].tip > 0 && f.alive) {
      tip.set(0, FRAMES[id].tip, 0).applyQuaternion(rig.rot[BONE.weapon]).add(rig.pos[BONE.weapon])
      assert.ok(tip.y > -0.9, `${id}: the weapon stays out of the ground (${tip.y.toFixed(2)} in ${v.attack ?? v.state} at ${at.toFixed(2)})`)
    }
  }
  assert.ok(lowest > -0.02, `${id}: nothing sinks in (${lowest})`)
  assert.ok(snap < 70, `${id}: no joint jumps (${snap.toFixed(1)} m/s, ${where})`)
  for (const a of BOSS_ATTACKS[id]) assert.ok(seen.has(a.id), `${a.id} was used`)
  assert.ok(seen.has('roar') && seen.has('dying') && seen.has('gone'))
}

console.log('faction-siege-bosses tests passed')
