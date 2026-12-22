import assert from 'node:assert/strict'
import { fitManifest, idFrom, mergeManifests, parseManifest, parseSidecar, readJson, readRole, rolesFrom, tidyPath } from './motion-manifest.ts'
import { ROLES } from './motion-roles.ts'
import type { Manifest, ManifestClip } from './motion-types.ts'

const near = (a: number | null | undefined, b: number, what = '') => assert.ok(a != null && Math.abs(a - b) < 1e-6, `${what} ${a} is not ${b}`)
const clip = (m: Manifest, name: string): ManifestClip => {
  const c = m.clips.find((x) => x.name === name)
  assert.ok(c, `no clip ${name} in ${m.clips.map((x) => x.name).join(', ')}`)
  return c!
}
/** One clip written as `o`, inside a plain manifest. */
const one = (o: Record<string, unknown>, top: Record<string, unknown> = {}): ManifestClip => {
  const m = parseManifest({ fps: 30, ...top, clips: [{ name: 'X_v01', ...o }] })
  assert.equal(m.clips.length, 1, JSON.stringify(m.notes))
  return m.clips[0]
}
const marks = (c: ManifestClip) => c.fx.map((x) => [Math.round(x.t * 30 + 1), x.name])

// ---- the shape docs/forge-drop-in.md asks for ----
{
  const m = parseManifest({
    version: 1, fps: 30, frame_base: 1,
    characters: [{ id: 'v68', name: 'V68', file: 'characters/V68.glb', bends: ['earth', 'stone', 'water', 'ice'] }],
    clips: [{
      name: 'Bend_E02_StoneWall_v03', role: 'earth.wall', file: 'packs/earth_stone.glb', seconds: 1.6, loop: false,
      root_motion: { forward: 0.5, left: -0.25, up: 0.1, yaw_deg: 90 },
      fx: [{ frame: 14, name: 'stomp' }, { frame: 22, name: 'wall' }, { frame: 38, name: 'release' }],
      hit: [22, 30], cancel: [38, 49], combo: [30, 44], stamina: 22, cooldown: 4,
    }, { name: 'Loco_Walk_Fwd' }],
  })
  assert.deepEqual(m.notes, [])
  assert.deepEqual(m.characters, [{ id: 'v68', name: 'V68', file: 'characters/V68.glb', bends: ['earth', 'stone', 'water', 'ice'] }])
  assert.deepEqual(m.packs, ['packs/earth_stone.glb'])
  const c = clip(m, 'Bend_E02_StoneWall_v03')
  assert.equal(c.role, 'earth.wall')
  assert.equal(c.file, 'packs/earth_stone.glb')
  assert.equal(c.loop, false)
  near(c.seconds, 1.6)
  assert.deepEqual(c.fx.map((x) => x.name), ['stomp', 'wall', 'release'])
  near(c.fx[1].t, 21 / 30)
  near(c.hit![0], 21 / 30)
  near(c.hit![1], 29 / 30)
  near(c.cancel![1], 48 / 30)
  near(c.combo![0], 29 / 30)
  assert.equal(c.stamina, 22)
  assert.equal(c.cooldown, 4)
  near(c.travel![0], -0.25)
  near(c.travel![1], 0.1)
  near(c.travel![2], 0.5)
  near(c.travel![3], Math.PI / 2)
  // only the name must be there
  assert.deepEqual(clip(m, 'Loco_Walk_Fwd'), { name: 'Loco_Walk_Fwd', role: null, file: null, seconds: null, loop: null, travel: null, fx: [], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, shake: null, hitStop: null })
}

// ---- the sidecar the older exports carry ----
{
  const m = parseSidecar({
    file: 'V68-preview.glb', character: 'V68', fps: 30, first_frame: 1,
    clips: [
      { name: 'Bend_E01_Splitstone_v01', frames: 46, seconds: 1.5, needed_by_game: true, effect_frames: { 20: 'wedge', 24: 'split' }, motion_from: 'by hand' },
      { name: 'Bend_S04_Dodge_Mirror_v01', frames: 31, effect_frames: {}, motion_from: null },
    ],
  }, 'characters/V68-preview.clips.json')
  assert.deepEqual(m.notes, [])
  assert.deepEqual(m.characters.map((c) => [c.id, c.file]), [['v68', 'characters/V68-preview.glb']])
  const c = clip(m, 'Bend_E01_Splitstone_v01')
  assert.equal(c.file, 'characters/V68-preview.glb')
  near(c.seconds, 1.5)
  assert.deepEqual(marks(c), [[20, 'wedge'], [24, 'split']])
  near(clip(m, 'Bend_S04_Dodge_Mirror_v01').seconds, 1)
  assert.deepEqual(m.packs, [])
  // one that says nothing of its file is about the .glb beside it
  assert.equal(parseSidecar({ clips: ['A'] }, 'packs/loco.clips.json').clips[0].file, 'packs/loco.glb')
}

