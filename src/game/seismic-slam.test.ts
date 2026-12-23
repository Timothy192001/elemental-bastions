import assert from 'node:assert/strict'
import { defaultPages } from './loadouts.ts'
import { bendCues } from './bending-sfx.ts'
import { withPack } from '../audio/combat-events.ts'
import { keyMove, padMove, useBendKit } from './bending-input.ts'
import { BEND_KITS, BEND_MOVES, defaultPlan, frameTime, markDelay } from './bending-moves.ts'
import { SHAPE, castMark, isCover, newBendWorld, stepBendWorld, type BendBody, type BendWorld } from './bending-world.ts'
import { readMotion } from './motion-glb.ts'
import { buildLibrary } from './motion-library.ts'
import { samplePose } from './motion-clip.ts'
import { makeJoints, makePose, placeJoints } from './motion-pose.ts'
import { BONE } from './motion-rig.ts'
import { blowStop } from './bending-fight.ts'
import { SLAM, SLAM_CLIP, SLAM_FRAME, SLAM_ID } from './seismic-slam-move.ts'
import { fissureCrown, fissureLine, fissureShards } from './seismic-slam.ts'

const DT = 1 / 60
const body = (id: number, side: number, x: number, z: number, o: Partial<BendBody> = {}): BendBody => ({
  id, side, x, z, y: 0, r: 0.55, tall: 1.8, yaw: side ? Math.PI : 0, alive: true, immune: false, frozen: false, ...o,
})
/** the fists land now; `secs` of what follows */
function slam(w: BendWorld, bodies: BendBody[], secs = 2, dt = DT): void {
  castMark(w, bodies[0], SLAM_ID, 'hammer', bodies[0].yaw, bodies)
  for (let t = 0; t < secs; t += dt) stepBendWorld(w, dt, bodies)
}
const taken = (w: BendWorld, id: number): number => w.hits.filter((h) => h.to === id).reduce((s, h) => s + h.damage, 0)

// ---- it is Earth's fifth button, everywhere a button is
{
  useBendKit('earth')
  assert.equal(BEND_KITS.earth.rows[0][4], SLAM_ID)
  assert.equal(keyMove('Digit5'), SLAM_ID)
  assert.equal(keyMove('KeyT', 'earth'), SLAM_ID)
  const page = defaultPages('earth')[0] // (the first set a new player has under the fingers)
  assert.equal(page[4], SLAM_ID)
  assert.equal(padMove('LB', 'RT', page), SLAM_ID)
  assert.ok(BEND_MOVES[SLAM_ID].cooldown >= 5, 'a signature is not thrown one after the other')
  for (const el of ['water', 'fire', 'air'] as const) assert.ok(!BEND_KITS[el].order.includes(SLAM_ID))
}

// ---- the fists: whoever stands under them is thrown back, once, and the fissure does not count twice
{
  const w = newBendWorld(1)
  slam(w, [body(1, 0, 0, 0), body(2, 1, 0, 2.2)])
  assert.equal(taken(w, 2), SLAM.hit.damage)
  const h = w.hits[0]
  assert.ok(h.knock > 6 && h.launch > 2 && h.heavy && h.under && h.dirZ > 0.9)
  assert.equal(taken(w, 1), 0)
}

// ---- the fissure: it takes its time to get there, runs straight at them, knocks them on, and reaches so far
{
  for (const dt of [1 / 60, 1 / 20]) {
    const w = newBendWorld(2)
    const all = [body(1, 0, 0, 0), body(2, 1, 0, 9)]
    castMark(w, all[0], SLAM_ID, 'hammer', 0, all)
    assert.equal(w.things.length, 1)
    let hitAt = -1
    let last = 0
    for (let t = dt; t < 4; t += dt) {
      stepBendWorld(w, dt, all)
      const f = w.things[0]
      if (f && f.phase !== 'end') {
        assert.ok(f.len >= last, 'the front only goes on')
        last = f.len
      }
      if (hitAt < 0 && w.hits.length) hitAt = t
    }
    assert.ok(hitAt > 0.3 && hitAt < 0.6, `it reaches 9 m after ${hitAt.toFixed(2)} s`)
    assert.equal(w.hits.length, 1)
    assert.equal(taken(w, 2), SLAM.wave.damage)
    assert.ok(w.hits[0].dirZ > 0.99 && w.hits[0].knock === SLAM.wave.knock)
    assert.ok(Math.abs(last - SLAM.wave.range) < 1e-6)
    assert.equal(w.things.length, 0, 'the ground has closed')
  }
  const far = newBendWorld(2)
  slam(far, [body(1, 0, 0, 0), body(2, 1, 0, SLAM.wave.off + SLAM.wave.range + 2)])
  assert.equal(far.hits.length, 0, 'out of its reach')
  const behind = newBendWorld(2)
  slam(behind, [body(1, 0, 0, 0), body(2, 1, 0, -5)])
  assert.equal(behind.hits.length, 0, 'it goes forward')
}

