// From the game to the motion graph: node --experimental-strip-types src/game/motion-drive.test.ts
import assert from 'node:assert/strict'
import { CUT_HIT } from './attack-flow.ts'
import type { CaptainState } from './captain.ts'
import { COMBOS } from './combo.ts'
import type { ElementId } from './elements.ts'
import { ENDING, END } from './finisher.ts'
import { HEAVY, SURGE_MOVE } from './heavy.ts'
import { COMBO_EXTRA, COMBO_ROLE, DRIVE, hitStrength, HOLD, KATA_EXTRA, KATA_ROLE, LEG_ROLES, MotionDrive, evadeRole, handShape, kataRole, landingFall, needsLegs, ownLegs, strikePlan, strikeTime } from './motion-drive.ts'
import { blankClip } from './motion-clip.ts'
import type { MotionBody } from './motion-body.ts'
import { EXTRAS, ROLES, isRole, type RoleId } from './motion-roles.ts'
import type { MotionClip, MotionEvent, MotionInput, MotionLibrary, MotionPlace } from './motion-types.ts'
import { ART_CLIP, BEND_CLIP, KATA_HIT, KIT_CLIP, SIG_CLIP } from './move-anim.ts'
import { MOVE } from './move.ts'
import { REACT } from './react.ts'
import { TECH } from './techniques.ts'

const ELS: ElementId[] = ['earth', 'water', 'fire', 'air']
const near = (a: number, b: number, by: number, say: string): void => assert.ok(Math.abs(a - b) <= by, `${say}: ${a.toFixed(4)} against ${b.toFixed(4)}`)

// ---- every kata and combo of the game has a role

const names = new Set<string>([...Object.keys(KATA_HIT), ...Object.values(SIG_CLIP), ...Object.values(ART_CLIP), ...Object.values(TECH.clip), 'Punch_Cross', 'Melee_Hook'])
for (const el of ELS) {
  for (const c of Object.values(BEND_CLIP[el])) names.add(c)
  for (const c of Object.values(KIT_CLIP[el])) if (c) names.add(c)
  names.add(HEAVY.neutral[el].clip)
  names.add(SURGE_MOVE.clip[el])
  names.add(END[el].clip)
}
for (const n of names) for (const el of ELS) assert.ok(isRole(kataRole(n, el) ?? ''), `${n} has no role for ${el}`)
for (const [n, r] of Object.entries(KATA_ROLE)) for (const id of typeof r === 'string' ? [r] : Object.values(r)) assert.ok(isRole(id), `${n}: ${id}`)
for (const el of ELS) {
  assert.equal(COMBO_ROLE[el].length, COMBOS[el].length)
  for (const r of COMBO_ROLE[el]) assert.ok(isRole(r), r)
  assert.equal(new Set(COMBO_ROLE[el]).size >= 4, true, `${el}: the blows differ`)
  // (with the kicks the export brings, all five do)
  assert.equal(new Set(COMBO_ROLE[el].map((r, i) => COMBO_EXTRA[el]?.[i] ?? r)).size, 5, `${el}: five different blows`)
}
for (const [, role] of Object.values(HOLD)) assert.ok(isRole(role), role)
for (const r of LEG_ROLES) assert.ok(isRole(r) || r in EXTRAS, r)
for (const t of [KATA_EXTRA, COMBO_EXTRA]) for (const el of ELS) for (const [k, id] of Object.entries(t[el] ?? {})) assert.ok(id in EXTRAS && (t === COMBO_EXTRA || kataRole(k, el)), `${el} ${k}: ${id}`)
assert.equal(kataRole('Kata_Unheard', 'fire'), null)
assert.ok(ENDING.grounded.time > 0)

// a kick keeps its legs, a palm leaves them to the walk
assert.ok(needsLegs('fire.kick') && needsLegs('Kata_FrontKick') && needsLegs('earth.stomp'))
assert.ok(!needsLegs('water.jet') && !needsLegs('Kata_Punch') && !needsLegs('fire.jab.l'))
// hands: jabs close, the elements are shaped open
assert.equal(handShape('fire.jab.l'), 'fist')
assert.equal(handShape('water.jet'), 'palm')
assert.equal(handShape('Kata_Punch'), 'fist')
assert.equal(handShape('Kata_Palm'), 'palm')
assert.equal(handShape('stone.ride.surf'), 'loose')

// ---- a strike lands when the game's does, and the clip never runs back, skips or races