// ---- effect frames, however they are written ----
assert.deepEqual(marks(one({ fx_spawn_frame: 22 })), [[22, 'fx']])
assert.deepEqual(marks(one({ fxSpawnFrame: 22, events: [{ frame: 22, event: 'wall' }, { frame: 14, event: 'stomp' }] })), [[14, 'stomp'], [22, 'wall']])
assert.deepEqual(marks(one({ fx_spawn_frames: [14, 22] })), [[14, 'fx'], [22, 'fx']])
assert.deepEqual(marks(one({ effect_frames: { 14: 'stomp', 22: ['wall', 'dust'] } })), [[14, 'stomp'], [22, 'wall'], [22, 'dust']])
assert.deepEqual(marks(one({ effects: { stomp: 14, wall: { frame: 22 }, dust: [30, 34] } })), [[14, 'stomp'], [22, 'wall'], [30, 'dust'], [34, 'dust']])
assert.deepEqual(marks(one({ fx: [[14, 'stomp'], ['wall', 22]] })), [[14, 'stomp'], [22, 'wall']])
assert.deepEqual(marks(one({ fx: '14:stomp, 22:wall' })), [[14, 'stomp'], [22, 'wall']])
assert.deepEqual(marks(one({ fx: ['stomp@14', 'wall@22'] })), [[14, 'stomp'], [22, 'wall']])
assert.deepEqual(marks(one({ fx: { frame: 22, name: 'wall' } })), [[22, 'wall']])
assert.deepEqual(marks(one({ vfx: [{ time: 0.7, type: 'wall' }] })), [[22, 'wall']])
assert.deepEqual(marks(one({ vfx: [{ t: 0, name: 'gather' }, { t: 0.7, name: 'wall' }] })), [[1, 'gather'], [22, 'wall']])
assert.deepEqual(marks(one({ fx: [0.5, 0.7] })), [[16, 'fx'], [22, 'fx']]) // fractions are seconds
assert.deepEqual(marks(one({ fx_time_ms: 700 })), [[22, 'fx']])
assert.deepEqual(marks(one({ impact_frame: 22 })), [[22, 'impact']])
assert.deepEqual(marks(one({ fx: null, events: [] })), [])
assert.deepEqual(marks(one({ fx: [{ start: 14, end: 20, name: 'jet' }] })), [[14, 'jet']])
assert.deepEqual(marks(one({ fx: [{ frame: '22', name: 'wall' }] })), [[22, 'wall']])

// ---- windows ----
const win = (o: Record<string, unknown>, top?: Record<string, unknown>) => {
  const c = one(o, top)
  return [c.hit, c.cancel, c.combo].map((w) => (w ? w.map((t) => (t === Infinity ? 'end' : Math.round(t * 30 + 1))) : null))
}
assert.deepEqual(win({ hitbox_window: [22, 30], cancel_window: { start: 38, end: 49 }, comboWindow: { from: 30, to: 44 } }), [[22, 30], [38, 49], [30, 44]])
assert.deepEqual(win({ hit: { frames: [22, 30] }, cancel: { start_frame: 38, end_frame: 49 }, combo: [[30, 34], [38, 44]] }), [[22, 30], [38, 49], [30, 44]])
assert.deepEqual(win({ hit_window_s: [0.7, 1], cancel: { start_s: 1.5 }, combo: '30-44' }), [[22, 31], [46, 'end'], [30, 44]])
assert.deepEqual(win({ windows: { hit: [22, 30], cancel: 38, combo: null } }), [[22, 30], [38, 'end'], null])
assert.deepEqual(win({ hit_start_frame: 22, hit_end_frame: 30, cancel_start: 38, cancel_end: 49 }), [[22, 30], [38, 49], null])
assert.deepEqual(win({ cancel_combo_window: [30, 44] }), [null, [30, 44], [30, 44]])
assert.deepEqual(win({ hit: [30, 22] }), [[22, 30], null, null])
assert.deepEqual(win({ hit: 22 }), [[22, 25], null, null]) // one frame: a short moment
assert.deepEqual(win({ hit: { uppercut: [25, 28], hammer: { start: 41, end: 45 } } }), [[25, 45], null, null])
assert.deepEqual(win({ hit: false, cancel: true, combo: [] }), [null, null, null])
assert.deepEqual(win({ hit: { start: 22, duration: 8 } }), [[22, 30], null, null])
assert.deepEqual(win({ hit: [22, 23, 24, 25] }), [[22, 25], null, null])

