import assert from 'node:assert/strict'
import { packSound } from '../audio/combat-events.ts'
import { bendCues } from './bending-sfx.ts'
import { dangerOf, windupOf } from './bending-ai.ts'
import { newBend, press, stepBend } from './bending.ts'
import { newBendFighter, stepFighter } from './bending-fight.ts'
import { BEND_KITS, BEND_MOVES, defaultPlan, frameTime, markDelay, markFrame, stanceOf } from './bending-moves.ts'
import { SIGNATURE_CLIPS } from './bending-signature-clips.ts'
import { SIGN, SIGNATURES, SIGNATURE_IDS, SIGNATURE_KITS, isSignature, type SignatureId } from './bending-signature-moves.ts'
import { dragonAt, lanceSpots, mountainAt, mountainFly, serpentAt, signThreat } from './bending-signature-world.ts'
import { bendKit, keyMove, moveKeys, useBendKit } from './bending-input.ts'
import { clearBendWorld, elOf, make, newBendWorld, stepBendWorld, stopMove, type BendFx, type BendHit, type BendThing } from './bending-world.ts'
import { icon } from './bend-icons.ts'
import { defaultPages, pageMoves } from './loadouts.ts'

const DT = 1 / 60
const VERBOSE = !!(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.VERBOSE

interface Run {
  hits: BendHit[]
  fx: BendFx[]
  /** ... each with the second it came at */
  at: number[]
  most: number
}
interface Set {
  z?: number
  /** what the foe does, tick by tick */
  foe?: (b: { x: number; y: number; z: number }, t: number) => void
  wall?: boolean
  secs?: number
  /** ticks a second (60) */
  hz?: number
  stop?: number
}
/** One move thrown at a foe `z` m ahead. */
function play(id: SignatureId, o: Set = {}): Run {
  const w = newBendWorld(11)
  const DT = 1 / (o.hz ?? 60)
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = o.z ?? 5
  const bodies = [a.body, b.body]
  if (o.wall) make(w, 'wall', 'stone-wall', 'earth', b.body, Math.PI, { x: 0, z: b.body.z - 1.9, half: 2.4, deep: 0.45, high: 2.7, hp: 130, maxHp: 130, phase: 'live' })
  press(a.state, id)
  const out: Run = { hits: [], fx: [], at: [], most: 0 }
  for (let t = 0; t < (o.secs ?? 8); t += DT) {
    const stun = o.stop !== undefined && t >= o.stop ? 1 : 0
    if (stun && a.state.id) {
      stopMove(w, 1, id)
      a.state.id = null
    }
    stepFighter(w, a, DT, { grounded: true, stun, live: true }, Math.atan2(b.body.x, b.body.z), bodies)
    stepBendWorld(w, DT, bodies)
    o.foe?.(b.body, t)
    for (const h of w.hits) {
      out.hits.push(h)
      out.at.push(t)
    }
    out.fx.push(...w.fx)
    out.most = Math.max(out.most, w.things.length)
    w.hits.length = w.fx.length = 0
  }
  assert.equal(w.things.filter((t) => t.kind === 'sign').length, 0, `${id} is over in the end`)
  clearBendWorld(w)
  return out
}
const sum = (r: Run): number => r.hits.reduce((n, h) => n + h.damage, 0)

// ---- the table
{
  assert.equal(SIGNATURE_IDS.length, 12)
  for (const el of ['earth', 'water', 'fire', 'air'] as const) {
    const three = SIGNATURE_KITS[el]
    assert.equal(three.length, 3)
    const kit = BEND_KITS[el]
    assert.deepEqual([...kit.signatures], [...three])
    assert.deepEqual(kit.order.slice(-3), [...three])
    useBendKit(el)
    three.forEach((id, i) => {
      assert.equal(elOf(id), el)
      assert.ok(kit.families.includes(BEND_MOVES[id].family))
      assert.deepEqual(moveKeys(id), [['KeyB', 'KeyN', 'KeyM'][i]])
      assert.equal(keyMove(moveKeys(id)[0]), id)
      assert.ok(pageMoves(el).includes(id), 'they can be put on a page')
    })
    // and a new player has them together on one
    assert.ok(defaultPages(el).some((p) => three.every((id) => p.includes(id))))
    assert.equal(bendKit().signatures.length, 3)
  }
  assert.equal(new Set(SIGNATURE_IDS.map(icon)).size, 12)
  assert.equal(new Set(SIGNATURE_IDS.map((id) => BEND_MOVES[id].name)).size, 12)
  assert.equal(stanceOf('hail-lances'), 'ice')
  assert.equal(stanceOf('ball-lightning'), 'spark')
  assert.equal(stanceOf('stone-jaws'), null)
  assert.ok(!isSignature('dodge') && !isSignature(null))
  for (const id of SIGNATURE_IDS) {
    const m = BEND_MOVES[id]
    const p = defaultPlan(id)
    assert.ok(m.cost >= 24 && m.cost <= 32 && m.cooldown >= 6, `${id} is dear`)
    let last = 0
    for (const [mark, f] of p.marks) {
      assert.ok(f > last && f <= p.cancel, `${id}: ${mark}`)
      last = f
    }
    assert.ok(frameTime(p.cancel) / p.rate < 2, `${id} lets go in time`)
    // the controller fires every mark, once and in order
    const s = newBend()
    press(s, id)
    const fired: string[] = []
    for (let t = 0; t < 4 && (t === 0 || s.id); t += DT) for (const k of stepBend(s, DT, { grounded: true, stun: 0, live: true }, 0).marks) fired.push(k.mark)
    assert.deepEqual(fired, p.marks.map(([k]) => k), id)
  }
}

// ---- each one hurts somebody who stands there, and is worth its price
for (const id of SIGNATURE_IDS) {
  const r = play(id)
  const n = sum(r)
  assert.ok(r.hits.length > 0 && n >= 17 && n <= 62, `${id}: ${n.toFixed(1)} damage in ${r.hits.length} blows`)
  assert.ok(r.hits.every((h) => h.to === 2 && h.el === SIGNATURES[id].el))
  assert.ok(r.most <= 3, `${id} is one thing on the field`)
  assert.ok(r.fx.filter((e) => e.kind === 'sign' && e.type !== 'hit').length >= 2, `${id} is built up, and lands`)
  // the blow comes when the computer has been told it does
  const u = SIGNATURES[id].use
  const said = markDelay(defaultPlan(id), u.main) + u.after + (u.speed ? 5 / u.speed : 0)
  const came = r.at[id === 'maelstrom' ? 0 : r.hits.findIndex((h) => h.heavy || h.damage >= 5)]
  assert.ok(Math.abs(came - said) < 0.6, `${id}: told ${said.toFixed(2)} s, came at ${came.toFixed(2)} s`)
  // every beat is heard, once from the pack
  for (const e of r.fx) {
    const cues = bendCues(e)
    if (!(e.type === 'gather' && e.kind === null && e.n)) assert.ok(cues.length > 0 && cues.length <= 3, `${id}: ${e.type} ${e.n}`)
    for (const c of cues) assert.ok(c.size > 0.05 && c.size <= 1.5)
  }
  assert.ok(r.fx.some((e) => e.kind === 'sign' && packSound(e)), `${id} has a sound of the pack`)
}

// ---- all of them can be got away from: whoever runs when it begins to show is not caught by the main blow
for (const id of SIGNATURE_IDS) {
  if (id === 'thunderclap' || id === 'ball-lightning') continue
  const still = sum(play(id))
  const m = SIGNATURES[id]
  const from = markDelay(defaultPlan(id), m.use.main) + 0.12
  const ran = sum(play(id, { foe: (b, t) => { if (t > from) b.x += 8.5 * DT } }))
  assert.ok(id === 'sky-prison' ? ran <= still : ran < still * 0.62, `${id}: ${ran.toFixed(1)} of ${still.toFixed(1)} on somebody who runs`)
}

// ---- walls: what comes from above or below does not care, what is thrown along the ground does
{
  for (const id of ['stone-jaws', 'falling-mountain', 'serpent-tide', 'hail-lances', 'downburst', 'fire-whirl', 'maelstrom', 'magma-rift', 'sky-prison', 'twin-dragons'] as const) {
    assert.ok(sum(play(id, { wall: true })) > 10, `${id} gets past a wall`)
  }
  const clap = play('thunderclap', { wall: true })
  assert.ok(clap.fx.some((e) => e.type === 'block' || e.type === 'break'), 'the clap shakes the wall')
  assert.equal(sum(clap), 0, '... which holds')
  assert.ok(play('ball-lightning', { wall: true }).fx.some((e) => e.type === 'slam'))
  assert.ok(play('falling-mountain', { wall: true }).fx.some((e) => e.type === 'break' && e.move === 'stone-wall') || SIGN.mountain.breaks < 130, 'the boulder flattens it')
}

// ---- what is still on the hands is lost with the move
for (const id of ['falling-mountain', 'serpent-tide'] as const) {
  const r = play(id, { stop: markDelay(defaultPlan(id), 'b2') - 0.1 })
  assert.ok(sum(r) < 8, `${id} was stopped`)
  assert.ok(!r.fx.some((e) => e.type === 'slam'))
}

// ---- each one's own idea
{
  // the clap draws them in, then throws them off
  const clap = play('thunderclap', { z: 4 })
  assert.ok(clap.hits[0].dirZ < -0.9 && clap.hits[0].damage === 0 && clap.hits[1].dirZ > 0.9)
  assert.ok(play('thunderclap', { z: 9 }).hits.find((h) => h.damage)!.damage < clap.hits[1].damage, 'weaker far off')
  // the whirlpool pulls inward until it throws up
  const pool = play('maelstrom', { foe: (b, t) => { if (t < 0.1) b.x = 1.8 } })
  assert.ok(pool.hits.filter((h) => h.launch === 0).length >= 6 && pool.hits.some((h) => h.launch > 8))
  // the lances fall one after the other, the last is the heaviest, and it chills
  const hail = play('hail-lances')
  assert.ok(new Set(hail.at).size >= 3 && hail.hits[hail.hits.length - 1].heavy && hail.hits.every((h) => h.chill > 0))
  assert.ok(hail.hits.reduce((n, h) => n + h.chill, 0) < 5)
  assert.equal(lanceSpots(7).length, SIGN.lances.count)
  // magma goes on burning whoever stays; off the ground it does not
  assert.ok(play('magma-rift').hits.length >= 6)
  assert.ok(play('magma-rift', { foe: (b, t) => { b.y = t > 1.3 ? 1 : 0 } }).hits.length <= 2)
  // the orb goes after them and strikes on its way
  const orb = play('ball-lightning', { z: 4.6, foe: (b) => { b.z += 3.2 * DT } })
  assert.ok(orb.hits.filter((h) => !h.heavy).length >= 2)
  // the prison holds them, then throws
  const cage = play('sky-prison')
  assert.ok(cage.hits.length >= 6 && cage.hits[cage.hits.length - 1].knock > 15)
  assert.ok(play('sky-prison', { foe: (b, t) => { if (t > 0.5) b.x = 4 } }).hits.length === 0, 'nobody in it: nothing')
  // the wall of dust reaches those the column missed
  const dust = play('downburst', { foe: (b, t) => { if (t > 0.6) b.x = 4.4 } })
  assert.ok(dust.hits.length === 1 && dust.hits[0].knock === SIGN.downburst.front.knock)
}

// ---- where the moving ones are: from the hands to the spot, and nowhere near the ground on the way
{
  const t = { x: 0, z: 0, tx: 0, tz: 10, len: 10 } as BendThing
  const first = mountainAt(t, 0)
  const end = mountainAt(t, mountainFly(t))
  assert.ok(Math.abs(first.y - SIGN.mountain.lift) < 0.01 && Math.abs(end.z - 10) < 0.01 && end.y < 1)
  assert.ok(mountainAt(t, mountainFly(t) * 0.45).y > SIGN.mountain.lift, 'it rises first')
  for (const side of [1, -1]) {
    assert.ok(Math.abs(dragonAt(t, side, 1).x) < 0.05 && Math.abs(dragonAt(t, side, 1).z - 10) < 0.05)
    assert.ok(dragonAt(t, side, 0.5).x * side > 2, 'wide round either side')
  }
  assert.ok(serpentAt(t, 0).y > 4 && serpentAt(t, 9).y < 0.5)
}

// ---- the computer sees them coming
for (const id of SIGNATURE_IDS) {
  const w = newBendWorld(3)
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = 5
  press(a.state, id)
  let wind = false
  let seen = 0
  const me = { x: 0, z: 5, y: 0, vx: 0, vz: 0, grounded: true } as unknown as Parameters<typeof dangerOf>[1]
  for (let t = 0; t < 3; t += DT) {
    stepFighter(w, a, DT, { grounded: true, stun: 0, live: true }, 0, [a.body, b.body])
    stepBendWorld(w, DT, [a.body, b.body])
    wind ||= !!windupOf({ x: 0, z: 0, bend: a.state } as unknown as Parameters<typeof windupOf>[0], { x: 0, z: 5 })
    for (const o of w.things) if (dangerOf(o, me)) seen++
    for (const o of w.things) if (signThreat(o)) assert.ok(signThreat(o)!.time >= 0)
  }
  assert.ok(wind, `${id}: read off the body`)
  assert.ok(seen > 3 || id === 'thunderclap', `${id}: seen on the field`)
}

// ---- the bodies: hands where the move wants them, feet on the ground
{
  type Fs = { readFileSync(p: URL): Uint8Array }
  const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs')
  const { readMotion } = await import('./motion-glb.ts')
  const { buildLibrary } = await import('./motion-library.ts')
  const bytes = fs.readFileSync(new URL('../../public/models/rigged/captain_anims.glb', import.meta.url))
  const g = readMotion(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
  const lib = buildLibrary(g.rest!, [{ from: 'game', rest: g.rest!, scale: g.scale, clips: g.clips }])
  assert.equal(SIGNATURE_CLIPS.length, 12)
  for (const s of SIGNATURE_CLIPS) {
    const m = lib.named(s.name)
    assert.ok(m, `${s.name} is posed`)
    assert.equal(m!.clip.frames, SIGNATURES[s.id].plan.frames)
    assert.ok(Math.abs(m!.strike! - frameTime(markFrame(defaultPlan(s.id), SIGNATURES[s.id].use.main))) < 1e-6)
    for (const v of m!.clip.rot) assert.ok(Number.isFinite(v))
    // no joint jumps from one frame to the next
    const { rot, frames } = m!.clip
    const bones = rot.length / frames / 4
    let worst = 0
    let at = ''
    for (let f = 1; f < frames; f++)
      for (let i = 0; i < Math.min(bones, 20); i++) {
        let d = 0
        for (let k = 0; k < 4; k++) d += rot[((f - 1) * bones + i) * 4 + k] * rot[(f * bones + i) * 4 + k]
        const turn = 2 * Math.acos(Math.min(1, Math.abs(d)))
        if (turn > worst) at = `frame ${f}, bone ${i}`
        worst = Math.max(worst, turn)
      }
    if (VERBOSE) console.log(s.name, (worst * 57.3).toFixed(0), at)
    assert.ok(worst < 0.95, `${s.name}: a joint turns ${(worst * 57.3).toFixed(0)} degrees in one frame`)
  }
}
// ---- every beat lands whatever the clock: a beat on a tick exactly was once missed, for the last digit of a sum
for (const id of SIGNATURE_IDS) {
  const usual = sum(play(id))
  for (const hz of [30, 50, 59, 61, 72, 90, 120, 144]) assert.ok(Math.abs(sum(play(id, { hz })) - usual) <= usual * 0.25, `${id} at ${hz} ticks: ${sum(play(id, { hz }))} against ${usual}`)
}

console.log('bending-signature ok')
