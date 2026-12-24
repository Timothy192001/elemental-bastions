// Run: node --experimental-strip-types src/bases/city-expansion/wall-gate-reinforcements/wall-gate-reinforcements.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, createFrontWarGate, perimeterFromLayout } from '../../city-details/walls-gates-towers/index.ts'
import { FACTION_IDS } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import {
  BRACES, DROP, gateFrame, GateReinforcements, gateSound, gateToWorld, Portcullis, PORTCULLIS, RAMPART_DROPS, RampartDrop,
  TimberBraces, worldToGate, type DropBody, type DropEvent, type DropHit, type GateEvent, type GateFrame,
} from './index.ts'

const near = (a: number, b: number, by: number, why: string): void => assert.ok(Math.abs(a - b) <= by, `${why}: ${a} against ${b}`)
const F: GateFrame = { x: 0, z: 0, yaw: 0, localX: 0, localZ: 0, half: 5, back: -2, doorTop: 7, front: 1.6, deck: 10.5 }

// ---------- portcullis ----------
/** Runs it until it rests: when each event came, and the lowest and highest it went. */
function winch(p: Portcullis, log: string[], dt: number): { time: number; shares: number[] } {
  const shares: number[] = []
  let time = 0
  while ((p.state === 'lowering' || p.state === 'raising') && time < 20) {
    p.update(dt)
    time += dt
    shares.push(p.share)
  }
  log.push(p.state)
  return { time, shares }
}
{
  const log: string[] = []
  const p = new Portcullis((e) => log.push(e.type))
  assert.equal(p.state, 'raised')
  assert.equal(p.raise(), false, 'it is up already')
  assert.ok(p.lower())
  assert.equal(p.lower(), false)
  const down = winch(p, log, 1 / 60)
  assert.equal(log.join(), ['released', ...Array(PORTCULLIS.teeth - 1).fill('clank'), 'slammed', 'lowered'].join())
  for (let i = 1; i < down.shares.length; i++) assert.ok(down.shares[i] >= down.shares[i - 1] - 1e-9, 'it only goes down')
  // it jumps off the sill, and settles
  p.update(0.1)
  assert.ok(p.share < 1 && p.share > 0.97, `it jumps a little: ${p.share}`)
  p.update(1)
  assert.equal(p.share, 1)
  assert.ok(p.blocks)

  log.length = 0
  p.raise()
  const up = winch(p, log, 1 / 60)
  assert.equal(log.join(), ['released', ...Array(PORTCULLIS.teeth - 1).fill('clank'), 'locked', 'raised'].join())
  assert.ok(up.time > down.time * 1.8, `lifting it is the heavy way: ${up.time} against ${down.time}`)
  assert.ok(up.shares.some((s, i) => i > 0 && s > up.shares[i - 1] + 1e-4), 'it drops back onto the pawl')
  assert.equal(p.share, 0)
  assert.ok(!p.blocks)
}
// each clank comes with the iron on a tooth, whatever the frame rate; the whole way takes as long
for (const dt of [1 / 144, 1 / 60, 1 / 30, 0.25, 30]) {
  const kinds: string[] = []
  const p = new Portcullis((e) => kinds.push(e.type))
  p.lower()
  const { time } = winch(p, [], dt)
  assert.equal(kinds.length, PORTCULLIS.teeth + 1, `dt ${dt}`)
  if (dt < 1) near(time, 2.1, dt + 0.15, `dt ${dt}`)
}
// a change of mind on the way waits for the next tooth, then lets go of the brake again
{
  const log: string[] = []
  const p = new Portcullis((e) => log.push(e.type))
  p.lower()
  for (let i = 0; i < 48; i++) p.update(1 / 60)
  assert.ok(p.share > 0 && p.share < 1)
  assert.ok(p.raise())
  assert.equal(p.state, 'raising')
  let before = p.share
  let jump = 0
  while (p.state === 'raising') {
    p.update(1 / 60)
    jump = Math.max(jump, Math.abs(p.share - before))
    before = p.share
  }
  assert.equal(p.share, 0)
  assert.equal(log.filter((t) => t === 'released').length, 2)
  assert.ok(jump < 0.04, `no jump: ${jump}`)
  // called back before anything moved
  p.lower()
  p.update(0.1)
  p.raise()
  p.update(1)
  assert.equal(p.state, 'raised')
  assert.equal(p.share, 0)
  p.update(NaN)
  p.update(-1)
  assert.equal(p.share, 0)
}