// ---- length and loop ----
near(one({ frames: 46 }).seconds, 1.5)
near(one({ duration: 46 }).seconds, 1.5)
near(one({ duration: 1.5 }).seconds, 1.5)
near(one({ duration: 2 }).seconds, 2)
near(one({ duration_ms: 1500 }).seconds, 1.5)
near(one({ duration: '1.5s' }).seconds, 1.5)
near(one({ duration_frames: 46 }).seconds, 1.5)
near(one({ frames: 46, seconds: 1.5 }).seconds, 1.5)
near(one({ frame_range: [1, 46] }).seconds, 1.5)
near(one({ start_frame: 1, end_frame: 46 }).seconds, 1.5)
near(one({ frames: 61, fps: 60 }).seconds, 1)
assert.deepEqual([{ loop: true }, { looping: 1 }, { loop_flag: 'yes' }, { isLoop: false }, { playback: 'once' }, { wrap_mode: 'loop' }, {}].map((o) => one(o).loop), [true, true, true, false, false, true, null])

// ---- frame 0 ----
near(parseManifest({ frame_base: 0, clips: [{ name: 'A', hit: [21, 29] }] }).clips[0].hit![0], 0.7)
{
  const m = parseManifest({ clips: [{ name: 'A', fx: { 0: 'gather', 21: 'wall' } }] }) // nobody says where it starts
  near(m.clips[0].fx[1].t, 0.7)
  assert.match(m.notes.join(' '), /counted from 0/)
  // a travel, a cost or a time of 0 is no frame 0
  near(parseManifest({ clips: [{ name: 'A', fx: [22], root_motion: [0, 0, 0], stamina: 0, cooldown: 0, loop: 0 }] }).clips[0].fx[0].t, 0.7)
  near(parseManifest({ clips: [{ name: 'A', fx: [22] }, { name: 'B', fx: [{ time: 0, name: 'x' }] }] }).clips[0].fx[0].t, 0.7)
}

// ---- travel: the figure's own, the file's, Blender's ----
const goes = (root: unknown, top?: Record<string, unknown>) => one({ root_motion_delta: root }, top).travel?.map((x) => Math.round(x * 1000) / 1000 + 0)
assert.deepEqual(goes({ forward: 3, left: 0.4 }), [0.4, 0, 3, 0])
assert.deepEqual(goes({ fwd: 3, right: 0.4, yaw: 90 }), [-0.4, 0, 3, 1.571])
assert.deepEqual(goes([0.4, 0.1, 3]), [0.4, 0.1, 3, 0])
assert.deepEqual(goes([0.4, -3, 0.1], { axes: '+Z up / -Y forward' }), [0.4, 0.1, 3, 0])
assert.deepEqual(goes([0.4, -3, 0.1], { rig: { up: '+Z', forward: '-Y' } }), [0.4, 0.1, 3, 0])
assert.deepEqual(goes({ x: 0.4, y: -3, z: 0.1, yaw_deg: 180 }, { up_axis: 'Z' }), [0.4, 0.1, 3, 3.142])
assert.deepEqual(goes({ axes: 'blender', x: 0, y: -3, z: 0 }), [0, 0, 3, 0])
assert.deepEqual(goes({ x: 0, y: 0, z: 3 }, { up_axis: 'Y' }), [0, 0, 3, 0])
assert.deepEqual(goes({ translation: [0, 0, 3], rotation: [0, 1.5708, 0] }), [0, 0, 3, 1.571])
assert.deepEqual(goes([0, 0, 300], { units: 'cm' }), [0, 0, 3, 0])
assert.deepEqual(goes(3), [0, 0, 3, 0])
assert.deepEqual(goes(false), [0, 0, 0, 0])
assert.equal(goes('forward a bit'), undefined)

