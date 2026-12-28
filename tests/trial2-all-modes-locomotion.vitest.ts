// One way of moving everywhere: the hero of a match (Trial 2, Practice, Duel) and the hero at home in their Base walk and
// run on Trial 2's stride. Measured on the real skeletons and clips, with every feature on that lies over the pose.
import * as THREE from 'three'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import posture from '../src/features/astra-hero-motion-v7/register.ts'
import breathing from '../src/features/hero-breathing-micro-motion/register.ts'
import telegraph from '../src/features/hero-combat-telegraph-poses/register.ts'
import weight from '../src/features/hero-impact-weight/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { ElementId } from '../src/game/elements.ts'
import { footPath } from '../src/game/motion-legs.ts'
import { MOVE_FEEL } from '../src/game/move-feel.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import type { MotionInput } from '../src/game/motion-types.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
/** who wears which fighter's body */
const WHO: readonly (readonly [body: string, element: ElementId])[] = [['fire', 'fire'], ['water', 'water'], ['stone', 'earth'], ['earth', 'earth'], ['air', 'air']]
const libraries = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => {
  let l = libraries.get(name)
  if (!l) libraries.set(name, (l = fighter(name)))
  return l
}
const cleanups: (() => void)[] = []

/** A hero as the game has them: at home (`calm`) or in a match. */
function hero(body: string, element: ElementId, calm: boolean): TestHero {
  const h = new TestHero(lib(body), calm)
  h.drive.element = element
  const scene = new THREE.Scene()
  if (calm) h.holder.name = 'base-hero-test'
  scene.add(h.holder)
  const ctx = {
    mode: calm ? 'city' : 'trial2', phase: 'play', scene, camera: new THREE.PerspectiveCamera(), element,
    player: () => (calm ? null : h.holder.position), hook: () => [],
  } as unknown as FeatureContext
  for (const f of [posture, breathing, telegraph, weight, polish]) {
    const off = f.mount?.(ctx)
    if (off) cleanups.unshift(off)
  }
  return h
}

/** One frame at `v` m/s along `way`, the figure told to face `yaw`. */
function go(h: TestHero, v: number, way = 0, yaw = way, dt = DT): void {
  const { holder, state, drive } = h
  const [x, z] = [Math.sin(way), Math.cos(way)]
  holder.position.x += x * v * dt
  holder.position.z += z * v * dt
  holder.rotation.y = yaw
  holder.updateMatrixWorld(true)
  state.speed = v
  drive.wish(v > 0 ? x : 0, v > 0 ? z : 0, v > 6.4)
  drive.follow(holder.matrixWorld.elements, dt)
  drive.update(dt, state)
  holder.updateMatrixWorld(true)
}

/** How far the soles on the ground slide, as a share of the way gone. */
function slide(h: TestHero, seconds: number, speed: (t: number) => number, skip = 0): { ratio: number; held: number } {
  const was = [null, null] as (THREE.Vector3 | null)[]
  const low = h.drive.body.rest.ball + 0.015
  let [slid, gone, held] = [0, 0, 0]
  for (let t = 0; t < seconds; t += DT) {
    const v = speed(t)
    go(h, v)
    if (t < skip) continue
    gone += v * DT
    ;(['l', 'r'] as const).forEach((s, i) => {
      const ball = h.at(`ball_${s}`)
      const before = was[i]
      if (ball.y < low) {
        held++
        if (before) slid += Math.hypot(ball.x - before.x, ball.z - before.z)
      }
      was[i] = ball.y < low ? ball : null
    })
  }
  return { ratio: slid / gone, held: held / ((seconds - skip) / DT) }
}