for (const strike of [0, 0.05, 0.1, 0.27, 0.53, 1.03]) {
  for (const lead of [0.05, 0.1, 0.17, 0.3, 0.62]) {
    for (const total of [0, 0.45, 0.95]) {
      const length = strike + 0.6
      const p = strikePlan(strike, length, lead, total)
      near(strikeTime(p, lead), strike, 1e-6, `strike ${strike} at ${lead}`)
      let was = strikeTime(p, 0)
      const dt = 1 / 240
      for (let t = dt; t < 2; t += dt) {
        const x = strikeTime(p, t)
        assert.ok(x >= was - 1e-9, 'never backwards')
        assert.ok(x >= 0 && x <= length + 1e-9, 'inside the clip')
        assert.ok((x - was) / dt <= DRIVE.pace[1] * (1 + DRIVE.whip) + 1e-6, `pace ${((x - was) / dt).toFixed(2)} (strike ${strike}, lead ${lead}, total ${total})`)
        was = x
      }
      if (total) assert.ok(p.over <= Math.max(total, lead + 0.03) + 1e-9)
      else near(strikeTime(p, p.over), length, 1e-6, 'a cast plays out')
    }
  }
}
// a long wind-up is cut, not rushed; a short one waits
assert.ok(strikePlan(1.03, 1.6, 0.2).from > 0.6)
assert.ok(strikePlan(0.1, 0.5, 0.4).wait > 0.2)

// ---- one fighter

const clipOf = (name: string, seconds: number, strike: number, fingers = false): MotionClip => {
  const clip = blankClip(name, Math.round(seconds * 30) + 1, false)
  clip.fingers = fingers
  return { role: null, clip, from: 'game', feet: {} as MotionClip['feet'], fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, strike }
}
/** A library whose `real` roles strike at 40% of their length, with every kata of the game beside them. */
function library(real: readonly RoleId[] = []): MotionLibrary & { version: number } {
  const roles = new Map(ROLES.map((r) => [r.id, { ...clipOf(r.id, r.seconds, r.seconds * 0.4), role: r.id }]))
  const katas = new Map([...names, 'Kata_Horse_Loop', 'Kata_Charge_Air_Loop', 'Kata_Fly_Jet_Loop'].map((n) => [n, clipOf(n, 0.9, KATA_HIT[n] ?? 0.27)]))
  return { rest: {} as MotionLibrary['rest'], version: 1, get: (r) => roles.get(r)!, named: (n) => katas.get(n) ?? null, real: (r) => real.includes(r), extra: () => null }
}
interface Heard {
  body: MotionBody
  events: MotionEvent[]
  input: MotionInput
  place: MotionPlace | null
}
function listener(lib: MotionLibrary): Heard {
  const h: Heard = { body: null as unknown as MotionBody, events: [], input: null as unknown as MotionInput, place: null }
  h.body = {
    lib,
    event: (e: MotionEvent) => h.events.push(e),
    update: (_: number, i: MotionInput, p: MotionPlace) => {
      h.input = i
      h.place = p
    },
  } as unknown as MotionBody
  return h
}
/** `makeCaptainState` as captain.ts has it (that file needs a browser). */
const standing = (): CaptainState => ({
  alive: true, speed: 0, grounded: true, vy: 0, dodging: false, dodgeAir: false, dodgeDur: 0.38, dodgeRoll: true, dodgeRolled: false, dodgeX: 0, dodgeZ: 1,
  guardHits: 0, parries: 0, blocking: false, stunned: false, hurt: false, comboStep: -1, comboT: 0, comboDur: 0.5, jumped: false, doubleJumped: false, flipped: false, flipDir: 'front', pounding: false, landed: false,
  heavyLanding: false, crouching: false, landImpact: 0, landKind: 'soft', dodged: false, charging: false, cast: '', castLead: 0.1, flying: '', lookYaw: 0, foeDist: Infinity,
  gustX: 0, gustZ: 0, hits: 3, hitSide: 'front', hitWeight: 0.3, downT: -1, recoils: 1, staggers: 2, staggerLen: 0, staggered: false, dashT: -1, dashBack: false, twist: 0, flightT: -1,
  turnRate: 0, tumble: -1, backpedal: false, sliding: false, bend: null, groundAt: null, baseY: 0,
})

