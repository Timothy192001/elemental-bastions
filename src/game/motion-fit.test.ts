// Tests for motion-fit.ts: where a whole gesture of the export meets the game's own clock.
// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-fit.test.ts
import assert from 'node:assert/strict'
import { FPS, type PoseClip } from './motion-clip.ts'
import { FIT, fitToGame } from './motion-fit.ts'
import { BONE_COUNT, BONE } from './motion-rig.ts'
import type { ClipMark } from './motion-types.ts'

/** A body that stands still for `frames`, its root at `height(f)` (m), its chest bent by `bend(f)` (radians). */
function clip(frames: number, height: (f: number) => number = () => 0, bend: (f: number) => number = () => 0, loop = false): PoseClip {
  const rot = new Float32Array(frames * BONE_COUNT * 4)
  const root = new Float32Array(frames * 4)
  for (let f = 0; f < frames; f++) {
    for (let b = 0; b < BONE_COUNT; b++) rot[(f * BONE_COUNT + b) * 4 + 3] = 1
    const a = bend(f) / 2
    rot[(f * BONE_COUNT + BONE.spine2) * 4] = Math.sin(a)
    rot[(f * BONE_COUNT + BONE.spine2) * 4 + 3] = Math.cos(a)
    root[f * 4 + 1] = height(f) - height(0)
  }
  return { name: 'x', frames, duration: (frames - 1) / FPS, loop, rot, hips: new Float32Array(frames * 3), root, fingers: false }
}
const at = (frame: number): number => (frame - 1) / FPS
const fx = (o: Record<string, number>): ClipMark[] => Object.entries(o).map(([name, frame]) => ({ name, t: at(frame) }))
const is = (a: readonly number[] | null, b: readonly number[] | null, what = ''): void => assert.deepEqual(a && a.map((x) => Math.round(x * 1000)), b && b.map((x) => Math.round(x * 1000)), what)

// a landing that starts up in the air starts for the game when its feet come down, marked or not
{
  const falls = clip(30, (f) => Math.max(0, 0.5 - f * 0.1))
  const marked = fitToGame('land.soft', falls, fx({ land: 6 }))
  assert.ok(Math.abs(marked.from - (at(6) - FIT.touch)) < 1e-6)
  const told = fitToGame('land.roll', falls, [])
  assert.ok(Math.abs(told.from - 4 / FPS) < 0.5 / FPS, `${told.from}`)
  assert.equal(fitToGame('land.soft', clip(30), fx({ land: 6 })).from, 0, 'one made on the ground is played whole')
  // and nothing else is cut, whatever its root does
  assert.equal(fitToGame('air.slam', falls, fx({ land: 6 })).from, 0)
}

// a jump's slow crouch is over when the game leaves the ground
{
  const leaps = clip(20, (f) => (f < 13 ? 0 : (f - 12) * 0.08))
  assert.ok(Math.abs(fitToGame('jump', leaps, fx({ leap: 14 })).from - (at(14) - FIT.takeoff)) < 1e-6)
  assert.ok(Math.abs(fitToGame('jump', leaps, []).from - (12 / FPS - FIT.takeoff)) < 1.5 / FPS)
  assert.equal(fitToGame('jump', clip(20), []).from, 0)
}

// a guard is held from the pose that catches to where it lets go
{
  const c = clip(38)
  is(fitToGame('guard.earth', c, fx({ stamp: 8, block: 13, push: 22 }), [at(25), at(38)], [at(9), at(24)]).hold, [at(13), at(24)])
  is(fitToGame('guard.water', c, fx({ catch: 10 }), [at(25), at(38)]).hold, [at(10), at(25)], 'without a window: until it is free')
  const bare = fitToGame('guard.fire', c, []).hold!
  assert.ok(bare[0] > 0 && bare[1] > bare[0] + 0.09 && bare[1] <= c.duration)
  assert.equal(fitToGame('guard.fire', clip(38, undefined, undefined, true), []).hold, null, 'one that goes round is held by itself')
}

// a dodge's time is for the push to the landing; how it settles after that is its own affair
{
  const c = clip(25)
  is(fitToGame('dash.l', c, fx({ evade: 4, land: 13 }), [at(17), at(25)]).go, [at(4), at(13)])
  is(fitToGame('dodge.spin', clip(30), fx({ slip: 4, recover: 21 })).go, [at(4), at(21)])
  is(fitToGame('dash.f', c, fx({ evade: 4 }), [at(17), at(25)]).go, [at(4), at(17)], 'no landing named: until it is free')
  assert.equal(fitToGame('dash.f', c, []).go, null, 'nothing named: the whole clip')
  is(fitToGame('knockdown', clip(62), fx({ slam: 20 })).go, [0, at(20)])
  is(fitToGame('kipup', clip(42), fx({ leap: 13, land: 25 }), [at(32), at(42)]).go, [0, at(32)])
}

// breaths go round between the first and the last; a lean is held round its deepest
{
  is(fitToGame('recover', clip(98), fx({ breath: 22, 'breath ': 40, ' breath': 58 })).hold, [at(22), at(58)])
  const lean = clip(37, undefined, (f) => Math.sin((f / 36) * Math.PI) * 0.5)
  const h = fitToGame('stone.ride.leanL', lean, []).hold!
  assert.ok(Math.abs((h[0] + h[1]) / 2 - 18 / FPS) < 1.5 / FPS && h[1] - h[0] > 0.2)
}

// a clip nobody asks anything of stays as it is
assert.deepEqual(fitToGame('earth.wall', clip(49), fx({ stomp: 14, wall: 20 }), [at(38), at(49)]), { from: 0, hold: null, go: null })

console.log('motion-fit: ok')
