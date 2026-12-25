import assert from 'node:assert/strict'
import type { FeatureContext } from '../types.ts'
import { easeArms } from '../../game/arm-bend.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import type { FullLibrary } from '../../game/motion-library.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { TRUNK, armDepth, halfWidth } from './clearance.ts'
import plugin, { createHeroLocomotionPolish, type HeroLocomotionPolish } from './register.ts'
import { POLISH, Settle, heelRoll, heelUp, hipTurn, pushLean, roomFor, turnBank } from './rules.ts'
import { TestHero, fighter } from './testing.ts'

const DEG = 180 / Math.PI
const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} against ${b}`)

// ---- the rules
{
  // into a push, back against the brake, into the bend, and never past the most
  assert.ok(pushLean(6) > 0.015 && pushLean(-6) < -0.015 && turnBank(6) > 0.015)
  for (const a of [-500, -9, 0, 9, 500]) {
    assert.ok(pushLean(a) <= POLISH.most.push && pushLean(a) >= -POLISH.most.brake)
    near(turnBank(a), -turnBank(-a), 1e-12, 'both sides alike')
    assert.ok(Math.abs(turnBank(a)) <= POLISH.most.side)
  }
  assert.equal(pushLean(0), 0)
  near(pushLean(1e-4), -pushLean(-1e-4), 1e-6, 'no corner between push and brake')
  // upright stays upright: a trunk that leans already takes no more, but always the way back
  assert.equal(roomFor(0.05, 0), 0.05)
  assert.equal(roomFor(0.05, 0.3), 0)
  assert.equal(roomFor(-0.05, 0.3), -0.05)
  // the hip goes with its own leg
  assert.ok(hipTurn(0.4) > 0.03 && hipTurn(-0.4) < -0.03 && Math.abs(hipTurn(9)) <= POLISH.stride.turn)
  // heel first at the far end of a stride, flat under the body, nothing in the air
  assert.ok(heelUp(1.6) > heelUp(3.9) && heelUp(3.9) > heelUp(5.2))
  assert.ok(heelRoll(3.9, 0, 0.3, 0) > 0.2)
  assert.equal(heelRoll(3.9, 0, 0, 0), 0)
  assert.equal(heelRoll(3.9, 0, 0.3, 0.3), 0)
  assert.equal(heelRoll(3.9, 0.5, 0.3, 0), 0, 'a clip that does it itself is left alone')
  for (let a = 0; a < 0.4; a += 0.005) assert.ok(Math.abs(heelRoll(3.9, 0, a + 0.005, 0) - heelRoll(3.9, 0, a, 0)) < 0.02, 'no jump')
}
{
  // a stop is taken up once, whatever the frame rate, and is over within a second
  const tops = [30, 60, 144].map((fps) => {
    const s = new Settle()
    let top = 0
    let rises = 0
    let was = 0
    let up = false
    for (let i = 0; i < fps * 3; i++) {
      s.step(1 / fps, i < fps ? 5 : 0)
      if (i < fps) assert.equal(s.now, 0, 'nothing while running')
      if (s.now > 0.02 && s.now > was && !up) rises++, (up = true)
      if (s.now <= 0) up = false
      was = s.now
      top = Math.max(top, s.now)
      if (i > fps * 2) assert.ok(Math.abs(s.now) < 0.01)
    }
    assert.equal(rises, 1)
    return top
  })
  for (const t of tops) near(t, 1, 0.16, 'how deep (seen between two frames at 30 a second)')
  const slow = new Settle()
  for (let i = 0; i < 120; i++) assert.equal(slow.step(1 / 60, i < 60 ? 0.6 : 0), 0, 'a step aside is no run')
}
{
  // the trunk the arms go round is nowhere thinner than the oval of the widest clothes
  for (const [y, w] of TRUNK.wide.slice(1))
    for (let z = -TRUNK.deep; z <= TRUNK.deep; z += TRUNK.deep / 20) {
      const oval = w * Math.sqrt(1 - Math.min(1, (z / TRUNK.deep) ** 2))
      assert.ok(halfWidth(y, z) >= oval * 0.97, `${y} ${z}`)
    }
  assert.equal(halfWidth(2, 0), 0)
}

// ---- real bodies
type Scene = (t: number) => [number, number?, boolean?]
const SCENES: Record<string, Scene> = {
  walk: (t) => [t < 0.3 || t > 2.6 ? 0 : 0.35],
  jog: (t) => [t < 0.3 || t > 2.6 ? 0 : 1],
  sprint: (t) => [t < 0.3 || t > 2.6 ? 0 : 1, 0, true],
  weave: (t) => (t < 0.3 || t > 2.8 ? [0] : [Math.cos(1.2 * Math.sin(t * 2.2)), Math.sin(1.2 * Math.sin(t * 2.2))]),
  circle: (t) => (t < 0.3 || t > 2.8 ? [0] : [Math.cos(t * 2), Math.sin(t * 2), true]),
  reverse: (t) => [t < 0.3 || t > 2.8 ? 0 : t > 1.4 ? -1 : 1],
}
const LEGS = /^(idle|loco|start|stop|pivot|land)$/
const EASED = makePose()
const depthOf = (h: TestHero): number => {
  const { graph, rest } = h.drive.body
  copyPose(EASED, graph.pose)
  easeArms(EASED.rot, rest, graph.loose)
  return Math.max(armDepth(EASED, rest, 0), armDepth(EASED, rest, 1))
}

interface Frame { t: number; state: string; speed: number; deep: number; lean: number; side: number; twist: number; heel: number[]; balls: number[][]; turns: number[]; back: number }
/** One scene, played with the feature on (`f`) or as the game is without it. */
function play(lib: FullLibrary, calm: boolean, scene: Scene, polished: boolean, fps = 60, seconds = 3.6, each?: (h: TestHero, t: number) => void): Frame[] {
  const h = new TestHero(lib, calm)
  const ctx = { mode: calm ? 'city' : 'duel', player: () => ({ x: h.walk.x, y: 0, z: h.walk.z, yaw: h.walk.yaw, hp: 1, maxHp: 1 }) } as unknown as FeatureContext
  const f = createHeroLocomotionPolish()
  const off = polished ? (f.mount!(ctx) as () => void) : null
  const out: Frame[] = []
  try {
    while (h.time < seconds) {
      each?.(h, h.time)
      const [a, r, s] = scene(h.time)
      h.frame(a, r, s, 1 / fps)
      if (polished) f.update!(ctx, 1 / fps)
      const [p, n] = [h.at('pelvis', true), h.at('neck_01', true)]
      const yaw = (l: string, r: string): number => { const d = h.at(l, true).sub(h.at(r, true)); return -Math.atan2(d.z, d.x) * DEG }
      const foot = (x: string): number => { const [k, b] = [h.at(`foot_${x}`), h.at(`ball_${x}`)]; return Math.atan2(b.y - k.y, Math.hypot(b.x - k.x, b.z - k.z)) * DEG }
      out.push({
        t: h.time, state: h.drive.body.graph.state, speed: h.walk.speed, deep: depthOf(h),
        lean: Math.atan2(n.z - p.z, n.y - p.y) * DEG, side: Math.atan2(n.x - p.x, n.y - p.y) * DEG, back: (n.z - p.z) / lib.rest.leg,
        twist: yaw('thigh_l', 'thigh_r') - yaw('upperarm_l', 'upperarm_r'), heel: [foot('l'), foot('r')],
        balls: ['ball_l', 'ball_r'].map((b) => h.at(b).toArray()), turns: h.turns(),
      })
    }
  } finally {
    off?.()
  }
  return out
}
const max = (a: number[]): number => Math.max(...a)
const span = (a: number[]): number => max(a) - Math.min(...a)
/** the most any bone turns from one frame to the next (radians), the fingers and loose cloth left out */
const step = (f: Frame[]): number => {
  let most = 0
  for (let i = 1; i < f.length; i++)
    for (let k = 0; k < 21 * 4; k += 4) {
      let d = 0
      for (let c = 0; c < 4; c++) d += f[i].turns[k + c] * f[i - 1].turns[k + c]
      most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(d))))
    }
  return most
}

const stone = fighter('stone')
for (const [name, lib] of [['stone', stone], ['air_samurai', fighter('air_samurai')], ['water_battlegear', fighter('water_battlegear')]] as const)
  for (const calm of [true, false]) {
    let worst = 0
    for (const [id, scene] of Object.entries(SCENES)) {
      const who = `${name} ${calm ? 'city' : 'arena'} ${id}`
      const was = play(lib, calm, scene, false)
      const now = play(lib, calm, scene, true)
      worst = Math.max(worst, max(was.map((f) => f.deep)))
      // no arm in the body, in any frame where the legs carry it (the feature comes on over 0.12 s after a move)
      for (const f of now) if (LEGS.test(f.state)) assert.ok(f.deep < 0.002, `${who}: an arm is ${(f.deep * 1000).toFixed(0)} mm in the body at ${f.t.toFixed(2)}`)
      // no jolt that was not there
      assert.ok(step(now) < step(was) + 0.12, `${who}: a bone turns ${step(now).toFixed(2)} in a frame, ${step(was).toFixed(2)} without`)
      // planted feet stay where the library planted them; nobody goes through the floor
      now.forEach((f, i) => [0, 1].forEach((s) => {
        const [a, b] = [f.balls[s], was[i].balls[s]]
        // (its toes may still be on their way down from the heel in the first moment)
        if (f.speed < 0.05 && f.t > 1) assert.ok(Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.006 && Math.abs(a[1] - b[1]) < (f.t > 3.2 ? 0.003 : 0.02), `${who}: a standing foot moved at ${f.t.toFixed(2)}, ${f.state}: ${a.map((x) => x.toFixed(3))} / ${b.map((x) => x.toFixed(3))}`)
        assert.ok(a[1] > Math.min(b[1], 0) - 0.012, `${who}: a foot ${a[1]} under the floor`)
      }))
      // upright: at rest exactly as before, and never bent over
      const end = now[now.length - 1]
      near(end.lean, was[was.length - 1].lean, 0.6, `${who}: at rest`)
      assert.ok(max(now.map((f) => Math.abs(f.lean))) < (calm ? 10 : 13) && max(now.map((f) => Math.abs(f.side))) < 16, `${who}: leans too far`)
      if (id === 'jog' || id === 'sprint') {
        const go = now.filter((f) => f.t > 1.6 && f.t < 2.6)
        const had = was.filter((f) => f.t > 1.6 && f.t < 2.6)
        assert.ok(max(go.map((f) => Math.abs(f.back))) < (calm ? 0.09 : 0.2), `${who}: upright at a steady run`)
        // hips against shoulders, more than before
        assert.ok(span(go.map((f) => f.twist)) > span(had.map((f) => f.twist)) + 2, `${who}: hips against shoulders ${span(go.map((f) => f.twist))} / ${span(had.map((f) => f.twist))}`)
        if (calm) {
          // into the push, back against the brake
          const lean = (all: Frame[], a: number, b: number): number[] => all.filter((f) => f.t > a && f.t < b).map((f) => f.lean)
          assert.ok(max(lean(now, 0.3, 1)) > max(lean(was, 0.3, 1)) + 0.8, `${who}: into the push`)
          assert.ok(Math.min(...lean(now, 2.6, 3.2)) < Math.min(...lean(was, 2.6, 3.2)) - 0.8, `${who}: back against the brake`)
        }
        // the toes are higher as the heel comes down
        assert.ok(max(go.flatMap((f) => f.heel)) > max(had.flatMap((f) => f.heel)) + 3, `${who}: heel first`)
      }
      // into the bend: more to the inside than before
      if (id === 'circle' && calm) {
        const bend = (all: Frame[]): number => { const a = all.filter((f) => f.t > 1.2 && f.t < 2.8).map((f) => f.side); return a.reduce((x, y) => x + y, 0) / a.length }
        assert.ok(bend(was) * bend(now) > 0 && Math.abs(bend(now)) > Math.abs(bend(was)) + 0.5, `${who}: banks ${bend(now)} / ${bend(was)}`)
      }
    }
    if (!calm) assert.ok(worst > 0.1, `${name}: without it an arm is in the body (else this test shows nothing)`)
  }

// ---- the frame rate does not matter
{
  const [a, b, c] = [30, 60, 120].map((fps) => play(stone, true, SCENES.jog, true, fps))
  const top = (f: Frame[]): number => max(f.map((x) => x.lean))
  near(top(a), top(b), 1, '30 and 60')
  near(top(c), top(b), 1, '120 and 60')
  for (const f of [a, b, c]) assert.ok(max(f.map((x) => x.deep)) < 0.002)
}

// ---- a jump, a guard and a blow are their clips and nothing else
{
  const during = (each: (h: TestHero, t: number) => void, what: string): void => {
    const run: Scene = (t) => [t < 0.2 ? 0 : 1]
    const [was, now] = [false, true].map((p) => play(stone, false, run, p, 60, 1.6, each))
    let seen = 0
    now.forEach((f, i) => {
      if (LEGS.test(f.state) || now.slice(Math.max(0, i - 10), i).some((x) => LEGS.test(x.state))) return
      seen++
      f.turns.forEach((x, k) => near(x, was[i].turns[k], 1e-5, `${what}: untouched at ${f.t.toFixed(2)}`))
    })
    assert.ok(seen > 5, `${what}: ${seen} frames, ${[...new Set(now.map((f) => f.state))]}`)
  }
  during((h, t) => { h.state.jumped = t > 0.8 && t < 0.82; h.state.grounded = t < 0.8; h.state.vy = t < 0.8 ? 0 : 3 }, 'in the air')
  during((h, t) => { h.state.blocking = t > 0.8 && t < 1.4 }, 'on guard')
  during((h, t) => { const on = t > 0.8 && t < 1.3; h.state.comboStep = on ? 0 : -1; h.state.comboT = on ? t - 0.8 : 0 }, 'a blow')
}

// ---- in a match only the player's body; and the class as it was afterwards
{
  const { update, reset } = MotionDrive.prototype
  const f: HeroLocomotionPolish = createHeroLocomotionPolish()
  const [me, foe] = [new TestHero(stone, false), new TestHero(stone, false)]
  foe.walk.x = 3
  let at: { x: number; z: number } | null = null
  const ctx = { mode: 'duel', player: () => at } as unknown as FeatureContext
  const off = f.mount!(ctx) as () => void
  const go = (n: number): void => {
    for (let i = 0; i < n; i++) {
      for (const h of [foe, me]) {
        if (at) at = { x: me.walk.x, z: me.walk.z }
        // (the game moves everybody first and draws them after: the player stands where their body is by then)
        if (at && h === me) { const d = me.drive.follow; me.drive.follow = function (m, dt) { at = { x: me.walk.x, z: me.walk.z }; d.call(this, m, dt) } }
        h.frame(1)
        delete (h.drive as Partial<MotionDrive>).follow
      }
      f.update!(ctx, 1 / 60)
    }
  }
  go(20)
  assert.ok(!f.layerOf(me.drive) && !f.layerOf(foe.drive), 'no player yet: nobody')
  at = { x: 0, z: 0 }
  go(200)
  assert.ok(f.layerOf(me.drive) && !f.layerOf(foe.drive), 'the player and nobody else')
  assert.ok(f.layerOf(me.drive)!.now.weight > 0.99, 'all the way, at a run')
  // a new match: found again
  f.onModeChange!(ctx, 'duel')
  go(10)
  assert.ok(f.layerOf(me.drive)!.now.weight > 0.99)
  me.drive.reset()
  go(1)
  assert.ok(f.layerOf(me.drive)!.now.weight < 0.2, 'given to somebody else it begins again')
  off()
  assert.equal(MotionDrive.prototype.update, update)
  assert.equal(MotionDrive.prototype.reset, reset)
  assert.equal(f.layerOf(me.drive), undefined)

  // wrapped by somebody else after us: theirs stays, ours only passes on
  const g = createHeroLocomotionPolish()
  const leave = g.mount!(ctx) as () => void
  const ours = MotionDrive.prototype.update
  let theirs = 0
  const outer = function (this: MotionDrive, ...a: Parameters<MotionDrive['update']>): void { theirs++; ours.apply(this, a) }
  MotionDrive.prototype.update = outer
  leave()
  assert.equal(MotionDrive.prototype.update, outer)
  me.frame(1)
  assert.ok(theirs === 1 && !g.layerOf(me.drive))
  MotionDrive.prototype.update = update
}
assert.equal(plugin.id, 'hero-locomotion-polish')

console.log('hero-locomotion-polish: ok')