// ---- costs ----
assert.deepEqual([{ stamina_cost: 18, cooldown_s: 2 }, { cost: { stamina: 18 }, cooldown: '2s' }, { stamina: { cost: 18 }, cooldown_ms: 2000 }, { stamina: 'none', cooldown: 0 }, { stamina: -4 }].map((o) => [one(o).stamina, one(o).cooldown]), [[18, 2], [18, 2], [18, 2], [0, 0], [null, null]])

// ---- shake and hit-stop ----
{
  const felt = (o: Record<string, unknown>) => [one(o).shake, one(o).hitStop === null ? null : Math.round(one(o).hitStop! * 1000)]
  assert.deepEqual([{ shake: 0.4, hit_stop: 0.06 }, { camera_shake: 40, hitstop: 3 }, { screenShake: '40%', freeze_frames: 3 }, { shake: { strength: 0.4 }, hit_pause_ms: 60 }, { shake: 0, hit_stop: false }, { hit_stop_frames: 1.5 }, {}].map(felt), [[0.4, 60], [0.4, 100], [0.4, 100], [0.4, 60], [0, 0], [null, 50], [null, null]])
  // it is no window of the blow, unless the window's start stands beside it
  assert.deepEqual([one({ hit_stop: 0.06 }).hit, one({ hit_stop: 3 }).hit], [null, null])
  assert.deepEqual([win({ hit_start: 22, hit_stop: 30 })[0], one({ hit_start: 22, hit_stop: 30 }).hitStop], [[22, 30], null])
  const m = mergeManifests([parseManifest({ clips: [{ name: 'A', shake: 0.2 }] }), parseManifest({ clips: [{ name: 'A', shake: 0.9, hit_stop: 0.1 }] })])
  assert.deepEqual([m.clips[0].shake, m.clips[0].hitStop], [0.2, 0.1])
}

// ---- where the clips are ----
const names = (json: unknown) => parseManifest(json).clips.map((c) => `${c.name}${c.role ? `=${c.role}` : ''}${c.file ? `@${c.file}` : ''}`)
assert.deepEqual(names([{ name: 'A' }, 'B']), ['A', 'B'])
assert.deepEqual(names({ animations: { A: { loop: true }, B: {}, C: { frames: 20, fx: [3] } } }), ['A', 'B', 'C'])
assert.deepEqual(names({ clips: { locomotion: [{ name: 'A', loop: true }], earth: { B: { loop: false }, C: { frames: 3 } } } }), ['A', 'B', 'C'])
assert.deepEqual(names({ clips: [{ group: 'locomotion', clips: [{ name: 'A' }] }, { group: 'earth', file: 'packs/e.glb', clips: ['B'] }] }), ['A', 'B@packs/e.glb'])
assert.deepEqual(names({ version: 2, locomotion: [{ name: 'A', loop: true }], earth_stone: { B: { loop: false, seconds: 1 } } }), ['A', 'B'])
assert.deepEqual(names({ packs: [{ file: 'packs\\loco.glb', clips: [{ clip_name: 'A' }, 'B'] }, 'packs/more.glb'] }), ['A@packs/loco.glb', 'B@packs/loco.glb'])
assert.deepEqual(names({ packs: { 'packs/loco.glb': [{ action: 'A' }], 'packs/w.glb': { clips: ['B'] } } }), ['A@packs/loco.glb', 'B@packs/w.glb'])
assert.deepEqual(names({ roles: { 'earth.wall': 'Bend_E02_v03', 'walk.f': { clip: 'W', loop: true } } }), ['Bend_E02_v03=earth.wall', 'W=walk.f'])
assert.deepEqual(names({ clips: { 'earth.wall': { clip: 'Bend_E02_v03', frames: 49 } } }), ['Bend_E02_v03=earth.wall'])
assert.deepEqual(names({ clips: [{ id: 'earth.wall', name: 'Stone Wall', clip: 'Bend_E02_v03' }] }), ['Bend_E02_v03=earth.wall'])
assert.deepEqual(names({ clips: [{ name: 'Bend_E02_v03', role: 'EARTH_WALL' }, { name: 'Q', role: 'Mountain Spikes' }, { name: 'R', role: 'wobble' }] }), ['Bend_E02_v03=earth.wall', 'Q=stone.spikes', 'R'])
assert.deepEqual(parseManifest({ packs: ['packs/a.glb', { file: 'b.glb' }], files: { c: 'c.glb' } }).packs, ['packs/a.glb', 'b.glb', 'c.glb'])