// every kata lands on its lead at any frame rate, for every bender, on an exported clip or on the kata itself
for (const real of [[], ROLES.map((r) => r.id)] as RoleId[][]) {
  const lib = library(real)
  for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
    for (const el of ELS) {
      for (const n of names) {
        for (const lead of [0.1, 0.34, 0.62]) {
          const h = listener(lib)
          const d = new MotionDrive(h.body, el)
          const s = standing()
          d.update(dt, s)
          s.cast = n
          s.castLead = lead
          let before = 0
          let at = -1
          let strike = -1
          for (let t = 0; t < 2.5; t += dt) {
            d.update(dt, s)
            s.cast = ''
            const m = h.input.move
            if (t === 0) {
              assert.ok(m, `${n} shows at once`)
              strike = (isRole(m!.clip) ? lib.get(m!.clip) : lib.named(m!.clip)!).strike
              before = m!.t
            }
            if (!m) break
            assert.ok(m.t >= before - 1e-9)
            before = m.t
            if (at < 0 && m.t >= strike - 1e-6) at = t
          }
          near(at, lead, dt * 1.01, `${el} ${n} (${real.length ? 'exported' : 'kata'}, ${Math.round(1 / dt)} fps) lands`)
        }
      }
    }
  }
}

// an export with kicks beside the 100: every kick of every element's chain is one of them, and lands on time
for (const [el, id, blow] of ELS.flatMap((e) => Object.entries(COMBO_EXTRA[e]!).map(([n, x]) => [e, x, +n] as const))) {
  const plain = library(COMBO_ROLE[el])
  const kick = { ...plain.get('fire.kick'), role: null, strike: 0.2, fx: [{ t: 0.2, name: 'pivot' }, { t: 0.55, name: 'big dust' }, { t: 0.55, name: id.startsWith('fire') ? 'fire_kick' : 'wind_kick' }] }
  const h = listener({ ...plain, extra: (x) => (x === id ? kick : null) })
  const d = new MotionDrive(h.body, el)
  const s = standing()
  d.update(1 / 60, s)
  const hit = COMBOS[el][blow]
  s.comboStep = blow
  assert.equal(hit.limb, 'foot', `${el} ${blow}: a kick where the rules have one`)
  s.comboDur = hit.dur
  let landed = -1
  for (let t = 0; t < hit.dur; t += 1 / 60) {
    s.comboT = t
    d.cut = { clip: 'Kata_FrontKick', to: 0.6 }
    d.update(1 / 60, s)
    assert.equal(h.input.move!.clip, id)
    if (landed < 0 && h.input.move!.t >= 0.55 - 1e-6) landed = t
  }
  near(landed, hit.hitAt, 1 / 59, `${el}'s kick`)
}

// every blow of every combo lands with the game's own hit, and a new blow is a new move
for (const el of ELS) {
  const lib = library(COMBO_ROLE[el])
  const h = listener(lib)
  const d = new MotionDrive(h.body, el)
  const s = standing()
  d.update(1 / 60, s)
  let serial = -1
  COMBOS[el].forEach((hit, step) => {
    s.comboStep = step
    s.comboDur = hit.dur
    let landed = -1
    for (let t = 0; t < hit.dur; t += 1 / 60) {
      s.comboT = t
      d.cut = { clip: 'Kata_Punch', to: 0.48 }
      d.update(1 / 60, s)
      const m = h.input.move!
      if (t === 0) {
        assert.equal(m.clip, COMBO_ROLE[el][step])
        assert.notEqual(m.serial, serial)
        serial = m.serial
      }
      if (landed < 0 && m.t >= lib.get(COMBO_ROLE[el][step]).strike - 1e-6) landed = t
    }
    near(landed, hit.hitAt, 1 / 59, `${el} blow ${step + 1}`)
  })
  s.comboStep = -1
  d.update(1 / 60, s)
  assert.equal(h.input.move, null, 'the combo over, the body is free')
}
{
  // a bot's single swing lands when the game says, not at its element's share of it
  const lib = library(['earth.gauntlets.hook'])
  const h = listener(lib)
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  d.update(1 / 60, s)
  s.comboStep = 0
  s.comboDur = DRIVE.swing.dur
  s.comboT = DRIVE.swing.hitAt
  d.update(1 / 60, s)
  near(h.input.move!.t, lib.get('earth.gauntlets.hook').strike, 1e-6, "a bot's blow")
}
{
  // where the export brings no jab the game's own cut plays
  const h = listener(library())
  const d = new MotionDrive(h.body, 'fire')
  const s = standing()
  d.update(1 / 60, s)
  s.comboStep = 1
  s.comboDur = 0.5
  d.cut = { clip: 'Punch_Cross', to: 0.6 }
  d.update(1 / 60, s)
  assert.equal(h.input.move!.clip, 'Punch_Cross')
  s.comboT = (COMBOS.fire[1].hitAt / COMBOS.fire[1].dur) * s.comboDur
  d.update(1 / 60, s)
  near(h.input.move!.t, CUT_HIT.Punch_Cross, 1e-6, 'struck where that clip strikes')
  s.comboT = s.comboDur
  d.update(1 / 60, s)
  assert.ok(h.input.move!.t <= 0.6 + 1e-9, 'and not on into its next blow')
}