/** Which way a joint of the drawn figure faces (radians about the vertical, in the world). */
const Q = new THREE.Quaternion()
const V = new THREE.Vector3()
function facing(h: TestHero, bone: string): number {
  const b = h.holder.getObjectByName(bone)!
  const at = h.drive.body.lib.rest
  // the joint's turn away from how it was bound, and what that makes of "ahead"
  const i = BIND.get(at) ?? BIND.set(at, bindTurns(h)).get(at)!
  b.getWorldQuaternion(Q).multiply(i.get(bone)!)
  V.set(0, 0, 1).applyQuaternion(Q)
  return Math.atan2(V.x, V.z)
}
const BIND = new Map<object, Map<string, THREE.Quaternion>>()
function bindTurns(h: TestHero): Map<string, THREE.Quaternion> {
  const fresh = new TestHero(h.drive.body.lib, false)
  fresh.holder.updateMatrixWorld(true)
  return new Map(['pelvis', 'spine_03'].map((n) => [n, fresh.holder.getObjectByName(n)!.getWorldQuaternion(new THREE.Quaternion()).invert()]))
}
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** How far a joint wanders in the figure's own space (m, the largest of its three spans). */
class Span {
  private readonly box = new THREE.Box3()
  add(v: THREE.Vector3): void {
    this.box.expandByPoint(v)
  }
  get most(): number {
    const s = this.box.getSize(new THREE.Vector3())
    return Math.max(s.x, s.y, s.z)
  }
}

beforeAll(() => {
  for (const [body] of WHO) lib(body)
}, 60_000)
afterEach(() => {
  for (const off of cleanups.splice(0)) off()
})

describe('feet stay on the ground they stand on', () => {
  it('covers ground on each stride with both feet holding through mid-stance at 30 and 60 Hz', async () => {
    await import('../src/game/stride-ground.test.ts')
  }, 30_000)

  for (const [body, element] of WHO)
    it(`${body}: in a match, from a creep to a sprint`, () => {
      for (const v of [0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 1.6, 2.2, 3, 4, 5.5, 7, 8.5]) {
        const { ratio, held } = slide(hero(body, element, false), 5, () => v, 1.6)
        // (what is left is the sole's last roll as it lifts and its first as it lands; it was more than 1, a slide for the
        // whole way, at the slowest creep, and 0.05 to 0.1 at a walk)
        expect(ratio, `${body} at ${v} m/s`).toBeLessThan(v < 0.3 ? 0.12 : v < 0.5 ? 0.065 : v < 1.4 ? 0.01 : 0.04)
        // it is no answer never to touch the ground
        expect(held, `${body} at ${v} m/s: ground contact`).toBeGreaterThan(v < 1.4 ? 1 : v < 2 ? 0.8 : v < 4 ? 0.55 : 0.35)
      }
    })

  it('setting off, stopping and creeping', () => {
    for (const [body, element] of WHO) {
      const run = slide(hero(body, element, false), 3.2, (t) => (t < 0.5 ? 0 : t < 2.4 ? Math.min(5.5, (t - 0.5) * 12) : Math.max(0, 5.5 - (t - 2.4) * 14)))
      expect(run.ratio, `${body}: start and stop`).toBeLessThan(0.055)
      const creep = slide(hero(body, element, false), 4, (t) => (t < 0.5 ? 0 : (t - 0.5) * 0.6))
      expect(creep.ratio, `${body}: ever quicker from standing`).toBeLessThan(0.08)
    }
  })
})

describe('turning', () => {
  it('never shows a new facing in one frame, and gets there', () => {
    for (const [body, element] of WHO)
      for (const by of [90, 135, 170]) {
        const h = hero(body, element, false)
        for (let i = 0; i < 90; i++) go(h, 0)
        let was = [facing(h, 'pelvis'), facing(h, 'spine_03')]
        const from = was[0]
        let most = 0
        for (let i = 0; i < 90; i++) {
          go(h, 0, 0, by / DEG)
          const now = [facing(h, 'pelvis'), facing(h, 'spine_03')]
          most = Math.max(most, apart(now[0], was[0]), apart(now[1], was[1]))
          was = now
        }
        expect(most * DEG, `${body}, ${by} degrees: most in a frame`).toBeLessThan(26)
        expect(Math.abs(apart(was[0], from) * DEG - by), `${body}, ${by} degrees: there after a second and a half`).toBeLessThan(25)
      }
  })

  it('is as quick at 30 frames a second', () => {
    const left = [30, 60, 120].map((fps) => {
      const h = hero('fire', 'fire', false)
      for (let i = 0; i < fps; i++) go(h, 0, 0, 0, 1 / fps)
      for (let i = 0; i < fps * 0.2; i++) go(h, 0, 0, 2, 1 / fps)
      return apart(facing(h, 'pelvis'), 2)
    })
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(0.2)
  })
})

