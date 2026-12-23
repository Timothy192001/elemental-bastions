// Trial 2's Fire and Air: the table, the real export's timing, every move against somebody who stands there, the shields
// and walls, and whole duels of every element against every other.
import assert from 'node:assert/strict'
import { press, type BendCtx } from './bending.ts'
import { newAiOut, newBendAi, stepBendAi, type AiSide, type AiView } from './bending-ai.ts'
import { FIGHT, FREES, askedMove, carryFighter, newBendFighter, newCarry, stepFighter, type BendFighter } from './bending-fight.ts'
import { FIRE_AIR, FIRE_AIR_FOLLOW, actsDamage, isFireAir, type FireAirId } from './bending-fireair-moves.ts'
import { BEND_FOLLOW, followWindow } from './bending-follow.ts'
import { bendGuide, keyMove, useBendKit } from './bending-input.ts'
import { BEND_KITS, BEND_MOVES, BEND_ORDER, FAMILY_NAME, WALL_MOVES, defaultPlan, familyMoves, kitFor, markFrame, type BendMoveId } from './bending-moves.ts'
import { bendCues } from './bending-sfx.ts'
import { SIM, newSim, simCtx, stepSim, type BendSim, type SimFighter } from './bending-sim.ts'
import { elOf, keepOut, newBendWorld, stepBendWorld, type BendBody, type BendFx, type BendHit, type BendWorld } from './bending-world.ts'
import { mergeManifests, parseManifest } from './motion-manifest.ts'
import { bookFrom, type PlanClip } from './motion-plans.ts'
import { EXTRAS, extraFor, isRole } from './motion-roles.ts'

const IDS = Object.keys(FIRE_AIR) as FireAirId[]
const DT = 1 / 60
const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE
const ok: BendCtx = { grounded: true, stun: 0, live: true }

// ---- 1. the table
{
  assert.equal(IDS.length, 34)
  for (const el of ['fire', 'air'] as const) {
    const kit = BEND_KITS[kitFor(el)]
    assert.equal(kit.order.length, 21)
    assert.deepEqual(kit.families.map((f) => familyMoves(f).length), [4, 5, 5, 4])
    assert.deepEqual(kit.families.flatMap(familyMoves), kit.order.slice(0, 18))
    assert.deepEqual(kit.order.slice(18), [...kit.signatures])
    for (const id of kit.order) if (id !== 'dodge') assert.ok(elOf(id) === el && kit.families.includes(BEND_MOVES[id].family), id)
    assert.ok(kit.families.every((f) => FAMILY_NAME[f]))
    assert.equal(new Set(kit.order).size, 21)
  }
  assert.equal(new Set(['earth', 'water', 'fire', 'air'].map(kitFor)).size, 4)
  assert.ok(BEND_ORDER.every((id) => !isFireAir(id)), 'the stone kit is as it was')
  for (const id of IDS) {
    const m = BEND_MOVES[id]
    const f = FIRE_AIR_FOLLOW[id]
    assert.ok(m.id === id && m.cost > 0 && m.cost <= 40 && m.cooldown > 0, id)
    for (const [part, plan, acts] of [['move', defaultPlan(id), FIRE_AIR[id].acts], ...(f ? [['follow-up', f.plan, f.acts]] : [])] as [string, ReturnType<typeof defaultPlan>, (typeof FIRE_AIR)[FireAirId]['acts']][]) {
      let was = 0
      for (const [mark, at] of plan.marks) {
        assert.ok(at >= was && at < plan.frames, `${id} ${part}: ${mark} on ${at}`)
        was = at
      }
      assert.ok(plan.cancel > markFrame(plan, plan.marks[0][0]) && plan.cancel <= plan.frames, `${id} ${part}`)
      for (const mark of Object.keys(acts)) assert.ok(plan.marks.some((k) => k[0] === mark), `${id} ${part}: nothing marks ${mark}`)
    }
    if (f) assert.equal(BEND_FOLLOW[id]!.plan, f.plan)
    for (const r of [FIRE_AIR[id].role, f?.role]) if (r) assert.ok(isRole(r) || r in EXTRAS, r)
  }
}