// ---------- barricade ----------
{
  const log: string[] = []
  const b = new TimberBraces((e) => log.push(`${e.type} ${e.piece.id}`))
  const run = (s: number): void => { for (let t = 0; t < s; t += 1 / 60) b.update(1 / 60) }
  b.struck(1)
  assert.equal(log.length, 0, 'nothing there to break')
  b.order(true)
  run(5)
  assert.equal(b.standing, 6)
  assert.equal(log.join(), b.pieces.map((p) => `seated ${p.id}`).join(), 'bars first, then the shores')
  assert.ok(!b.clear)
  log.length = 0
  for (let i = 0; i < 9; i++) b.struck(BRACES.tough / 10)
  assert.equal(b.standing, 6)
  b.struck(BRACES.tough / 10)
  assert.equal(log.join(), 'snapped shore-4')
  b.struck(NaN)
  b.struck(BRACES.tough * 2)
  assert.equal(b.standing, 3)
  // what is whole is taken away from the other end, the broken ones do not hold it up
  b.order(false)
  run(4)
  assert.ok(b.clear)
  assert.equal(log.slice(-3).join(), 'cleared shore-1,cleared bar-high,cleared bar-low')
  b.repair()
  b.order(true)
  run(5)
  assert.equal(b.standing, 6)
  b.struck(5)
  assert.equal(b.standing, 0)
  // a broken shore does not come back by itself
  run(5)
  assert.equal(b.standing, 0)
}

// ---------- the drop ----------
interface Man extends DropBody<number> { foe: boolean }
const man = (id: number, x: number, z: number, more: Partial<Man> = {}): Man => ({ id, x, z, radius: 0.35, hp: 100, foe: true, ...more })
for (const faction of FACTION_IDS) {
  const spec = RAMPART_DROPS[faction]
  // the gate anywhere, turned any way
  const frame: GateFrame = { ...F, x: 12, z: -30, yaw: 2.2 }
  const put = (id: number, x: number, z: number, more: Partial<Man> = {}): Man => ({ ...man(id, 0, 0, more), ...gateToWorld(frame, x, z) })
  const men = [
    put(0, 0, 3), put(1, 4.9, 5), // under it
    put(2, 0, frame.front + spec.reach + 1), put(3, 7, 3), put(4, 0, -4), // too far out, beside, behind the doors
    put(5, 1, 3, { foe: false }), put(6, 1, 3, { hp: 0 }), put(7, 1, 3, { lift: 5 }), // a defender, a dead man, one on a ladder
  ]
  const hits: DropHit<number>[] = []
  const events: DropEvent[] = []
  const drop = new RampartDrop<number>(faction, frame, { onDamage: (h) => hits.push(h), onEvent: (e) => events.push(e) })
  assert.equal(drop.phase, 'ready')
  assert.equal(drop.readiness, 1)
  assert.ok(drop.trigger())
  assert.equal(drop.trigger(), false, 'once')
  let landed = -1
  let t = 0
  for (; drop.phase !== 'ready' && t < 60; t += 1 / 60) {
    drop.update(1 / 60, men, (m) => m.foe)
    if (landed < 0 && hits.length) landed = t + 1 / 60
  }
  near(t, spec.cooldown, 0.05, `${faction} cooldown`)
  near(landed, spec.tip + drop.fall, 0.03, `${faction} lands`)
  if (spec.fall === null) near(drop.fall, Math.sqrt((2 * (F.deck + DROP.over)) / DROP.gravity), 1e-9, 'free fall')
  assert.equal([...new Set(hits.map((h) => h.body))].join(), '0,1', faction)
  const beats = spec.lasts ? 1 + spec.lasts.time / spec.lasts.every : 1
  assert.equal(hits.length, 2 * beats, `${faction} beats`)
  assert.equal(hits[0].damage, spec.damage)
  // the shove is out along the road
  const from = worldToGate(frame, hits[0].fromX, hits[0].fromZ)
  assert.ok(from.z < frame.front, 'it pushes away from the gate')
  assert.equal(events.map((e) => e.type).join(), 'tipped,poured,landed,ready')
  assert.ok(drop.covers({ x: events[2].x, z: events[2].z, radius: 0 }))
  // one long frame does the same
  const again: DropHit<number>[] = []
  const slow = new RampartDrop<number>(faction, frame, { onDamage: (h) => again.push(h) })
  slow.trigger()
  slow.update(60, men, (m) => m.foe)
  assert.equal(again.length, hits.length)
  assert.equal(slow.phase, 'ready')
  assert.ok(spec.cooldown > drop.lands + (spec.lasts?.time ?? 0) + 6, 'the ground is clear before the next')
}