// going any way while it faces another: the figure's own left and forward, read off its node
const DT = 1 / 60
/** a figure's world matrix: where it stands, the way it faces, how large it is drawn */
const node = (x: number, y: number, z: number, yaw: number, k = 1): number[] => {
  const s = Math.sin(yaw) * k
  const c = Math.cos(yaw) * k
  return [c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, x, y, z, 1]
}
{
  const h = listener(library())
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  const go = (x: number, z: number, yaw: number, k = 1): MotionInput => {
    d.follow(node(x, 0, z, yaw, k), DT)
    d.update(DT, s)
    return h.input
  }
  // facing +x, carried along +z at 3 m/s: to its own right
  go(1, 2, Math.PI / 2)
  let i = go(1, 2.05, Math.PI / 2)
  near(i.vx, -3, 1e-6, 'to its right')
  near(i.vz, 0, 1e-6, 'not forward')
  near(i.wishX, -1, 1e-6, 'and that is where it wants to go, when nobody says')
  i = go(1.1, 2.05, Math.PI / 2)
  near(i.vz, 6, 1e-6, 'forward')
  assert.equal(i.sprint, false)
  d.wish(1, 0, true)
  i = go(1.2, 2.05, Math.PI / 2)
  near(i.wishZ, 1, 1e-6, 'told to go forward')
  assert.equal(i.sprint, true)
  d.wish(0, 0)
  i = go(1.25, 2.05, Math.PI / 2)
  near(Math.hypot(i.wishX, i.wishZ), 0, 1e-9, 'told to stand while it still slides')
  near(i.vz, 3, 1e-6, 'the slide is still told')
  // put somewhere else: that is no run
  h.events.length = 0
  i = go(30, -8, 0)
  near(Math.hypot(i.vx, i.vz), 0, 1e-9, 'no speed from being moved')
  assert.deepEqual(h.events, [{ kind: 'reset' }])
}
{
  // drawn smaller, its own metres are shorter: the ground goes by faster under it, slopes and heights fit
  const h = listener(library())
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  s.groundAt = (x, z) => x * 0.5 + z
  d.follow(node(8, 0, 4, 0, 0.8), DT)
  d.update(DT, s)
  d.follow(node(8, 0, 4.04, 0, 0.8), DT)
  d.update(DT, s)
  near(h.input.vz, (0.04 / 0.8) * 60, 1e-6, 'speed in its own metres')
  near(h.place!.x, 10, 1e-6, 'place')
  near(h.place!.ground(10, 5), (8 * 0.5 + 4) / 0.8, 1e-6, 'ground')
  // a hit's squash is no other size
  d.follow(node(8, 0, 4.04, 0, 0.78), DT)
  near(d.place.x, 10, 1e-6, 'the ground does not move under a squashed figure')
}

// arm moves leave the legs to the walk, kicks keep them, standing the move has the whole body
{
  const run = (kata: string, v: number): number => {
    const h = listener(library())
    const d = new MotionDrive(h.body, 'fire')
    const s = standing()
    for (let i = 0; i < 3; i++) {
      d.follow(node(0, 0, v * DT * i, 0), DT)
      if (i === 2) s.cast = kata
      s.castLead = 0.3
      d.update(DT, s)
    }
    return h.input.move!.legs
  }
  assert.equal(run('Kata_Punch', 5), 1)
  assert.equal(run('Kata_Punch', 0), 0)
  assert.equal(run('Kata_FrontKick', 5), 0)
}