// ---- 2. the real export times every one of them, by the frames its animators marked
{
  type Fs = { readFileSync(p: URL): Uint8Array }
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
  const raw = JSON.parse(new TextDecoder().decode(fs.readFileSync(new URL('../../public/models/forge/animation-manifest.json', import.meta.url))))
  const clips = mergeManifests([parseManifest(raw)]).clips
    .filter((c) => c.seconds)
    .map((c) => ({ ...c, extra: c.role ? null : extraFor(c.name) }) as unknown as PlanClip)
  const { book, made } = bookFrom(clips)
  for (const id of IDS) {
    if (id !== 'air-scooter' && id !== 'air-glide') assert.ok(made.includes(id), `${id} is timed by the export`)
    assert.ok(clips.some((c) => c.name === book[id].clip), `${id}: ${book[id].clip}`)
    assert.deepEqual(book[id].marks.map((m) => m[0]), defaultPlan(id).marks.map((m) => m[0]), id)
    assert.ok(book[id].cooldown === undefined || book[id].cooldown! >= 0.2)
    const next = book[id].next
    if (next) assert.ok(clips.some((c) => c.name === next.clip) && next.marks.length === FIRE_AIR_FOLLOW[id]!.plan.marks.length, `${id}+: ${next.clip}`)
  }
}

// ---- 3. the buttons: the same keys, whoever bends
{
  useBendKit('fire')
  assert.equal(keyMove('Digit1'), 'fire-jabs')
  assert.equal(keyMove('KeyV'), 'dodge')
  assert.ok(bendGuide('keys', 'xbox').some((r) => JSON.stringify(r).includes("Dragon's Breath")))
  useBendKit('air')
  assert.equal(keyMove('KeyF'), 'air-tunnel')
  assert.equal(keyMove('KeyF', 'sky'), 'air-updraft')
  useBendKit('water')
  assert.equal(keyMove('KeyF'), 'tidal-rush')
  useBendKit('earth')
  for (const id of ['tidal-rush', 'ice-prison', 'fire-barrage', 'fire-thunder', 'air-tunnel', 'air-updraft'] as const) {
    assert.ok(FREES.includes(id))
    const f = newBendFighter(1, 0)
    f.state.frozen = 1
    assert.equal(askedMove(f.state, ok, [id], false), 'break-free', `${id} breaks out of the ice`)
  }
}

// ---- 4. each move against somebody who stands there
interface Run { w: BendWorld; f: BendFighter; foe: BendBody; hits: BendHit[]; fx: BendFx[]; kinds: Set<string>; began: string[]; up: number }

function play(id: BendMoveId, d: number, again = false, sec = 5.5, before?: (w: BendWorld, foe: BendBody) => void, each?: (r: Run, t: number) => void): Run {
  const w = newBendWorld(3)
  const f = newBendFighter(1, 0)
  const foe = newBendFighter(2, 1).body
  foe.z = d
  before?.(w, foe)
  const r: Run = { w, f, foe, hits: [], fx: [], kinds: new Set(), began: [], up: 0 }
  const c = newCarry()
  press(f.state, id)
  const p = defaultPlan(id)
  const at = again ? (followWindow(id, p)[0] + 1) / 30 / p.rate : -1
  for (let t = 0; t < sec; t += DT) {
    if (again && t >= at && t - DT < at) press(f.state, id)
    const out = stepFighter(w, f, DT, ok, Math.atan2(foe.x - f.body.x, foe.z - f.body.z), [f.body, foe])
    if (out.started) r.began.push(out.followed ? `${out.started}+` : out.started)
    carryFighter(w, f, DT, 0, 0, foe, c)
    f.body.x += c.vx * DT
    f.body.z += c.vz * DT
    f.body.y = Math.max(0, c.y) + f.air
    r.up = Math.max(r.up, f.body.y)
    stepBendWorld(w, DT, [f.body, foe])
    r.hits.push(...w.hits)
    r.fx.push(...w.fx)
    w.hits.length = w.fx.length = 0
    for (const o of w.things) r.kinds.add(o.kind)
    each?.(r, t)
  }
  return r
}