describe('Water Spout', () => {
  it('is ridden, not stood on: hands, feet and hips are never still', () => {
    for (const [body, element] of [['water', 'water'], ['stone', 'water']] as const) {
      const h = hero(body, element, false)
      for (let i = 0; i < 60; i++) go(h, 0)
      Object.assign(h.state, { grounded: false, flying: 'spout', height: 3 })
      h.state.groundAt = () => -3
      const spans = new Map(['hand_l', 'hand_r', 'foot_l', 'foot_r', 'pelvis'].map((n) => [n, new Span()]))
      let still = 0
      let longest = 0
      let low = 9
      let bow = 9
      const last = new THREE.Vector3()
      for (let i = 0; i < 270; i++) {
        h.state.flightT = i * DT
        go(h, 2)
        if (i < 60) continue
        for (const [n, s] of spans) s.add(h.at(n, true))
        const hand = h.at('hand_l', true)
        still = i > 60 && hand.distanceTo(last) < 1e-4 ? still + 1 : 0
        longest = Math.max(longest, still)
        last.copy(hand)
        low = Math.min(low, h.at('ball_l', true).y, h.at('ball_r', true).y)
        const [hip, knee, foot] = ['thigh_l', 'calf_l', 'foot_l'].map((n) => h.at(n, true))
        bow = Math.min(bow, hip.sub(knee).angleTo(foot.sub(knee)))
      }
      const of = (n: string): number => spans.get(n)!.most
      expect(Math.min(of('hand_l'), of('hand_r')), `${body}: hands`).toBeGreaterThan(0.25)
      expect(Math.min(of('foot_l'), of('foot_r')), `${body}: feet`).toBeGreaterThan(0.08)
      expect(of('pelvis'), `${body}: hips`).toBeGreaterThan(0.12)
      expect(longest, `${body}: frames without any movement`).toBeLessThan(6)
      // on top of the water, with soft knees: legs are not drawn out after the ground far below
      expect(low, `${body}: soles`).toBeGreaterThan(-0.08)
      expect(bow * DEG, `${body}: a knee that gives`).toBeLessThan(150)
    }
  })

  it('the other flights and a long fall move too', () => {
    for (const [flying, element] of [['jet', 'fire'], ['glide', 'air'], ['surf', 'earth'], ['', 'air']] as const) {
      const h = hero(element, element, false)
      for (let i = 0; i < 60; i++) go(h, 0)
      // (a fall is one off a ledge here: nobody jumped)
      Object.assign(h.state, { grounded: false, flying, height: 6, vy: flying ? 0 : -4 })
      const [hand, foot] = [new Span(), new Span()]
      for (let i = 0; i < 270; i++) {
        h.state.flightT = flying ? i * DT : -1
        go(h, 4)
        if (i < 90) continue
        hand.add(h.at('hand_l', true))
        foot.add(h.at('foot_l', true))
      }
      expect(hand.most, `${flying || 'fall'}: hand`).toBeGreaterThan(0.08)
      expect(foot.most, `${flying || 'fall'}: foot`).toBeGreaterThan(0.04)
    }
  })
})