// what happens is told once, and nothing from before the body was there
{
  const h = listener(library())
  const d = new MotionDrive(h.body, 'water')
  const s = standing()
  const go = (): MotionEvent[] => {
    h.events.length = 0
    d.follow(node(0, 0, 0, 0), DT)
    d.update(DT, s)
    return [...h.events]
  }
  assert.deepEqual(go(), [], 'old hits stay unseen')
  s.hits++
  s.hitSide = 'left'
  assert.deepEqual(go(), [{ kind: 'hit', side: 'left', strength: hitStrength(0.3) }])
  assert.deepEqual(go(), [])
  s.hits++
  s.staggers++
  s.staggerLen = 0.9
  s.staggered = true
  s.hitSide = 'front'
  assert.deepEqual(go(), [{ kind: 'knockback', seconds: 0.9 }], 'a stagger reels back')
  s.staggered = false
  s.recoils++
  assert.equal(go()[0]?.kind, 'blocked', 'a blade off a block')
  s.guardHits++
  s.blocking = true
  assert.equal(go()[0]?.kind, 'blocked')
  assert.equal(h.input.guard, true)
  s.parries++
  assert.deepEqual(go()[0], { kind: 'blocked', side: 'front', strength: 0.4, parry: true })
  s.blocking = false
  s.hits++
  s.downT = 0
  const fell = go()
  assert.equal(fell.length, 1)
  const { fall, lie, rise } = REACT.down
  assert.deepEqual(fell[0], { kind: 'knockdown', lie, seconds: fall + lie + rise }, 'down for as long as the game says')
  s.downT = 0.2
  assert.deepEqual(go(), [], 'down once')
  s.downT = -1
  go()
  // a blow that throws it off its feet: told once, with the hit that did it
  s.hits++
  s.staggers++
  s.grounded = false
  s.vy = 5
  assert.deepEqual(go().map((e) => e.kind), ['knockback', 'flung'])
  s.vy = 4
  assert.deepEqual(go(), [])
  s.vy = 0
  s.grounded = true
  go()
  s.jumped = true
  s.vy = 7
  assert.deepEqual(go(), [{ kind: 'jump' }], 'its own jump right after a blow is a jump')
  s.jumped = false
  s.vy = 0
  s.grounded = false
  s.doubleJumped = true
  assert.deepEqual(go(), [{ kind: 'jump', again: true }], 'the boost: up again, no flip')
  s.doubleJumped = false
  s.flipped = true
  assert.deepEqual(go(), [{ kind: 'jump', again: true, flip: true }])
  s.flipped = false
  s.grounded = true
  s.landed = true
  s.landImpact = 0.5
  assert.deepEqual(go(), [{ kind: 'land', fall: 0.5 * MOVE.hardLandSpeed, roll: false }])
  s.landed = false
  // a step to its left (world +x while it faces +z)
  s.dodged = s.dodging = true
  s.dodgeRoll = false
  s.dodgeX = 1
  s.dodgeZ = 0
  s.dodgeDur = 0.22
  assert.deepEqual(go(), [{ kind: 'evade', role: 'dash.l', seconds: 0.22 }])
  s.dodged = s.dodging = false
  s.dashT = 0
  s.dashBack = true
  assert.deepEqual(go(), [{ kind: 'evade', role: 'dash.b', seconds: MOVE.dashTime }])
  s.dashT = 0.1
  assert.deepEqual(go(), [])
  s.dashT = -1
  s.stunned = true
  for (let i = 0; i < 30; i++) go()
  s.stunned = false
  go()
  s.alive = false
  assert.deepEqual(go(), [{ kind: 'die' }])
  assert.deepEqual(go(), [])
  s.alive = true
  assert.deepEqual(go(), [{ kind: 'reset' }])
}
assert.equal(evadeRole(0, true), 'land.roll')
assert.equal(evadeRole(Math.PI, true), 'backflip')
assert.equal(evadeRole(-1.5, true), 'dodge.spin')
assert.equal(evadeRole(-1.5, false), 'dash.r')
assert.ok(landingFall({ landImpact: 0.5, landKind: 'runout' }) < landingFall({ landImpact: 0.5, landKind: 'soft' }))
assert.ok(landingFall({ landImpact: 0.1, landKind: 'heavy' }) > MOVE.hardLandSpeed)