// ---- characters ----
const people = (v: unknown, key = 'characters') => parseManifest({ [key]: v }).characters.map((c) => `${c.id}/${c.name}/${c.file}/${c.bends.join('+')}`)
assert.deepEqual(people(['characters/V68.glb', 'Fire Robe.glb']), ['v68/V68/characters/V68.glb/', 'fire-robe/Fire Robe/Fire Robe.glb/'])
assert.deepEqual(people({ v68: { glb: 'V68.glb', element: 'Earth & Water' }, fire: 'F.glb' }, 'fighters'), ['v68/v68/V68.glb/earth+water', 'fire/fire/F.glb/'])
// ... and whether it has clothes yet (the parts of the bending library's fighters.json)
const suited = parseManifest({ fighters: { fire: { file: 'fire.glb', parts: ['Skin', 'Eyes', 'Hair', 'Brows', 'Lashes', 'Suit'] }, stone: { file: 'stone.glb', parts: ['Skin', 'Hair', 'Boots', 'Coat', 'Hood'] }, air: { file: 'air.glb' } } })
assert.deepEqual(suited.characters.map((c) => !!c.plain), [true, false, false])
assert.deepEqual(people([{ name: 'V68', path: 'V68.glb', bends: ['Stone', 'frost'] }], 'models'), ['v68/V68/V68.glb/stone+ice'])
assert.deepEqual(people({ name: 'V68', file: 'V68.glb' }, 'character'), ['v68/V68/V68.glb/'])
assert.match(parseManifest({ characters: [{ name: 'Nobody' }] }).notes.join(), /"Nobody" names no \.glb/)

// ---- nothing breaks it ----
for (const odd of [undefined, null, 3, 'x', [], {}, { clips: 5 }, { clips: [null, 4, [], {}, { name: '' }, { name: 7 }] }, { clips: [{ name: 'A', fx: { a: { b: { c: {} } } }, hit: [{}], root_motion: ['x'], frames: 'many' }] }, { characters: [5, null, {}], packs: [null, {}, 4] }]) {
  const m = parseManifest(odd)
  assert.ok(Array.isArray(m.clips) && Array.isArray(m.notes), JSON.stringify(odd))
}
{
  // a manifest with its values swapped about at random never throws and never gives a time that is no number
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const bits = [null, true, 0, 1, 22, 0.7, -3, '22', 'wall', '', [], {}, [22, 'x'], [1, [2]], { frame: 4 }, { start: 'x' }, { 4: {} }, NaN, Infinity]
  const keys = ['name', 'role', 'fx', 'events', 'hit', 'cancel', 'combo', 'frames', 'duration', 'root_motion', 'loop', 'stamina', 'cooldown', 'file', 'windows', 'clips']
  for (let i = 0; i < 3000; i++) {
    const o: Record<string, unknown> = { name: `C${i}` }
    for (const k of keys) if (rnd() < 0.4) o[k] = bits[Math.floor(rnd() * bits.length)]
    const m = parseManifest({ clips: rnd() < 0.5 ? [o] : { [keys[Math.floor(rnd() * keys.length)]]: o }, characters: bits[Math.floor(rnd() * bits.length)], packs: bits[Math.floor(rnd() * bits.length)] })
    assert.ok(!m.notes.some((n) => /could not be read/.test(n)), `${m.notes} ${JSON.stringify(o)}`)
    for (const c of m.clips) {
      for (const x of c.fx) assert.ok(Number.isFinite(x.t) && x.t >= 0, JSON.stringify(o))
      for (const w of [c.hit, c.cancel, c.combo]) assert.ok(!w || (w[0] >= 0 && w[1] >= w[0]), JSON.stringify(o))
      assert.ok(c.seconds === null || c.seconds >= 0)
    }
  }
}
assert.deepEqual(readJson('\uFEFF{"a": [1, NaN, -Infinity,], "b": "NaN"}'), { a: [1, null, null], b: 'NaN' })
assert.equal(readJson('<!doctype html>'), undefined)
assert.equal(tidyPath('.\\packs\\a.glb'), 'packs/a.glb')
assert.equal(idFrom('characters/Earth V2.glb'), 'earth-v2')

// ---- every role by its own id, its title and its words ----
for (const r of ROLES) {
  assert.equal(readRole(r.id), r.id)
  assert.equal(readRole(r.id.toUpperCase().replace(/\./g, '_')), r.id, r.id)
  assert.equal(readRole(r.title), r.id, r.title)
}