const sum = (r: Run): number => r.hits.reduce((n, h) => n + h.damage, 0)
{
  for (const id of IDS) {
    const u = FIRE_AIR[id].use
    const d = u ? (u.hold[0] + u.hold[1]) / 2 : 1.8
    for (const again of FIRE_AIR_FOLLOW[id] ? [false, true] : [false]) {
      const r = play(id, d, again)
      const name = `${id}${again ? '+' : ''} at ${d.toFixed(1)} m`
      assert.deepEqual(r.began, again ? [id, `${id}+`] : [id], name)
      assert.ok(r.fx.length > 0 && r.fx.some((e) => bendCues(e).length), `${name} is seen and heard`)
      assert.equal(r.w.things.filter((t) => t.kind !== 'firewall').length, 0, `${name} leaves nothing behind`)
      if (!WALL_MOVES.includes(id) || again) assert.ok(sum(r) > 0, `${name} lands`)
      if (id !== 'air-scooter') assert.ok(sum(r) <= Math.max(120, actsDamage(FIRE_AIR[id].acts)), `${name}: ${sum(r)}`)
      if (VERBOSE) console.log(name.padEnd(34), `${r.hits.length} hits, ${sum(r)} damage`, [...r.kinds].join(' '), r.up > 0.05 ? `up ${r.up.toFixed(1)}` : '')
    }
    if (u) {
      // from as far as its row says it reaches, no further than a stride short; and never at twice that
      assert.ok(sum(play(id, u.reach[1] - 0.4)) > 0, `${id} reaches ${u.reach[1]}`)
      if (u.reach[1] < 7) assert.equal(sum(play(id, u.reach[1] * 2 + 4)), 0, `${id} has an end`)
    }
  }
  // more than one blow where there is more than one
  assert.ok(play('fire-whip', 3).hits.length === 2 && play('air-double', 3.5).hits.length === 2)
  assert.ok(play('fire-finisher', 3).hits.length > 8, 'the breath goes on')
  assert.ok(play('air-hurricane', 6).hits.length >= 4, 'the twister keeps hold')
}

// ---- 5. what each is for
{
  // the vacuum brings them in, the gale sends them away
  const pull = play('air-vacuum', 8).hits[0]
  const push = play('air-push', 5).hits[0]
  assert.ok(pull.dirZ < 0 && pull.knock > 6 && push.dirZ > 0 && push.knock > 14)
  assert.ok(play('air-vacuum', 2).hits[0].knock < 3, 'and never through the caster')

  // a sweep and the fire along the ground go by under somebody in the air
  const up = (_: BendWorld, foe: BendBody): void => void (foe.y = 1.2)
  assert.equal(play('fire-axe', 2.4, false, 3, up).hits.filter((h) => h.kind === 'ringwave').length, 0)
  assert.equal(play('air-leap', 5, false, 3, up).hits.length, 0)
  // ... and the kicks that jump are up there themselves
  for (const id of ['fire-spin', 'air-butterfly', 'air-double', 'air-leap', 'fire-hover', 'air-glide'] as const) assert.ok(play(id, 6).up > 0.4, id)

  // a wall of fire: it stops what flies, lets a body through, and burns it
  const w = play('fire-wall', 9, false, 1.4).w
  const wall = w.things.find((t) => t.kind === 'firewall')!
  assert.ok(wall && wall.phase !== 'end')
  assert.equal(keepOut(w, wall.x, wall.z, 0, 0.4), null)
  const burnt = play('fire-wall', 2.2, false, 4)
  assert.ok(burnt.hits.filter((h) => h.kind === 'firewall').length >= 3)
  assert.equal(play('fire-wall', 9, false, 11).w.things.length, 0, 'it burns down')
  // a wall of wind the same, but it throws out rather than hurts
  const blown = play('air-wall', 2.2, false, 4).hits
  assert.ok(blown.length >= 3 && blown[0].knock > burnt.hits[0].knock && blown[0].damage < burnt.hits[0].damage)
}

/** Two fighters: the first does `a`, the second (from `at` seconds on) `b`. */
function versus(a: BendMoveId, b: BendMoveId, at: number, d: number, sec = 3): { hits: BendHit[]; w: BendWorld } {
  const w = newBendWorld(5)
  const fs = [newBendFighter(1, 0), newBendFighter(2, 1)]
  fs[1].body.z = d
  fs[1].body.yaw = Math.PI
  const bodies = fs.map((f) => f.body)
  const hits: BendHit[] = []
  press(fs[0].state, a)
  for (let t = 0; t < sec; t += DT) {
    if (t >= at && t - DT < at) press(fs[1].state, b)
    fs.forEach((f, i) => stepFighter(w, f, DT, ok, i ? Math.PI : 0, bodies))
    stepBendWorld(w, DT, bodies)
    hits.push(...w.hits)
    w.hits.length = w.fx.length = 0
  }
  return { hits, w }
}
{
  // Air's vortex takes a fireball and gives it back harder than it would have been
  const calm = play('air-deflect', 6).hits[0].damage
  const back = versus('fire-ball', 'air-deflect', 0.35, 8)
  assert.equal(back.hits.filter((h) => h.to === 2).length, 0, 'the ball is caught')
  const given = back.hits.find((h) => h.to === 1)
  assert.ok(given && given.damage > calm + 8, `${given?.damage} against ${calm}`)
  // the whirl shelters from a slab as well, and a wall of stone from lightning
  assert.equal(versus('slab-shot', 'air-shield', 0.1, 9, 1.4).hits.filter((h) => h.to === 2 && h.kind === 'slab').length, 0)
  assert.equal(versus('fire-lightning', 'stone-wall', 0, 8).hits.filter((h) => h.to === 2).length, 0)
  for (const wall of ['air-wall', 'fire-wall'] as const) assert.equal(versus('fire-ball', wall, 0, 9).hits.filter((h) => h.to === 2).length, 0, `${wall} takes a fireball`)
  // the static shield as well, and it goes off after; what comes out of the sky or up from the ground asks no wall
  const static_ = versus('slab-shot', 'fire-static', 0.35, 3.2, 2)
  assert.equal(static_.hits.filter((h) => h.to === 2).length, 0)
  assert.ok(static_.hits.some((h) => h.to === 1 && h.move === 'fire-static'))
  for (const id of ['fire-thunder', 'air-updraft'] as const) {
    const h = versus(id, 'stone-wall', 0, 8).hits.filter((o) => o.to === 2)
    assert.ok(h.length === 1 && h[0].under, id)
  }
  assert.equal(versus('fire-combustion', 'stone-wall', 0, 8, 1.2).hits.filter((h) => h.to === 2).length, 0, 'it bursts on the wall')
}