// ---- aimed at them; everyone in its way is caught, nobody beside it; a jump clears it
{
  const w = newBendWorld(3)
  slam(w, [body(1, 0, 0, 0), body(2, 1, 1.8, 8)])
  assert.equal(taken(w, 2), SLAM.wave.damage, 'a little to the side: it turns to them')
  const row = newBendWorld(3)
  row.open = { mark: 2, solid: () => false }
  slam(row, [body(1, 0, 0, 0), body(2, 1, 0, 5), body(3, 1, 0.3, 8), body(4, 1, 0, 11), body(5, 1, 3.5, 8), body(6, 0, 0, 6)])
  assert.deepEqual(row.hits.map((h) => h.to), [2, 3, 4])
  const up = newBendWorld(3)
  slam(up, [body(1, 0, 0, 0), body(2, 1, 0, 8, { y: 1.4 })])
  assert.equal(up.hits.length, 0)
  const wall = newBendWorld(3)
  wall.open = { mark: -1, solid: (_k, _h, _x, z) => z > 6 }
  slam(wall, [body(1, 0, 0, 0), body(2, 1, 0, 9)])
  assert.equal(wall.hits.length, 0, 'a house stops it')
}

// ---- cover: a fresh stone wall holds it, a hurt one breaks and what gets through is weaker; one's own lets it by
{
  const stand = (w: BendWorld, b: BendBody, all: BendBody[], hp: number): void => {
    castMark(w, b, 'stone-wall', 'rise', b.yaw, all)
    for (let i = 0; i < 40; i++) stepBendWorld(w, DT, all)
    w.things[0].hp = hp
    w.hits.length = w.fx.length = 0
  }
  const all = [body(1, 0, 0, 0), body(2, 1, 0, 9)]
  const w = newBendWorld(4)
  stand(w, all[1], all, SHAPE.wall.hp)
  slam(w, all, 1)
  assert.equal(w.hits.length, 0)
  assert.ok(isCover(w.things[0]) && Math.abs(w.things[0].hp - (SHAPE.wall.hp - SLAM.wave.breaks)) < 1e-6)
  const weak = newBendWorld(4)
  stand(weak, all[1], all, 30)
  slam(weak, all, 1)
  assert.ok(Math.abs(taken(weak, 2) - SLAM.wave.damage * SLAM.wave.through) < 1e-6)
  const own = newBendWorld(4)
  stand(own, all[0], all, SHAPE.wall.hp)
  slam(own, all, 1)
  assert.equal(taken(own, 2), SLAM.wave.damage)
  assert.equal(own.things.find((t) => t.kind === 'wall')!.hp, SHAPE.wall.hp)
}

// ---- it is felt and heard: the hardest shake there is where the fists land, a rumble all along, and it dies away
{
  const w = newBendWorld(5)
  slam(w, [body(1, 0, 0, 0), body(2, 1, 0, 30)])
  assert.equal(w.fx[0].type, 'slam')
  assert.ok(w.fx[0].shake >= 0.9)
  const along = w.fx.filter((e) => e.type === 'stomp' && e.kind === 'fissure' && e.n < 99)
  assert.ok(along.length >= 5)
  for (let i = 1; i < along.length; i++) assert.ok(along[i].shake < along[i - 1].shake && along[i].z > along[i - 1].z)
  const sounds = w.fx.flatMap((e) => withPack(e, bendCues(e))).map((c) => c.cue as string)
  for (const s of ['earth-slab', 'earth-rumble', 'quake']) assert.ok(sounds.includes(s), s)
}