// ---- several notes, and what is really in the files ----
{
  const main = parseManifest({ clips: [{ name: 'Bend_E02_StoneWall_v03', role: 'earth.wall', hit: [22, 60], fx: [{ frame: 22, name: 'wall' }], cancel: 38 }, { name: 'Gone' }] })
  const side = parseSidecar({ clips: [{ name: 'Bend_E02_StoneWall_v03', effect_frames: { 14: 'stomp' }, frames: 49 }, { name: 'Bend_E01_Splitstone_v01', effect_frames: { 20: 'wedge' } }] }, 'packs/earth.clips.json')
  const both = mergeManifests([main, side])
  assert.deepEqual(both.clips.map((c) => [c.name, c.role, c.file, c.fx.length]), [['Bend_E02_StoneWall_v03', 'earth.wall', 'packs/earth.glb', 1], ['Gone', null, null, 0], ['Bend_E01_Splitstone_v01', null, 'packs/earth.glb', 1]])
  assert.equal(both.clips[0].fx[0].name, 'wall')
  const fit = fitManifest(both, [
    { file: 'packs/earth.glb', clips: [{ name: 'Armature|Bend_E02_StoneWall_v03', seconds: 1.6 }, { name: 'bend_e01_splitstone_v02', seconds: 1.5 }, { name: 'New', seconds: 1 }] },
    { file: 'packs/old.glb', clips: [{ name: 'New', seconds: 2 }] },
  ])
  assert.deepEqual(fit.clips.map((c) => [c.name, c.file, c.seconds]), [['Armature|Bend_E02_StoneWall_v03', 'packs/earth.glb', 1.6], ['bend_e01_splitstone_v02', 'packs/earth.glb', 1.5], ['New', 'packs/earth.glb', 1]])
  near(fit.clips[0].hit![1], 1.6) // (frame 60 of 49)
  near(fit.clips[0].cancel![1], 1.6)
  assert.match(fit.notes.join('\n'), /1 clip of the manifest is in none of the files: Gone\./)
  assert.match(fit.notes.join('\n'), /after the end of the clip.*StoneWall/)
  assert.match(fit.notes.join('\n'), /more than one file, used once: New/)
  // the file the manifest names wins
  const two = [{ file: 'a.glb', clips: [{ name: 'N', seconds: 1 }] }, { file: 'x/b.glb', clips: [{ name: 'N', seconds: 2 }] }]
  assert.equal(fitManifest(parseManifest({ clips: [{ name: 'N', file: 'packs/b.glb' }] }), two).clips[0].seconds, 2)
  assert.equal(fitManifest(parseManifest({ clips: ['N'] }), two).clips[0].seconds, 1)
}

// ---- clips to roles ----
{
  const m = parseManifest({ clips: [{ name: 'Mystery', role: 'earth.wall' }, { name: 'Jog_Fwd_Loop' }] })
  const r = rolesFrom(m, ['Mystery', 'Bend_E02_StoneWall_v03', 'Loco_Walk_Fwd', 'Loco_Walk_Fwd_v02', 'Jog_Fwd_Loop', 'Bend_E02E04_WallGauntlets_Chain', 'Bend_S04_Dodge_Mirror', 'Zorp', 'Water_Whip_2'])
  assert.equal(r.roles.get('earth.wall'), 'Mystery')
  assert.equal(r.roles.get('walk.f'), 'Loco_Walk_Fwd_v02') // the newer of two versions, and no fuss about it
  assert.equal(r.roles.get('jog.f'), 'Jog_Fwd_Loop')
  assert.equal(r.roles.get('water.whip.2'), 'Water_Whip_2')
  assert.equal(r.by.get('Mystery'), 'earth.wall')
  assert.equal(r.by.has('Bend_E02_StoneWall_v03'), false)
  assert.deepEqual(r.unknown, ['Zorp'])
  assert.equal(r.notes.length, 2, r.notes.join('\n'))
  assert.match(r.notes[0], /earth\.wall: Mystery plays it, not Bend_E02_StoneWall_v03/)
  assert.match(r.notes[1], /No role for Zorp/)
  // all 100 at once, by nothing but their ids and titles
  assert.equal(rolesFrom(null, ROLES.map((x) => x.id)).roles.size, 100)
  assert.equal(rolesFrom(null, ROLES.map((x) => `Anim_${x.title.replace(/[^A-Za-z\d]+/g, '_')}_v01`)).roles.size >= 95, true)
}