// the bending moves run on the game's own clock, and one broken by a blow stays broken
{
  const h = listener(library())
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  d.update(1 / 60, s)
  s.bend = { clip: 'earth.wall', t: 0.4, serial: 7, lift: 0.1, legs: 0.6 }
  d.update(1 / 60, s)
  const m = h.input.move!
  assert.deepEqual([m.clip, m.t, m.legs, m.lift], ['earth.wall', 0.4, 0.6, 0.1])
  const { serial } = m
  s.bend.t = 0.5
  d.update(1 / 60, s)
  assert.equal(h.input.move!.serial, serial)
  s.staggers++
  s.staggered = true
  d.update(1 / 60, s)
  assert.equal(h.input.move, null, 'broken by the blow')
  s.bend.serial = 8
  d.update(1 / 60, s)
  assert.notEqual(h.input.move, null, 'the next one shows')
  assert.notEqual(h.input.move!.serial, serial)
}

// a slab ridden round a bend: the lean the export brings, on the same beat of the loop, without a new start
{
  const lib = library(['stone.ride.surf', 'stone.ride.leanL', 'stone.ride.leanR'])
  const h = listener(lib)
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  d.update(1 / 60, s)
  const ride = (clip: string, lean: number): string => {
    s.bend = { clip, t: 0.5, serial: 3, lift: 0.2, lean }
    d.update(1 / 60, s)
    return h.input.move!.clip
  }
  assert.equal(ride('stone.ride.surf', 0), 'stone.ride.surf')
  const { serial } = h.input.move!
  assert.equal(ride('stone.ride.surf', 0.3), 'stone.ride.surf')
  assert.equal(ride('stone.ride.surf', 0.6), 'stone.ride.leanL')
  assert.equal(h.input.move!.serial, serial)
  near(h.input.move!.t / lib.get('stone.ride.leanL').clip.duration, 0.5 / lib.get('stone.ride.surf').clip.duration, 1e-6, 'the same beat')
  assert.equal(ride('stone.ride.surf', 0.3), 'stone.ride.leanL', 'does not flicker')
  assert.equal(ride('stone.ride.surf', -0.6), 'stone.ride.leanR')
  assert.equal(ride('stone.ride.mount', -0.6), 'stone.ride.mount', 'only while it surfs')
  const plain = listener(library(['stone.ride.surf']))
  const e = new MotionDrive(plain.body, 'earth')
  e.update(1 / 60, s)
  s.bend = { clip: 'stone.ride.surf', t: 0.5, serial: 3, lift: 0.2, lean: 1 }
  e.update(1 / 60, s)
  assert.equal(plain.input.move!.clip, 'stone.ride.surf', 'without the leans it surfs on')
}

// stone let go after power was gathered is the charged slab
for (const [held, clip] of [[0.8, 'earth.slab.charged'], [0.1, 'earth.slab']] as const) {
  const lib = library(ROLES.map((r) => r.id))
  const h = listener(lib)
  const d = new MotionDrive(h.body, 'earth')
  const s = standing()
  s.charging = true
  for (let t = 0; t < held; t += 1 / 60) d.update(1 / 60, s)
  s.charging = false
  s.cast = 'Kata_Cannon'
  s.castLead = 0.6
  d.update(1 / 60, s)
  assert.equal(h.input.move!.clip, clip, `held ${held} s`)
}

// a cast may name a role: an exported finisher plays, on the Art's own time; one that is not there is left out
for (const real of [true, false]) {
  const lib = library(real ? ['water.finisher'] : [])
  const h = listener(lib)
  const d = new MotionDrive(h.body, 'water')
  const s = standing()
  s.cast = 'water.finisher'
  s.castLead = 0.5
  d.update(1 / 60, s)
  assert.equal(h.input.move?.clip ?? '', real ? 'water.finisher' : '')
  s.cast = ''
  for (let i = 0; i < 30; i++) d.update(1 / 60, s)
  if (real) near(h.input.move!.t, lib.get('water.finisher').strike, 1e-6, 'its blow on time')
}
// a water bender dodges into the mist, once, when the export brings it; everyone else, and in the air, as ever
for (const [el, air, real, role] of [['water', false, true, 'water.mist'], ['water', true, true, 'dash.l'], ['water', false, false, 'dash.l'], ['earth', false, true, 'dash.l']] as const) {
  const h = listener(library(real ? ['water.mist'] : []))
  const d = new MotionDrive(h.body, el)
  const s = standing()
  d.update(1 / 60, s)
  Object.assign(s, { dodged: true, dodging: true, dodgeAir: air, dodgeRoll: false, dodgeX: 1, dodgeZ: 0, dodgeDur: 0.3 })
  d.update(1 / 60, s)
  assert.deepEqual(h.events.pop(), { kind: 'evade', role, seconds: 0.3 })
  Object.assign(s, { dodged: false, dodgeRolled: true, dodgeRoll: true })
  const before = h.events.length
  d.update(1 / 60, s)
  assert.equal(h.events.length, before + (role === 'water.mist' ? 0 : 1), 'the mist comes once')
}

