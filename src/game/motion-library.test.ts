// Tests for the 100-clip motion library: which clip plays a role, and every stand-in made from the game's own files.
// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/motion-library.test.ts
import assert from 'node:assert/strict'
import { framePose, FPS, samplePose, sampleRoot, travels } from './motion-clip.ts'
import { curve, footing, setFoot, solveArm } from './motion-fallback.ts'
import { readMotion, type GlbMotion } from './motion-glb.ts'
import { buildLibrary, type LibrarySource, type SourceClip } from './motion-library.ts'
import { quatApart, wrap } from './motion-math.ts'
import { makeJoints, makePose, placeJoints } from './motion-pose.ts'
import { ROLES, roleById, type RoleId } from './motion-roles.ts'
import { BONE, BONES, FINGER_START } from './motion-rig.ts'
import type { Manifest, ManifestClip, MotionClip } from './motion-types.ts'

let passed = 0
function test(name: string, fn: () => void): void {
  fn()
  passed++
  console.log('  ok', name)
}
const near = (a: number, b: number, e: number, what = ''): void => assert.ok(Math.abs(a - b) <= e, `${what} ${a.toFixed(4)} is not ${b.toFixed(4)}`)
const DEG = 180 / Math.PI

// Node's types are not in this project: the import is made so the compiler does not look it up
const fs = (await import('node:fs' as string)) as { readFileSync(path: URL): Uint8Array }
const load = (name: string): GlbMotion => {
  const b = fs.readFileSync(new URL(`../../public/models/rigged/${name}`, import.meta.url))
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
const captain = load('captain_anims.glb')
const bending = load('bending_anims.glb')
const rest = captain.rest!
const source = (g: GlbMotion, from: LibrarySource['from'], clips: readonly SourceClip[] = g.clips): LibrarySource => ({ from, rest: g.rest!, scale: g.scale, clips })
const GAME = [source(captain, 'game'), source(bending, 'game')]
/** One of the game's clips under another name, as an export would bring it. */
const as = (name: string, of: string, extras: Record<string, unknown> = {}): SourceClip => ({ ...(captain.clips.find((c) => c.name === of) ?? bending.clips.find((c) => c.name === of)!), name, extras })
const entry = (name: string, role: RoleId | null, more: Partial<ManifestClip> = {}): ManifestClip => ({
  name, role, file: 'pack.glb', seconds: null, loop: null, travel: null, fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, ...more,
})
const manifest = (...clips: ManifestClip[]): Manifest => ({ fps: 30, clips, characters: [], packs: ['pack.glb'], notes: [] })
const lib = buildLibrary(rest, GAME)

console.log('motion library')

test('with the game\'s own clips alone every role has a stand-in, and says so', () => {
  assert.equal(ROLES.length, 100)
  for (const r of ROLES) {
    const m = lib.get(r.id)
    assert.equal(m.role, r.id)
    assert.equal(m.from, 'made', r.id)
    assert.equal(lib.real(r.id), false, r.id)
    assert.ok(m.strike >= 0 && m.strike <= m.clip.duration, r.id)
    assert.equal(lib.get(r.id), m, 'asked twice it is the same clip')
  }
  // the captains' clip called Roll does not play a role by its name
  assert.notEqual(lib.get('land.roll').clip, lib.named('Roll')!.clip)
})

test('the manifest decides first, and what it says about the clip comes through', () => {
  const pack = source(captain, 'pack', [as('Bend_W01_WaterJet_v01', 'Kata_WaterJet'), as('Something_Else', 'Kata_Cannon')])
  const l = buildLibrary(rest, [...GAME, pack], manifest(entry('Something_Else', 'water.jet', {
    fx: [{ t: 0.2, name: 'gather' }, { t: 0.45, name: 'jet' }], hit: [0.4, 0.6], cancel: [0.7, 0.83], combo: [0.5, 0.8], stamina: 12, cooldown: 1.5, shake: 0.4, hitStop: 0.06,
  })))
  const m = l.get('water.jet')
  assert.equal(m.clip.name, 'Something_Else')
  assert.equal(m.from, 'pack')
  assert.equal(l.real('water.jet'), true)
  assert.deepEqual(m.fx.map((x) => x.name), ['gather', 'jet'])
  assert.deepEqual([m.hit, m.cancel, m.combo], [[0.4, 0.6], [0.7, 0.83], [0.5, 0.8]])
  assert.deepEqual([m.stamina, m.cooldown, m.shake, m.hitStop], [12, 1.5, 0.4, 0.06])
  // a manifest that names a clip nobody brought: the clip whose name fits plays instead
  const gone = buildLibrary(rest, [...GAME, pack], manifest(entry('Not_There', 'water.jet')))
  assert.equal(gone.get('water.jet').clip.name, 'Bend_W01_WaterJet_v01')
})

test('a clip beside the 100 is cut to what the game does with it', () => {
  assert.equal(lib.extra('water.column'), null, 'only an export has one')
  const l = buildLibrary(rest, [...GAME, source(captain, 'pack', [as('Water_Rising_Column', 'Kata_Rise')])], manifest(entry('Water_Rising_Column', null, { fx: [{ t: 0.3, name: 'column' }, { t: 0.7, name: 'top' }] })))
  const m = l.extra('water.column')!
  assert.deepEqual([m.from, m.role, m.fx.map((x) => x.name)], ['pack', null, ['column']])
  near(m.clip.duration, 0.42, 0.02)
  assert.equal(l.extra('water.column'), m, 'asked twice it is the same clip')
  assert.ok(ROLES.every((r) => l.get(r.id).from === 'made'), 'and it plays none of the 100')
})

test('the other clips beside the 100 stay whole, and none of them is taken for one of the 100', () => {
  const pack = source(captain, 'pack', [as('Match_Intro', 'Kata_Rise'), as('Break_Free_Dash', 'Kata_Chop'), as('Stone_Aerial_Kick', 'Kata_FlyKick'), as('Water_Spout', 'Kata_Tide')])
  const l = buildLibrary(rest, [...GAME, pack], manifest(entry('Water_Spout', null, { fx: [{ t: 0.3, name: 'spout' }] })))
  for (const [id, name] of [['match.intro', 'Match_Intro'], ['breakfree.dash', 'Break_Free_Dash'], ['stone.kick', 'Stone_Aerial_Kick'], ['water.spout', 'Water_Spout']] as const) {
    assert.equal(l.extra(id)?.clip.name, name)
    assert.equal(l.extra(id), l.named(name))
  }
  assert.deepEqual(l.extra('water.spout')!.fx.map((x) => x.name), ['spout'])
  assert.ok(ROLES.every((r) => l.get(r.id).from === 'made'))
})

test('by name: the pack before the character\'s own clips, both before a stand-in, the game\'s never', () => {
  const pack = source(captain, 'pack', [as('Bend_E02_StoneWall_v01', 'Kata_EarthWall')])
  const own = source(captain, 'character', [as('Bend_E02_StoneWall_v02', 'Kata_StompPunch'), as('Bend_E01_Splitstone_v01', 'Kata_Chop')])
  const l = buildLibrary(rest, [...GAME, own, pack])
  assert.equal(l.get('earth.wall').from, 'pack')
  assert.equal(l.get('earth.splitstone').from, 'character')
  assert.ok(l.real('earth.wall') && l.real('earth.splitstone'))
  assert.equal(l.get('earth.slab').from, 'made') // the game's bending_anims.glb has a Bend_E03: it feeds the stand-in
})

test('effects an animator marked in the clip itself are found', () => {
  const l = buildLibrary(rest, [...GAME, source(captain, 'pack', [as('Bend_E01_Splitstone_v01', 'Sword_Attack', { events: { 20: 'wedge', 24: 'split' } })])])
  const m = l.get('earth.splitstone')
  assert.deepEqual(m.fx.map((x) => x.name), ['wedge', 'split'])
  near(m.fx[0].t, 19 / 30, 1e-6)
  near(m.strike, 19 / 30, 1e-6)
})

test('a move that came in one piece is cut into its roles, and still there whole', () => {
  const l = buildLibrary(rest, [...GAME, source(bending, 'pack', [as('Bend_E04_RockGauntlets_v01', 'Bend_E04_RockGauntlets_UppercutHammer_v01'), as('Bend_S03_StoneRide_v01', 'BendWS_S03_StoneRide_v02'), as('Bend_W04_TidalRush_v01', 'BendWS_W04_TidalRush_v02')])])
  for (const [role, whole] of [['earth.gauntlets.uppercut', 1.9], ['earth.gauntlets.hammer', 1.9], ['stone.ride.mount', 2.4], ['stone.ride.surf', 2.4], ['stone.ride.dismount', 2.4], ['water.tide.sphere', 2], ['water.tide.surge', 2]] as const) {
    const m = l.get(role)
    assert.equal(m.from, 'pack', role)
    assert.ok(m.clip.duration < whole * 0.75, `${role} lasts ${m.clip.duration.toFixed(2)} s`)
    assert.ok(m.strike < m.clip.duration, role)
  }
  assert.equal(l.get('stone.ride.surf').clip.loop, true)
  assert.equal(l.get('earth.gauntlets.hook').from, 'made') // no hook in it
  near(l.named('Bend_S03_StoneRide_v01')!.clip.duration, 2.4, 0.02)
})

test('any clip by its own name, whatever an exporter put round it, and mirrored', () => {
  const a = lib.named('Kata_Sweep')!
  assert.equal(lib.named('Armature|Kata_Sweep.001')!.clip, a.clip)
  const m = lib.named('Kata_Sweep~mirror')!
  assert.equal(lib.named('Kata_Sweep~mirror'), m)
  const p = placeJoints(makeJoints(), samplePose(makePose(), a.clip, 0.3), rest)
  const q = placeJoints(makeJoints(), samplePose(makePose(), m.clip, 0.3), rest)
  near(q.pos[BONE.handL * 3], -p.pos[BONE.handR * 3], 0.02)
  assert.equal(lib.named('No_Such_Clip'), null)
})

test('a pack that arrives late takes over, and the count goes up', () => {
  const l = buildLibrary(rest, GAME)
  const before = l.version
  assert.equal(l.get('walk.f').from, 'made')
  l.add(source(captain, 'pack', [as('walk.f', 'Walk_Loop')]))
  assert.ok(l.version > before)
  assert.equal(l.get('walk.f').from, 'pack')
  while (!l.warm(50)) { /* in slices */ }
})

test('a body of another size shares the poses; what travels goes as far as its legs do', () => {
  const tall = { ...rest, leg: rest.leg * 1.2, hip: rest.hip * 1.2 }
  const l = buildLibrary(tall, GAME)
  assert.equal(l.get('idle.fire').clip, lib.get('idle.fire').clip)
  const s = [0, 0, 0, 0]
  const o = [0, 0, 0, 0]
  sampleRoot(s, lib.get('dash.f').clip, 9)
  sampleRoot(o, l.get('dash.f').clip, 9)
  near(o[2] / s[2], 1.2, 0.02)
})

// ---- all one hundred ---------------------------------------------------------------------------------------

/** Off the ground, or lying on it, for a while. */
const AIR = new Set<string>(['jump', 'apex', 'land.roll', 'backflip', 'knockdown', 'kipup', 'jog.f', 'jog.b', 'jog.l', 'jog.r', 'sprint', 'start', 'stop', 'dash.f', 'dash.b', 'dash.l', 'dash.r', 'fire.dash', 'air.leap', 'air.slam', 'air.scooter', 'water.whip.4'])
/** These never come down. */
const FLOAT = new Set<string>(['air.scooter'])
/** Rolling over the back or lying: the feet are not what touches the ground. */
const ROLL = new Set<string>(['land.roll', 'backflip', 'knockdown', 'kipup'])
const BODY = BONES.slice(1, FINGER_START).map((n, i) => ({ n, i: i + 1 })).filter((b) => !/ball|clavicle/.test(b.n))
const feet = [BONE.footL, BONE.footR, BONE.ballL, BONE.ballR]

test('no holes, unit turns, close to the length the catalogue asks for', () => {
  for (const r of ROLES) {
    const c = lib.get(r.id).clip
    for (const a of [c.rot, c.hips, c.root]) assert.ok(a.every(Number.isFinite), `${r.id} has a hole`)
    for (let i = 0; i < c.rot.length; i += 4) near(Math.hypot(c.rot[i], c.rot[i + 1], c.rot[i + 2], c.rot[i + 3]), 1, 2e-3, r.id)
    const k = c.duration / r.seconds
    assert.ok(k > 0.6 && k < 1.6, `${r.id} lasts ${c.duration.toFixed(2)} s, not about ${r.seconds}`)
    assert.equal(c.loop, r.loop, r.id)
  }
})

test('feet on the ground: never through it, and never both off it in a clip that stands', () => {
  const p = makePose()
  const j = makeJoints()
  for (const r of ROLES) {
    const c = lib.get(r.id).clip
    let least = 9
    for (let f = 0; f < c.frames; f++) {
      placeJoints(j, framePose(p, c, f), rest, FINGER_START)
      const low = Math.min(...feet.map((b, i) => j.pos[b * 3 + 1] - (i < 2 ? rest.ankle : rest.ball)))
      least = Math.min(least, low)
      if (!ROLL.has(r.id)) assert.ok(low > -0.03, `${r.id} at ${(f / FPS).toFixed(2)} s: a foot ${(low * 100).toFixed(1)} cm deep`)
      if (!AIR.has(r.id)) assert.ok(low < 0.05, `${r.id} at ${(f / FPS).toFixed(2)} s: ${(low * 100).toFixed(1)} cm up`)
    }
    if (!FLOAT.has(r.id)) assert.ok(least < 0.05, `${r.id} never touches the ground`)
  }
})

/** The furthest any bone of the body turns between two frames (degrees). */
const stepAt = (() => {
  const p = makePose()
  const q = makePose()
  return (m: MotionClip, a: number, b: number): { by: number; bone: string } => {
    framePose(p, m.clip, a)
    framePose(q, m.clip, b)
    let by = 0
    let bone = ''
    for (const x of BODY) {
      const d = quatApart(p.rot, x.i * 4, q.rot, x.i * 4) * DEG
      if (d > by) [by, bone] = [d, x.n]
    }
    return { by, bone }
  }
})()

test('nothing jumps: arms no quicker than a punch, the rest of the body well under that; loops close', () => {
  const quick = new Map<string, string>()
  for (const r of ROLES) {
    const m = lib.get(r.id)
    let most = 0
    for (let f = 1; f < m.clip.frames; f++) {
      const s = stepAt(m, f - 1, f)
      most = Math.max(most, s.by)
      const arm = /arm|hand/.test(s.bone)
      const limit = roleById(r.id)!.group === 'move' || roleById(r.id)!.group === 'defend' ? 62 : arm ? 100 : 82
      if (s.by > limit) quick.set(r.id, `${s.bone} ${s.by.toFixed(0)} at ${(f / FPS).toFixed(2)}`)
    }
    if (!m.clip.loop) continue
    const seam = stepAt(m, m.clip.frames - 1, 0).by
    assert.ok(seam < 1, `${r.id}: ${seam.toFixed(1)} degrees at the seam`)
    // and it goes on across it no quicker than inside
    assert.ok(stepAt(m, 0, 1).by <= most + 0.01 && stepAt(m, m.clip.frames - 2, m.clip.frames - 1).by <= most + 0.01, r.id)
  }
  assert.deepEqual([...quick], [])
})

test('every way of running is as fast as the run, and goes where it says', () => {
  for (const gait of ['walk', 'jog'] as const) {
    const f = lib.get(`${gait}.f`).feet
    near(wrap(f.heading), 0, 0.06, gait)
    for (const [way, heading] of [['l', 90], ['r', -90], ['b', 180]] as const) {
      const m = lib.get(`${gait}.${way}`).feet
      near(m.speed / f.speed, 1, 0.05, `${gait}.${way} speed`)
      near(wrap(m.heading - heading / DEG) * DEG, 0, 6, `${gait}.${way} heading`)
    }
  }
  assert.ok(lib.get('sprint').feet.speed > lib.get('walk.f').feet.speed * 3)
})

test('turns end where they say, dashes and falls go the right way', () => {
  const end = (id: RoleId): number[] => {
    const s = [0, 0, 0, 0]
    const c = lib.get(id).clip
    sampleRoot(s, c, c.duration)
    return s
  }
  near(end('pivot.90')[3] * DEG, 90, 5)
  near(end('pivot.180')[3] * DEG, 180, 5)
  // a whirl's turn is in the body, where it can be seen, and all of it: the hips come to face every way in turn
  near(end('air.cyclone')[3], 0, 1e-6)
  {
    const p = makePose()
    const j = makeJoints()
    const c = lib.get('air.cyclone').clip
    let all = 0
    let was = 0
    for (let t = 0; t <= c.duration + 1e-6; t += 1 / 60) {
      placeJoints(j, samplePose(p, c, t), rest)
      const a = Math.atan2(j.pos[BONE.thighL * 3] - j.pos[BONE.thighR * 3], j.pos[BONE.thighL * 3 + 2] - j.pos[BONE.thighR * 3 + 2])
      if (t > 0) all += wrap(a - was)
      was = a
    }
    near(Math.abs(all) * DEG, 360, 15, 'the whirl')
  }
  for (const [id, x, z] of [['dash.f', 0, 2.6], ['dash.b', 0, -2.4], ['dash.l', 2.4, 0], ['dash.r', -2.4, 0], ['backflip', 0, -1.6], ['fire.dash', 0, 4]] as const) {
    const e = end(id)
    near(e[0], x, 0.1, `${id} left`)
    near(e[2], z, 0.1, `${id} ahead`)
  }
  assert.ok(end('knockback')[2] < -1 && end('knockdown')[2] < -1 && end('start')[2] > 1.5 && end('stop')[2] > 0.6)
  assert.equal(travels(lib.get('jog.f').clip), false)
})

test('a foot that stands does not slide while the body goes over it', () => {
  const p = makePose()
  const j = makeJoints()
  const s = [0, 0, 0, 0]
  for (const id of ['start', 'stop', 'pivot.90', 'pivot.180', 'dash.f', 'dash.b', 'dash.l', 'dash.r', 'knockback', 'duck', 'hit.front', 'hit.left', 'recover', 'fire.jab.l', 'water.jet.sweep', 'earth.gauntlets.hook'] as const) {
    const c = lib.get(id).clip
    const was = [[0, 0, 9], [0, 0, 9]]
    for (let f = 0; f < c.frames; f++) {
      placeJoints(j, framePose(p, c, f), rest, FINGER_START)
      sampleRoot(s, c, f / FPS)
      ;[BONE.ballL, BONE.ballR].forEach((b, i) => {
        const x = j.pos[b * 3]
        const z = j.pos[b * 3 + 2]
        const now = [x * Math.cos(s[3]) + z * Math.sin(s[3]) + s[0], -x * Math.sin(s[3]) + z * Math.cos(s[3]) + s[2], j.pos[b * 3 + 1] - rest.ball]
        // the toes stand in both frames: they have not moved
        if (now[2] < 0.004 && was[i][2] < 0.004) assert.ok(Math.hypot(now[0] - was[i][0], now[1] - was[i][1]) < 0.03, `${id} at ${(f / FPS).toFixed(2)} s: ${i ? 'right' : 'left'} foot slides ${(Math.hypot(now[0] - was[i][0], now[1] - was[i][1]) * 100).toFixed(1)} cm`)
        was[i] = now
      })
    }
  }
})

test('blows give way from where they come', () => {
  const p = makePose()
  const j = makeJoints()
  const head = (id: RoleId): number[] => {
    const m = lib.get(id)
    const at = (t: number): number[] => {
      placeJoints(j, samplePose(p, m.clip, t), rest, FINGER_START)
      return [j.pos[BONE.head * 3], j.pos[BONE.head * 3 + 2]]
    }
    const a = at(m.clip.duration)
    const b = at(0.1)
    return [b[0] - a[0], b[1] - a[1]]
  }
  assert.ok(head('hit.front')[1] < -0.05)
  assert.ok(head('hit.back')[1] > 0.05)
  assert.ok(head('hit.left')[0] < -0.05)
  assert.ok(head('hit.right')[0] > 0.05)
})

test('lying is where a knockdown ends and a kip-up begins', () => {
  const j = makeJoints()
  const a = placeJoints(j, samplePose(makePose(), lib.get('knockdown').clip, 9), rest, FINGER_START).pos[BONE.head * 3 + 1]
  const b = placeJoints(j, samplePose(makePose(), lib.get('kipup').clip, 0), rest, FINGER_START).pos[BONE.head * 3 + 1]
  const c = placeJoints(j, samplePose(makePose(), lib.get('kipup').clip, 9), rest, FINGER_START).pos[BONE.head * 3 + 1]
  assert.ok(a < 0.35 && b < 0.35 && c > 1.3)
})

test('the four whips and the gauntlets: each goes on from where the one before it ends', () => {
  const p = makePose()
  const q = makePose()
  for (const [a, b] of [['water.whip.1', 'water.whip.2'], ['water.whip.2', 'water.whip.3'], ['water.whip.3', 'water.whip.4'], ['earth.gauntlets.uppercut', 'earth.gauntlets.hook'], ['earth.gauntlets.hook', 'earth.gauntlets.hammer']] as const) {
    samplePose(p, lib.get(a).clip, 9)
    samplePose(q, lib.get(b).clip, 0)
    let most = 0
    for (const x of BODY) most = Math.max(most, quatApart(p.rot, x.i * 4, q.rot, x.i * 4) * DEG)
    assert.ok(most < 25, `${a} to ${b}: ${most.toFixed(0)} degrees`)
    assert.ok(lib.get(a).combo, `${a} has a window for the next`)
  }
})

test('posing by numbers: a foot and a hand go where they are put, keys are met without passing them', () => {
  const p = samplePose(makePose(), lib.get('idle.stone').clip, 0)
  const j = placeJoints(makeJoints(), p, rest, FINGER_START)
  for (const tip of [-0.4, 0, 0.6]) {
    const at = { x: 0.14, z: 0.2, yaw: 0.3, up: 0.06, tip }
    setFoot(p, j, rest, 0, at, 0.2)
    placeJoints(j, p, rest, FINGER_START)
    const got = footing(j, rest, 0)
    for (const k of ['x', 'z', 'yaw', 'up', 'tip'] as const) near(got[k], at[k], 0.01, `${k} at tip ${tip}`)
  }
  solveArm(p, j, 1, [-0.1, 1.3, 0.4], [-0.5, -1, 0])
  placeJoints(j, p, rest, FINGER_START)
  ;[-0.1, 1.3, 0.4].forEach((x, k) => near(j.pos[BONE.handR * 3 + k], x, 0.01))
  const c = curve([0, 0], [1, 2], [2, 2], [3, -1])
  assert.deepEqual([c(-1)[0], c(1)[0], c(3)[0], c(9)[0]], [0, 2, -1, -1])
  for (let t = 0; t < 3; t += 0.05) assert.ok(c(t)[0] <= 2 + 1e-9 && c(t)[0] >= -1 - 1e-9)
})

test('an export\'s whole gestures meet the game\'s clock: landings, guards, a tide in one piece', () => {
  const l = buildLibrary(rest, [...GAME, source(captain, 'pack', [as('Land_Soft', 'Jump_Land'), as('Guard_Earth', 'Kata_EarthWall')]), source(bending, 'pack', [as('Water_Tidal_Rush', 'BendWS_W04_TidalRush_v02')])], manifest(
    entry('Land_Soft', 'land.soft', { fx: [{ t: 0.1, name: 'dust' }] }),
    entry('Guard_Earth', 'guard.earth', { loop: false, hold: [0.27, 0.7], fx: [{ t: 0.4, name: 'block' }], cancel: [0.8, 1.2] }),
    entry('Water_Tidal_Rush', null, { fx: [{ t: 0.23, name: 'sphere' }, { t: 0.87, name: 'rush' }] }),
  ))
  assert.equal(l.get('land.soft').from, 'pack')
  assert.equal(l.get('land.soft').fx.length, 1, 'made on the ground: played whole, its marks where they were')
  const g = l.get('guard.earth')
  near(g.hold![0], 0.4, 1e-6)
  near(g.hold![1], 0.7, 1e-6)
  assert.equal(lib.get('guard.earth').hold ?? null, null, 'a stand-in holds itself')
  // one clip gives the tide's two halves
  assert.ok(l.real('water.tide.sphere') && l.real('water.tide.surge'), 'both halves are the export\'s')
  assert.ok(l.get('water.tide.sphere').clip.duration + l.get('water.tide.surge').clip.duration > 1.4)
})

console.log(`motion library: ${passed} passed`)