// ---- what character-forge writes today: a file for each clip, and polished takes beside the clips fitted to the game ----
{
  const one = parseManifest({
    action: 'BendWS_W04_TidalRush_v02', code: 'W04', title: 'Tidal Rush', purpose: 'Circle, lunge, and throw a wave with the whole body', fps: 30, mirrored: false,
    frames: [1, 61], units: 'world metres, +Z up, -Y forward, left = +X', hero_frames: [17, 28],
    events: [
      { frame: 5, name: 'WATER_GATHER', hand: 'r', seconds: 0.1333, position: [-0.411, -0.0309, 1.206] },
      { frame: 27, name: 'TIDE_ON', hand: 'r', cue: 'reach', strike: 18, seconds: 0.8667, position: [0.0076, -0.8336, 1.4011] },
    ],
    contacts: { l: { planted: [[1, 10], [17, 61]], pivot: [[44, 52]] }, r: { planted: [[1, 40], [48, 61]], pivot: [[18, 26]] } },
    platform: false, root_travel: [0.1, -0.34, 0], platform_track: null, gaze_target: [[0, -4, 1.62], [0, -3.9, 1.6]],
  })
  assert.deepEqual([one.clips.length, one.notes], [1, []])
  const [c] = one.clips
  assert.deepEqual([c.name, c.role, c.seconds, c.travel!.map((x) => x + 0)], ['BendWS_W04_TidalRush_v02', null, 2, [0.1, 0, 0.34, 0]])
  assert.deepEqual(c.fx.map((x) => [x.name, Math.round(x.t * 30) + 1]), [['WATER_GATHER', 5], ['TIDE_ON', 27]])
  // a range in a long timeline: its effects lie in there, or count from its own start
  const at = (frames: number[], frame: number) => Math.round(parseManifest({ clips: [{ name: 'A', frames, fx: [{ frame, name: 'x' }] }] }).clips[0].fx[0].t * 30)
  assert.deepEqual([at([0, 60], 20), at([1, 61], 20), at([101, 146], 120), at([101, 146], 20)], [20, 19, 19, 19])
  // a name at the top is the library's, not a clip's
  assert.deepEqual(parseManifest({ name: 'V68 moves', version: 2, clips: [{ name: 'Walk' }] }).clips.map((x) => x.name), ['Walk'])

  const names = ['Bend_W02_IceWall_v01', 'Bend_W04_TidalRush_v01', 'BendWS_I00_CombatIdle_v02', 'BendWS_W02_IceWall_v02', 'BendWS_W04_TidalRush_v02', 'BendWS_S04_DodgeMirror_v02']
  const side = parseSidecar({ file: 'V68.glb', character: 'Athlete_V68.blend', fps: 30, first_frame: 1, clips: names.map((name) => ({ name, frames: 49, seconds: 1.6, needed_by_game: name.startsWith('Bend_'), effect_frames: { 8: 'gather' }, motion_from: 'x' })) }, 'characters/V68.clips.json')
  // with the list beside it, and by the names alone
  for (const m of [side, null]) {
    const r = rolesFrom(m, names)
    assert.deepEqual([r.roles.get('ice.wall'), r.roles.get('idle.earth'), r.notes], ['Bend_W02_IceWall_v01', 'BendWS_I00_CombatIdle_v02', []])
  }
  // alone they do play, and a manifest that gives one the role has the last word
  assert.equal(rolesFrom(null, ['BendWS_W02_IceWall_v02']).roles.get('ice.wall'), 'BendWS_W02_IceWall_v02')
  const said = mergeManifests([parseManifest({ clips: [{ name: 'BendWS_W02_IceWall_v02', role: 'ice.wall' }] }), side])
  assert.equal(rolesFrom(said, names).roles.get('ice.wall'), 'BendWS_W02_IceWall_v02')
}

