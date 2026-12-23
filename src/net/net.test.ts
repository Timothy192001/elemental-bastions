// Online 1v1, the parts without a connection: reading messages, input frames, the picture between two snapshots.

import assert from 'node:assert/strict'
import { NET, PROTOCOL, cleanName, makeCode, parseClient, parseLobby, readCode, secureBelow, type FighterSnap, type SnapMsg } from './protocol.ts'
import { InputBuffer } from './input-buffer.ts'
import { LERP, SnapBuffer, mixAngle } from './interpolate.ts'
import { invitedTo, inviteLink } from './config.ts'

// ---- codes and links

for (let i = 0; i < 50; i++) {
  const c = makeCode(secureBelow)
  assert.equal(readCode(c), c)
}
assert.equal(readCode(' abc-d23 '), 'ABCD23')
for (const bad of ['', null, 'ABC', 'ABCDEFG', 'ABCD0O', '../../', 'ABCDEF1']) assert.equal(readCode(bad), null, String(bad))
const link = inviteLink('ABCD23', 'https://x.github.io/elemental-bastions/?duel=OLD#a')
assert.equal(link, 'https://x.github.io/elemental-bastions/?duel=ABCD23')
assert.equal(invitedTo(new URL(link).search), 'ABCD23')
assert.equal(invitedTo('?x=1'), null)

// ---- what a page may say

const hello = { t: 'hello', v: PROTOCOL, name: 'Tomoe', el: 'fire', mode: 'friend', create: true, rounds: 1, token: '' }
assert.deepEqual(parseClient(JSON.stringify(hello)), hello)
assert.equal(parseClient(JSON.stringify({ ...hello, el: 'gold' })), null)
const input = (f: object): unknown => parseClient(JSON.stringify({ t: 'input', f: [f] }))
assert.deepEqual(input({ s: 1, x: 3, z: 4, sp: true }), { t: 'input', f: [{ s: 1, x: 0.6, z: 0.8, sp: true, g: false }] }, 'a stick is never longer than 1')
for (const bad of [{ s: 0, x: 0, z: 0 }, { s: 1.5, x: 0, z: 0 }, { s: 1, x: '1', z: 0 }, { s: 1, x: null, z: 0 }, { s: 1, x: 0, z: 0, m: 'constructor' }, { s: 1, x: 0, z: 0, m: 'nuke' }, { s: 1, x: 0, z: 0, st: 'lava' }, null, 7]) {
  assert.equal(input(bad as object), null, JSON.stringify(bad))
}
assert.equal(parseClient(JSON.stringify({ t: 'input', f: Array.from({ length: NET.maxFrames + 1 }, (_, i) => ({ s: i + 1, x: 0, z: 0 })) })), null)
for (const bad of ['', '{', '[]', 'null', '7', '{"t":"win"}', new Uint8Array(3), undefined, `{"t":"ping","c":1,"x":"${'a'.repeat(NET.maxMessage)}"}`]) assert.equal(parseClient(bad), null)
assert.equal(parseLobby('{"t":"queue","v":1}'), null)
assert.equal(cleanName('<b>  Oda \n Nobunaga the Great'), 'b Oda Nobunaga t')
assert.equal(cleanName('<>'), 'Samurai')
assert.equal(cleanName(4), 'Samurai')

// ---- input frames

{
  const b = new InputBuffer()
  b.held.x = 1
  b.move('slab-shot')
  b.jump()
  const f = b.take(0)
  assert.equal(f.length, 2, 'two buttons, two frames')
  assert.deepEqual([f[0].s, f[0].m, f[0].j, f[1].s, f[1].m, f[1].j, f[1].x], [1, 'slab-shot', undefined, 2, undefined, true, 1])
  assert.equal(b.take(33).length, 1, 'what is held goes out every time')
  assert.equal(b.unanswered, 3)
  b.ack(2, 80)
  assert.equal(b.unanswered, 1)
  assert.equal(b.delay, 80)
  b.punch()
  b.resume(40)
  assert.deepEqual(b.take(100).map((x) => [x.s, x.p]), [[41, undefined]], 'after a new connection: on from there, nothing old')
  for (let i = 0; i < 20; i++) b.punch()
  assert.ok(b.take(0).length <= 4)
}

// ---- the picture

const body = (x: number, over: Partial<FighterSnap> = {}): FighterSnap => ({ x, z: 0, y: 0, vx: 10, vz: 0, yaw: 0, hp: 220, sta: 100, stance: 'water', m: null, fr: 1, fo: false, n: 0, g: false, ice: 0, stun: 0, ...over })
const snap = (ms: number, x: number, over: Partial<SnapMsg> = {}): SnapMsg => ({ t: 'snap', ms, ph: 'fight', round: 1, wins: [0, 0], left: 90, f: [body(x), body(5)], th: [], ev: [], ack: 0, cd: {}, ping: [0, 0], hold: null, ...over })

assert.ok(Math.abs(mixAngle(3, -3, 0.5) - Math.PI) < 1e-9, 'the short way round')
{
  // a body at 10 m/s, 20 snapshots a second, looked at 60 times a second: it never stops, jumps or goes back
  const b = new SnapBuffer()
  assert.equal(b.view(0), null)
  const shown: number[] = []
  let punches = 0
  let next = 0
  for (let t = 0; t < 2000; t += 1000 / 60) {
    while (next * 50 + 40 <= t) {
      b.push(snap(next * 50, next * 0.5 - 7, { ev: next % 10 === 0 ? [{ k: 'punch', by: 0, n: 0 }] : [] }), next * 50 + 40)
      next++
    }
    const v = b.view(t)
    if (!v) continue
    punches += v.ev.length
    assert.equal(v.late, false)
    if (t > 300) shown.push(v.f[0].x)
  }
  for (let i = 1; i < shown.length; i++) {
    const d = shown[i] - shown[i - 1]
    assert.ok(d > 0.12 && d < 0.21, `a step of ${d}`)
  }
  assert.equal(punches, 4, 'each event once')
  // ... then nothing comes any more: a little further, and it stands
  const last = b.latest!.f[0].x
  const at = (t: number): number => b.view(t)!.f[0].x
  const x = at(4000)
  assert.ok(x > last && x <= last + 10 * (LERP.guess / 1000) + 1e-9)
  assert.equal(at(5000), x)
  assert.equal(b.view(5000)!.late, true)
}
{
  // a new round puts both back at their marks: no slide across the field
  const b = new SnapBuffer()
  b.push(snap(0, 7), 0)
  b.push(snap(50, -7), 50)
  const x = b.view(LERP.least + 25)!.f[0].x
  assert.equal(x, 7)
}
{
  // a connection that delivers in bunches is shown further in the past
  const b = new SnapBuffer()
  for (let i = 0; i < 40; i++) b.push(snap(i * 50, 0), 1000 + Math.ceil(i / 4) * 200)
  assert.ok(b.delay > LERP.least + 40 && b.delay <= LERP.most, `${b.delay}`)
}

console.log('net: messages, input frames and interpolation ok')