// ---- the broken ground: the same from the same seed, all of it on the way, growing toward its end
{
  const a = fissureShards(77)
  assert.deepEqual(a, fissureShards(77))
  assert.ok(a.length > 40 && a.length <= 64, `${a.length} stones`)
  assert.ok(a.filter((s) => s.kind === 0).length <= 46 && a.filter((s) => s.kind === 1).length + fissureCrown(77).length <= 18, 'the meshes hold them')
  for (const s of a) assert.ok(s.along > 0 && s.along < SLAM.wave.range && Math.abs(s.across) < 1.4 && s.high > 0.3)
  const mean = (l: typeof a): number => l.reduce((m, s) => m + s.high, 0) / l.length
  assert.ok(mean(a.slice(-14)) > mean(a.slice(0, 14)) * 1.15)
  const line = fissureLine(77)
  assert.ok(Math.abs(line(0)) < 1e-9)
  let turns = 0
  for (let d = 0.5; d < 13; d += 0.42) if ((line(d + 0.42) - line(d)) * (line(d) - line(d - 0.42)) < 0) turns++
  assert.ok(turns > 8, 'jagged, not a wave')
}

// ---- the body: both fists over the head, then both on the ground, low over them, on its feet all the way
{
  // (Node's types are not in this project: the import is made so the compiler does not look it up)
  const fs = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array }
  const load = (p: string) => {
    const b = fs.readFileSync(new URL(`../../public/models/${p}`, import.meta.url))
    return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  }
  const game = load('rigged/captain_anims.glb')
  const rest = game.rest!
  const lib = buildLibrary(rest, [{ from: 'game', rest, scale: game.scale, clips: game.clips }])
  const m = lib.named(SLAM_CLIP)!
  assert.ok(m && lib.named(SLAM_CLIP) === m, 'made once')
  assert.equal(m.clip.frames, defaultPlan(SLAM_ID).frames)
  const j = makeJoints()
  const p = makePose()
  const at = (frame: number, bone: number): number[] => {
    placeJoints(j, samplePose(p, m.clip, frameTime(frame)), rest)
    return [...j.pos.slice(bone * 3, bone * 3 + 3)]
  }
  const head = at(SLAM_FRAME.top, BONE.head)[1]
  for (const h of [BONE.handL, BONE.handR]) {
    assert.ok(at(SLAM_FRAME.top, h)[1] > head + 0.1, 'over the head')
    for (const f of [SLAM_FRAME.land, SLAM_FRAME.hold]) {
      const [x, y, z] = at(f, h)
      assert.ok(y < 0.24 && y > 0.03, `the fist is on the ground on frame ${f} (${y.toFixed(2)} m)`)
      assert.ok(z > 0.4 && Math.abs(x) < 0.35)
    }
  }
  const [l, r] = [at(SLAM_FRAME.land, BONE.handL), at(SLAM_FRAME.land, BONE.handR)]
  assert.ok(Math.abs(l[1] - r[1]) < 0.03 && Math.abs(l[2] - r[2]) < 0.06 && Math.abs(l[0] + r[0]) < 0.06, 'both the same')
  assert.ok(at(SLAM_FRAME.top, BONE.pelvis)[1] - at(SLAM_FRAME.land, BONE.pelvis)[1] > 0.35, 'the whole body comes down with them')
  for (let f = 1; f <= SLAM_FRAME.end; f++) for (const b of [BONE.ballL, BONE.ballR]) {
    const y = at(f, b)[1]
    assert.ok(y > -0.03 && y < 0.2, `frame ${f}: a foot at ${y.toFixed(3)} m`)
  }
  // the blow is the fastest thing in it, and nothing jumps from one frame to the next but the arms
  const start = at(1, BONE.handL)
  const back = at(SLAM_FRAME.end, BONE.handL)
  assert.ok(Math.hypot(start[0] - back[0], start[1] - back[1], start[2] - back[2]) < 0.06, 'home again')
  assert.ok(markDelay(defaultPlan(SLAM_ID), 'hammer') > 0.5 && markDelay(defaultPlan(SLAM_ID), 'hammer') < 0.8, 'a wind-up one can see and answer')
}

// the world holds its breath at the impact about as long as at a combo's finisher, and never longer than any blow may
{
  const feel = defaultPlan(SLAM_ID).feel!
  const stop = blowStop(SLAM.hit.damage, true) * feel.stop
  assert.ok(stop > 0.095 && stop <= 0.15, `hit-stop ${stop.toFixed(3)}`)
}

console.log('seismic slam: all good')