describe('the Base keeps Trial 2 to the letter', () => {
  // Seed 7, two seconds at each pace in succession. Longer ground travel per cycle puts the jog
  // and sprint at different phases than #441 at the same elapsed time. The walk is unchanged.
  const joints = ['lowerarm_l', 'hand_l', 'neck_01', 'calf_r', 'ball_r']
  const trial = [
    [0.294651, 1.199046, -0.008089, 0.326423, 0.961995, 0.049601, -0.019986, 1.514440, 0.039060, -0.130336, 0.535855, 0.066069, -0.114578, 0.015352, 0.095835],
    [0.289837, 1.193656, -0.132400, 0.329565, 1.027241, 0.044402, -0.015947, 1.448746, 0.086517, -0.137004, 0.467274, 0.057152, -0.106684, 0.015698, -0.075056],
    [0.292139, 1.377526, -0.133613, 0.312817, 1.134218, -0.163691, 0.028696, 1.451095, 0.234748, -0.143420, 0.512157, -0.124349, -0.092765, 0.056995, -0.529115],
  ]

  it('walk, jog and sprint', () => {
    const h = hero('fire', 'fire', true)
    // Replay the recorded 5.148 m/s sprint at the same speed after the top speed increase.
    ;([[0.35, false], [1, false], [1.32 / MOVE_FEEL.sprint, true]] as const).forEach(([stick, sprint], step) => {
      for (let i = 0; i < 120; i++) h.frame(stick, 0, sprint)
      const now = joints.flatMap((n) => h.at(n, true).toArray())
      now.forEach((x, i) => expect(Math.abs(x - trial[step][i]), `${joints[Math.floor(i / 3)]}, pace ${step}`).toBeLessThan(1e-5))
    })
  })

  it('and no feet that slide there either', () => {
    for (const [body, element] of WHO)
      for (const v of [0.1, 0.2, 0.3, 0.5, 1.37, 3.9, 5.15]) {
        const { ratio } = slide(hero(body, element, true), 4, () => v, 1.6)
        // (its walk is Trial 2's own, roll of the sole and all: that is what the test above holds on to)
        expect(ratio, `${body} at ${v} m/s`).toBeLessThan(v < 3 ? 0.07 : 0.03)
      }
  })
})

describe('what it costs', () => {
  it('leaves less than 6,000 bytes a tick behind: running, turning, and on the spout', () => {
    const heap = (): number => process.memoryUsage().heapUsed
    const h = hero('water', 'water', false)
    for (let i = 0; i < 30; i++) go(h, 3)
    // the graph alone, on what the game really tells it (the bones it is written to are three.js's)
    const { body, place } = h.drive
    const { update } = body
    let told!: MotionInput
    body.update = (_dt, input) => {
      told = input
    }
    h.drive.update(DT, h.state)
    body.update = update
    const ride = lib('water').get('water.surf')
    footPath(ride.clip, lib('water').rest)
    const move = { clip: 'water.surf', t: 0, serial: 1, legs: 0, lift: 0 }
    const scenes = {
      running: (i: number): void => {
        told.move = null
        told.grounded = true
        told.vz = place.vz = 3.5 + 2 * Math.sin(i / 40)
      },
      turning: (i: number): void => {
        told.move = null
        told.grounded = true
        told.vz = place.vz = 0
        if (i % 45 === 0) place.yaw += 2
      },
      spout: (): void => {
        told.move = move
        told.grounded = false
        told.vz = place.vz = 0
        move.t += DT
      },
    }
    for (const [name, scene] of Object.entries(scenes)) {
      const run = (n: number): void => {
        for (let i = 0; i < n; i++) {
          scene(i)
          place.z += place.vz * DT
          body.graph.update(DT, told, place)
        }
      }
      run(12_000)
      const left = Array.from({ length: 9 }, () => {
        const before = heap()
        run(480)
        return (heap() - before) / 480
      }).sort((a, b) => a - b)[4]
      expect(left, `${name}: bytes a tick`).toBeLessThan(6000)
    }
  }, 60_000)
})