// ---------- on the real gates ----------
{
  const p = worldToGate({ x: 3, z: 4, yaw: 1 }, 9, -2)
  const w = gateToWorld({ x: 3, z: 4, yaw: 1 }, p.x, p.z)
  near(w.x, 9, 1e-9, 'x')
  near(w.z, -2, 1e-9, 'z')
}
const inside = (g: THREE.Group): THREE.Box3 => new THREE.Box3().setFromObject(g)
for (const faction of FACTION_IDS) {
  const gate = createFrontWarGate({ faction, textureSize: 64, detail: 'lite' })
  gate.group.position.set(20, 0, 10)
  gate.group.rotation.y = Math.PI / 2
  const children = gate.group.children.length
  const seen: GateEvent[] = []
  const hurt: DropHit<string>[] = []
  const r = new GateReinforcements<string>(gate, { onDamage: (h) => hurt.push(h), onEvent: (e) => seen.push(e) })
  // turned a quarter: outside is +x now
  const spot = gateToWorld(r.frame, 0, r.frame.front + 2)
  assert.ok(spot.x > 22 && Math.abs(spot.z - 10) < 1e-6, `${faction} stands where its group does`)
  const grille = gate.colliders.find((c) => c.kind === 'portcullis')!
  assert.equal(grille.solid, false)
  assert.equal(r.ward, 1)
  gate.setOpen(1)
  assert.equal(r.brace(true), false, 'not with the doors open')
  gate.setOpen(0)
  assert.ok(r.brace(true))
  r.portcullis.lower()
  r.drop.trigger()
  const foe = { id: 'a', ...spot, radius: 0.35, hp: 100 }
  for (let i = 0; i < 60 * 6; i++) r.update(1 / 60, [foe])
  assert.ok(grille.solid, 'the gate\'s own collider follows')
  near(gate.group.getObjectByName('war-gate-portcullis')!.position.y, 0, 1e-9, 'on the sill')
  near(r.ward, PORTCULLIS.ward * (1 - 6 * BRACES.ward), 1e-9, 'ward')
  assert.ok(!r.doorsFree)
  assert.ok(hurt.length > 0)
  r.braces.struck(0.35)
  for (let i = 0; i < 120; i++) r.update(1 / 60)
  r.visuals.root.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return
    for (const v of o.instanceMatrix.array) assert.ok(Number.isFinite(v), `${faction} instance places`)
  })
  // all of it stays by the gate
  const box = inside(r.visuals.root)
  assert.ok(box.min.y > -1.5 && box.max.y < 14 && box.min.x > 10 && box.max.x < 34, `${faction} ${JSON.stringify(box)}`)
  for (const e of seen) gateSound(e)
  r.dispose()
  assert.equal(gate.group.children.length, children, 'nothing left behind')
  gate.dispose()
}
// in a whole city the gate is one part of many
{
  const city = buildCityPerimeter(perimeterFromLayout(starterBaseLayout('tide', 1), { textureSize: 64, detail: 'lite' }))
  const f = gateFrame(city.colliders)
  near(f.x, 0, 1e-6, 'middle of the front wall')
  near(f.half, 5, 1e-6, 'opening')
  assert.ok(f.z > 40 && f.z < 44 && f.back < 0 && f.front > 0)
  const r = new GateReinforcements(city, { onDamage: () => {} })
  r.update(1 / 60)
  r.dispose()
  city.dispose()
}
console.log('wall-gate-reinforcements: ok')