// ---- the bending pack as it is delivered: keys by name, frames from 1, seconds beside them, places in metres ----
{
  const place = [0, 0, 0]
  const raw = {
    version: 1, fps: 30, about: 'Times are in seconds and frames count from 1: time = (frame - 1) / 30.', rig: { bones: 65, scale: 1.0909, files: 'x left, y up, z forward (glTF)' },
    packs: { defence: { title: 'Dodges, blocks & recoveries', file: 'packs/defence.glb', bytes: 5, clips: ['Guard_Earth', 'Evade_Left'] }, water_ice: { title: 'Water', file: 'packs/water_ice.glb', bytes: 5, clips: ['Water_Tidal_Rush'] } },
    clips: {
      Guard_Earth: {
        pack: 'defence', title: 'Rooted cross block', frames: 38, fps: 30, duration: 1.2333, loop: false, root_motion: { left: 0, up: 0, forward: 0, turn: 0 },
        fx: [{ name: 'stamp', frame: 8, time: 0.2333, bone: 'foot_l', position: [0.367, 0.105, 0] }, { name: 'block', frame: 13, time: 0.4, position: place }],
        hitboxes: [], cancel: [{ start: 25, end: 38, time: [0.8, 1.2333], into: 'any' }], windows: { block: [[9, 24]], armor: [[9, 20]] }, stamina: 8, cooldown: 0.6,
      },
      Evade_Left: {
        pack: 'defence', title: 'Evade left', frames: 25, fps: 30, duration: 0.8, loop: false, root_motion: { left: 1.75, up: 0, forward: 0, turn: 0 },
        fx: [{ name: 'evade', frame: 4, time: 0.1 }, { name: 'land', frame: 13, time: 0.4 }], hitboxes: [], cancel: [{ start: 17, end: 25, time: [0.5333, 0.8], into: 'any' }], windows: { immune: [[4, 14]] }, stamina: 10, cooldown: 0.8,
      },
      Water_Tidal_Rush: {
        pack: 'water_ice', title: 'Tidal rush', frames: 61, fps: 30, duration: 2, loop: false, root_motion: { left: 0, up: 0, forward: 0, turn: 0 },
        fx: [{ name: 'sphere', frame: 8, time: 0.2333, position: [0, 2.35, 0.1] }, { name: 'rush', frame: 27, time: 0.8667, bone: 'hand_r', position: place }],
        hitboxes: [{ label: 'tidal wave', start: 27, end: 38, time: [0.8667, 1.2333], position: [0, 1, 1.6], radius: 1.2, reach: 9, damage: 45, push: 4 }],
        cancel: [{ start: 44, end: 61, time: [1.4333, 2], into: 'any' }, { start: 30, end: 40, time: [0.9667, 1.3], into: 'combo' }], stamina: 32, cooldown: 6, aliases: ['Bend_W04_TidalRush_v01'],
      },
    },
    game_pack: 'game/first_version.glb', game_clips: { Bend_W02_IceWall_v01: { pack: 'game', title: 'Ice wall', frames: 55, fps: 30, duration: 1.8, loop: false, fx: [{ name: 'wall', frame: 20, time: 0.6333 }] } },
  }
  // (the packs' lists of names are clips too: together they are one entry each)
  const m = mergeManifests([parseManifest(raw)])
  assert.deepEqual([m.clips.length, m.notes], [4, []])
  const by = (n: string) => m.clips.find((c) => c.name === n)!
  const g = by('Guard_Earth')
  const frames = (w: readonly number[] | null | undefined) => w?.map((t) => Math.round(t * 30) + 1)
  assert.deepEqual([g.role, g.file, g.loop, g.stamina, g.cooldown], ['guard.earth', 'packs/defence.glb', false, 8, 0.6])
  // a place of 0 is no frame 0, and a window's seconds beside its frames do not turn the frames into seconds
  assert.deepEqual(g.fx.map((x) => [x.name, Math.round(x.t * 30) + 1]), [['stamp', 8], ['block', 13]])
  assert.deepEqual([frames(g.hold), frames(g.cancel), g.hit], [[9, 24], [25, 38], null])
  const e = by('Evade_Left')
  assert.deepEqual([e.travel, frames(e.cancel), e.fx.length], [[1.75, 0, 0, 0], [17, 25], 2])
  const w = by('Water_Tidal_Rush')
  assert.deepEqual([frames(w.hit), frames(w.cancel), frames(w.combo)], [[27, 38], [44, 61], [30, 40]], 'a blow, when it is free and when it chains')
  // its older name still finds it, and the first version's clips only fill gaps
  const f = fitManifest(m, [{ file: 'packs/water_ice.glb', clips: [{ name: 'Bend_W04_TidalRush_v01', seconds: 2 }] }])
  assert.ok(f.clips.some((c) => c.name === 'Bend_W04_TidalRush_v01' && c.fx.length === 2), 'found under its older name')
  const r = rolesFrom(m, ['Water_Tidal_Rush', 'Guard_Earth', 'Evade_Left', 'Bend_W02_IceWall_v01'])
  assert.deepEqual([r.roles.get('ice.wall'), r.roles.get('dash.l'), r.notes], ['Bend_W02_IceWall_v01', 'Evade_Left', []])
}

console.log('motion-manifest: ok')