// flight, gathering power and a slide are held as long as they last
{
  const h = listener(library())
  const d = new MotionDrive(h.body, 'fire')
  const s = standing()
  d.update(1 / 60, s)
  s.flying = 'jet'
  s.grounded = false
  for (let i = 0; i < 90; i++) d.update(1 / 60, s)
  assert.equal(h.input.move!.clip, 'Kata_Fly_Jet_Loop')
  near(h.input.move!.t, 89 / 60, 0.02, 'and runs on')
  s.flying = 'glide'
  d.update(1 / 60, s)
  assert.equal(h.input.move!.clip, 'air.scooter', 'without the clip the nearest role')
  s.flying = ''
  s.grounded = true
  s.charging = true
  d.update(1 / 60, s)
  assert.equal(h.input.move!.clip, 'Kata_Horse_Loop')
  s.charging = false
  d.update(1 / 60, s)
  assert.equal(h.input.move, null)
}

// at ease after a calm spell, ready as soon as a foe is near; a target behind is not looked at
{
  const h = listener(library())
  const d = new MotionDrive(h.body, 'air')
  const s = standing()
  for (let i = 0; i < 60 * 8; i++) d.update(1 / 60, s)
  near(h.input.ready, 0, 1e-6, 'at ease')
  s.foeDist = 6
  for (let i = 0; i < 30; i++) d.update(1 / 60, s)
  near(h.input.ready, 1, 1e-6, 'ready')
  s.lookYaw = 0.8
  for (let i = 0; i < 90; i++) d.update(1 / 60, s)
  near(h.input.lookYaw, 0.8, 0.01, 'looks at it')
  s.lookYaw = 3
  for (let i = 0; i < 90; i++) d.update(1 / 60, s)
  near(h.input.lookYaw, 0, 0.01, 'but not behind')
}

assert.equal(ownLegs(null), false)
assert.equal(ownLegs({ animator: { motion: null } }), false)
assert.equal(ownLegs({ animator: { motion: {} } }), true)

// the flips and the Ground Pound: an export's clips by the way the jump goes, else the body is turned by captain.ts
for (const has of [false, true]) {
  const lib = library(ROLES.map((r) => r.id))
  if (has) lib.extra = (id) => (/^(flip|pound)\./.test(id) ? clipOf(id, 1.6, 0.2) : null)
  const h = listener(lib)
  const d = new MotionDrive(h.body, 'fire')
  const s = standing()
  const tick = (n = 1): string => {
    for (let i = 0; i < n; i++) {
      d.update(1 / 60, s)
      s.doubleJumped = s.flipped = s.landed = false
      s.cast = ''
    }
    return h.input.move?.clip ?? ''
  }
  tick()
  for (const way of ['front', 'back', 'left', 'right'] as const) {
    s.grounded = false
    s.doubleJumped = true
    tick()
    assert.equal(d.flipping, false, 'the second jump goes up clean')
    s.flipped = true
    s.flipDir = way
    assert.equal(tick(), has ? `flip.${way}` : '')
    assert.equal(d.flipping, has)
    assert.equal(d.casting, false, 'no element in it')
    tick(20)
    assert.equal(d.flipping, has)
    tick(30)
    assert.equal(d.flipping, false, 'over before its own landing')
  }
  // Punch in the air: the drop holds its end for as long as the fall lasts (and the kata of the dive makes way for it)
  s.pounding = true
  s.cast = 'Kata_GroundWave'
  const drop = tick()
  if (has) assert.equal(drop, 'pound.drop')
  else assert.notEqual(drop, 'pound.drop')
  tick(120)
  if (has) assert.equal(h.input.move?.t, DRIVE.drop.to)
  s.pounding = false
  s.grounded = s.landed = true
  if (has) {
    assert.equal(tick(), 'pound.impact')
    tick(10)
    assert.equal(h.input.move?.clip, 'pound.impact')
    tick(90)
  } else tick(100)
  assert.equal(h.input.move, null, 'and up again')
}

console.log('motion-drive: all good')