// ---- 6. whole duels: every element against every other, each side of the field once
const MOVES = (el: 'earth' | 'water' | 'fire' | 'air'): BendMoveId[] =>
  el === 'fire' || el === 'air' ? [...BEND_KITS[el].order, 'break-free'] : [...BEND_ORDER.filter((id) => id === 'dodge' || elOf(id) === el), ...BEND_KITS[kitFor(el as 'earth')].signatures, 'break-free']

function duel(a: 'earth' | 'water' | 'fire' | 'air', b: typeof a, seed: number): BendSim {
  const sim = newSim(seed)
  const ais = [newBendAi('samurai', MOVES(a), seed * 2 + 1), newBendAi('samurai', MOVES(b), seed * 2 + 2)]
  const outs = [newAiOut(), newAiOut()]
  const see = (f: SimFighter): AiSide => ({ x: f.body.x, z: f.body.z, y: f.body.y, yaw: f.body.yaw, vx: f.vx + f.carry.vx, vz: f.vz + f.carry.vz, hp: f.hp / FIGHT.health, grounded: simCtx(f).grounded, stun: f.stun, bend: f.state, el: f.body.el })
  while (sim.winner < 0 && sim.time < SIM.round) {
    for (const i of [0, 1]) {
      const v: AiView = { me: see(sim.fighters[i]), foe: see(sim.fighters[1 - i]), id: i + 1, side: i, things: sim.world.things, time: sim.time, ring: SIM.ring }
      stepBendAi(ais[i], v, DT, outs[i])
    }
    stepSim(sim, DT, [outs[0], outs[1]])
    for (const f of sim.fighters) assert.ok(Number.isFinite(f.body.x + f.body.y + f.body.z + f.hp))
  }
  return sim
}
{
  const N = VERBOSE ? 40 : 14
  const cast: Record<string, number> = {}
  for (const el of ['fire', 'air'] as const) {
    let won = 0
    let all = 0
    for (const foe of ['earth', 'water', 'fire', 'air'] as const) {
      if (foe === el) continue
      let here = 0
      let time = 0
      for (let i = 0; i < N; i++) {
        const swap = i % 2 === 1
        const sim = swap ? duel(foe, el, i + 1) : duel(el, foe, i + 1)
        const me = swap ? 1 : 0
        here += sim.winner === me ? 1 : sim.winner === 1 - me ? 0 : 0.5
        time += sim.time
        for (const c of sim.casts) if (c.by === me) cast[c.follow ? `${c.id}+` : c.id] = (cast[c.follow ? `${c.id}+` : c.id] ?? 0) + 1
      }
      if (VERBOSE) console.log(`${el} v ${foe}: wins ${here} of ${N}, ${(time / N).toFixed(0)} s a round`)
      won += here
      all += N
    }
    assert.ok(won / all > 0.3 && won / all < 0.7, `${el} wins ${won} of ${all}`)
  }
  if (VERBOSE) console.log(Object.entries(cast).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '))
  // whatever has a use, somebody uses
  for (const id of IDS) if (FIRE_AIR[id].use) assert.ok(cast[id] > 0, `${id} is never thrown`)
}

console.log('bending fire and air: ok')
