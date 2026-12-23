// The pure parts of the drop-in loader: what a file is, who is who, what a body can play, and what the setup row says.
import assert from 'node:assert/strict'
import { bendsFrom, lookInside, manifestOf, shelve, sortDrop, type DropFile, type FileInfo } from './motion-files.ts'
import { kitFor, kitNotes, packOrder, planClips, sayForge } from './motion-kit.ts'
import { ROLES } from './motion-roles.ts'
import { bookFrom } from './motion-plans.ts'
import { BODY_BONES, rigProblem } from './bending-glb.ts'
import { rigFrom } from './motion-rig.ts'

type Clips = readonly (string | readonly [string, number])[]
const info = (kind: FileInfo['kind'], clips: Clips = [], more: Partial<FileInfo> = {}): FileInfo => ({
  kind, clips: clips.map((c) => (typeof c === 'string' ? ([c, 1] as const) : c)), triangles: 0, problem: null, ...more,
})
const file = (path: string, i: FileInfo, from: DropFile['from'] = 'site'): DropFile => ({ path, from, bytes: 1000, info: i, read: async () => null })
const notes = (path: string, json: unknown, from?: DropFile['from']) => file(path, info('notes', [], { json }), from)
const drop = (...files: DropFile[]) => sortDrop(files, manifestOf(files))
const who = (d: ReturnType<typeof drop>) => d.characters.map((c) => `${c.id}: ${c.files.map((f) => `${f.path}${f.from === 'device' ? '*' : ''}`).join(' > ')}${c.bends.length ? ` (${c.bends.join(' ')})` : ''}`)

// ---- a .glb made in code: a skeleton, clips, and a mesh when it is a body ----
function glb(o: { bones?: readonly string[]; clips?: readonly string[]; skin?: boolean; extensions?: string[] }): Uint8Array {
  const bones = o.bones ?? ['root', ...BODY_BONES]
  const js = {
    asset: { version: '2.0' },
    nodes: [...bones.map((name) => ({ name })), ...(o.skin ? [{ name: 'Robe', mesh: 0, skin: 0 }] : [])],
    skins: o.skin ? [{ joints: bones.map((_, i) => i) }] : [],
    meshes: o.skin ? [{ primitives: [{ indices: 0, attributes: { POSITION: 1 } }] }] : [],
    accessors: [{ count: 300 }, { count: 100 }, { count: 2, min: [0], max: [1.5] }],
    animations: (o.clips ?? []).map((name) => ({ name, samplers: [{ input: 2 }] })),
    extensionsUsed: o.extensions ?? [],
  }
  const text = new TextEncoder().encode(JSON.stringify(js))
  const pad = (4 - (text.length % 4)) % 4
  const out = new Uint8Array(20 + text.length + pad).fill(0x20)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x46546c67, true)
  v.setUint32(4, 2, true)
  v.setUint32(8, out.length, true)
  v.setUint32(12, text.length + pad, true)
  v.setUint32(16, 0x4e4f534a, true)
  out.set(text, 20)
  return out
}
{
  const body = lookInside('characters/V68.glb', glb({ skin: true, clips: ['Idle'] }))
  assert.deepEqual([body.kind, body.problem, body.triangles, body.clips], ['body', null, 100, [['Idle', 1.5]]])
  const pack = lookInside('packs/a.glb', glb({ clips: ['Walk', 'Run'] }))
  assert.deepEqual([pack.kind, pack.problem, pack.clips.length], ['pack', null, 2])
  assert.match(lookInside('x.glb', glb({})).problem!, /no movements/)
  assert.match(lookInside('x.glb', glb({ skin: true, bones: ['pelvis', 'Head'] })).problem!, /bones missing/)
  assert.match(lookInside('x.glb', glb({ skin: true, extensions: ['KHR_draco_mesh_compression'] })).problem!, /Draco/)
  assert.deepEqual([lookInside('x.glb', new TextEncoder().encode('<!doctype html>')).kind, lookInside('x.glb', new Uint8Array()).problem], ['bad', 'The file is empty.'])
  const json = lookInside('animation-manifest.json', new TextEncoder().encode('{"clips": ["A",]}'))
  assert.deepEqual([json.kind, json.problem, json.json], ['notes', null, { clips: ['A'] }])
  assert.match(lookInside('a.json', new TextEncoder().encode('{"clips": ["A"')).problem!, /no JSON/)
}

// ---- the character designer's outfits: files beside the character's own, worn by nobody of themselves ----
{
  const m = { characters: [{ id: 'stone', name: 'Stone', file: 'fighters/stone.glb', bends: ['stone'] }, { id: 'fire', name: 'Fire', file: 'fighters/fire.glb', bends: ['fire'] }] }
  const b = (path: string, from?: DropFile['from']) => file(path, info('body'), from)
  const d = drop(notes('animation-manifest.json', m), b('fighters/fire_samurai.glb'), b('fighters/stone_battlegear.glb'), b('fighters/air-battlegear.glb'), b('fighters/V68_samurai.glb'), b('fighters/stone.glb'), b('fighters/fire.glb'))
  assert.deepEqual(d.characters.slice(0, 2).map((c) => [c.id, c.tier]), [['stone', undefined], ['fire', undefined]], 'the people first')
  assert.deepEqual(Object.fromEntries(d.characters.slice(2).map((c) => [c.id, [c.tier, c.bends.join(' ')]])), {
    'fire-samurai': ['samurai', 'fire'], 'stone-battlegear': ['battlegear', 'stone'], 'air-battlegear': ['battlegear', 'air'], 'v68-samurai': ['samurai', 'stone'],
  })
  // named in the manifest, whatever the file is called
  const told = drop(notes('m.json', { characters: [...m.characters, { id: 'fire_battlegear', file: 'fighters/x.glb', bends: ['fire'] }] }), b('fighters/x.glb'), b('fighters/fire.glb'))
  assert.equal(told.characters.find((c) => c.tier)?.id, 'fire-battlegear')
  // one picked on this device is clothes too, not a new V68
  assert.deepEqual(drop(b('fire_samurai.glb', 'device')).characters.map((c) => [c.id, c.tier]), [['fire-samurai', 'samurai']])
}

// ---- the character designer's gauntlets and accessories: worn by somebody, nobody by themselves ----
{
  const m = {
    characters: [{ id: 'fire', name: 'Fire', file: 'fighters/fire.glb', bends: ['fire'], outfits: { samurai: { parts: ['Skin', 'Eyes'] } } }],
    outfits: { robe: ['Skin', 'Eyes', 'Hair'], samurai: { fire: 'fighters/fire_samurai.glb' } },
    gear: { items: { kote: { name: 'Samurai Kote', slot: 'arms', hides: ['Bracers'] } }, files: { fire: 'gear/fire_gear.glb' } },
  }
  assert.deepEqual(manifestOf([notes('animation-manifest.json', m)])?.clips ?? [], [], 'parts of an outfit are not clips')
  const b = (path: string, from?: DropFile['from']) => file(path, info('body'), from)
  const d = drop(notes('animation-manifest.json', m), b('gear/fire_gear.glb'), b('gear/V68-gear.glb'), b('fighters/fire.glb'), b('fighters/fire_battle_gear.glb'))
  assert.deepEqual(d.gear.map((g) => [g.of, g.file.path]), [['fire', 'gear/fire_gear.glb'], ['v68', 'gear/V68-gear.glb']])
  assert.deepEqual(d.characters.map((c) => [c.id, c.tier]).filter(([id]) => String(id).startsWith('fire')), [['fire', undefined], ['fire-battlegear', 'battlegear']], 'battlegear is an outfit, not gear')
  assert.ok(!d.characters.some((c) => c.files.some((f) => /_gear|-gear/.test(f.path) && f.path.startsWith('gear/'))))
  assert.deepEqual(drop(b('fire_gear.glb', 'device')).characters, [], 'picked on this device it is no new V68')
}

// ---- who is who ----
const manifest = {
  characters: [{ id: 'v68', name: 'V68', file: 'characters/V68_hooded.glb', bends: ['earth', 'stone', 'water', 'ice'] }, { id: 'fire', name: 'Hale', file: 'characters/fire.glb', bends: ['fire'] }],
  clips: [{ name: 'Loco_Walk_Fwd', role: 'walk.f', file: 'packs/loco.glb' }],
}
{
  const body = info('body')
  const d = drop(notes('animation-manifest.json', manifest), file('characters/V68_hooded.glb', body), file('characters/air_robe.glb', body), file('characters/fire.glb', body), file('packs/loco.glb', info('pack', ['Loco_Walk_Fwd'])), file('packs/earth.glb', info('body', ['Bend_E02_StoneWall_v03'])), file('V68.glb', body))
  assert.deepEqual(who(d), ['v68: characters/V68_hooded.glb > V68.glb (earth stone water ice)', 'fire: characters/fire.glb (fire)', 'air-robe: characters/air_robe.glb (air)'])
  assert.deepEqual(d.packs.map((f) => f.path), ['packs/loco.glb', 'packs/earth.glb']) // (the second has the mannequin in it)
  assert.deepEqual([d.told, d.notes], [true, []])
  // nobody has said anything: names decide
  assert.deepEqual(who(drop(file('V68-preview.glb', body), file('Air_Samurai.glb', body))), ['v68: V68-preview.glb', 'air-samurai: Air_Samurai.glb (air)'])
  assert.deepEqual(who(drop(file('hooded.glb', info('body', ['Idle'])))), ['hooded: hooded.glb'])
  assert.deepEqual(who(drop(file('V68_moves.glb', info('body', ['Idle'])))), ['v68: V68_moves.glb']) // the only body there is
  assert.deepEqual(who(drop(file('Athlete_V68.glb', body), file('Fire.glb', body))), ['v68: Athlete_V68.glb', 'fire: Fire.glb (fire)'])
  // what the forge's own exporter writes beside it
  for (const character of ['Athlete_V68.blend', 'test body in its test robe']) assert.deepEqual(who(drop(notes('characters/V68.clips.json', { file: 'V68.glb', character, clips: [] }), file('characters/V68.glb', body))), ['v68: characters/V68.glb'])
  const two = drop(file('V68.glb', body), file('V68_moves.glb', info('body', ['Idle'])))
  assert.deepEqual([who(two), two.packs.map((f) => f.path)], [['v68: V68.glb'], ['V68_moves.glb']])
  // a body picked on this device is the character, whatever it is called, and comes before the site's
  assert.deepEqual(who(drop(file('my hero.glb', body, 'device'), file('characters/V68.glb', body))), ['v68: my hero.glb* > characters/V68.glb'])
  assert.deepEqual(who(drop(file('V68.glb', body, 'device'), file('Fire.glb', body, 'device'), file('V68.glb', body))), ['v68: V68.glb* > V68.glb', 'fire: Fire.glb* (fire)'])
  // a pack picked here stands in for the site's of the same name
  const newer = drop(file('Loco.glb', info('pack', ['Walk']), 'device'), file('packs/loco.glb', info('pack', ['Walk'])), file('packs/earth.glb', info('pack', ['Wall'])))
  assert.deepEqual(newer.packs.map((f) => f.path), ['Loco.glb', 'packs/earth.glb'])
  // what cannot be used is left out and named
  const bad = drop(notes('animation-manifest.json', manifest), file('packs/x.glb', info('pack', [], { problem: 'There are no movements in this file.' })), file('y.glb', info('bad', [], { problem: 'The file is empty.' })))
  assert.deepEqual([bad.packs.length, bad.characters.length, bad.notes.length], [0, 0, 3])
  assert.match(bad.notes[2], /names characters whose files are not there: V68 .*Hale/)
}
assert.deepEqual(['Earth_Samurai', 'WaterRobe', 'ice queen', 'fire', 'Air v2', 'V68'].map((n) => bendsFrom(n).join(' ')), ['earth stone', 'water ice', 'ice', 'fire', 'air', ''])

// ---- what a body can play ----
{
  const d = drop(
    notes('animation-manifest.json', {
      characters: manifest.characters,
      clips: [
        { name: 'StoneWall', role: 'earth.wall', file: 'packs/earth.glb', fx: [{ frame: 14, name: 'stomp' }, { frame: 22, name: 'wall' }], hit: [22, 90], stamina: 20 },
        { name: 'FireStance', role: 'idle.fire', file: 'characters/fire.glb' },
        { name: 'Loco_Walk_Fwd', role: 'walk.f' },
        { name: 'Never_Made' },
      ],
    }),
    file('characters/V68_hooded.glb', info('body', ['Idle_Earth', 'Bend_W04_TidalRush_v01'])),
    file('characters/fire.glb', info('body', ['FireStance', 'Idle_Earth'])),
    file('packs/earth.glb', info('pack', [['StoneWall', 1.6], 'Seismic_Stomp', 'Wobble'])),
    file('packs/loco.glb', info('pack', ['Loco_Walk_Fwd', 'Loco_Sprint'])),
  )
  const v68 = kitFor(d, d.characters[0].files[0])
  assert.deepEqual([...v68.real].sort(), ['earth.stomp', 'earth.wall', 'idle.earth', 'sprint', 'walk.f', 'water.tide.sphere', 'water.tide.surge'])
  assert.equal(v68.manifest.clips.find((c) => c.name === 'FireStance'), undefined)
  const wall = v68.manifest.clips.find((c) => c.name === 'StoneWall')!
  assert.deepEqual([wall.role, wall.seconds, wall.hit![1], wall.stamina], ['earth.wall', 1.6, 1.6, 20])
  assert.deepEqual([...kitFor(d, d.characters[1].files[0]).real].sort(), ['earth.stomp', 'earth.wall', 'idle.earth', 'idle.fire', 'sprint', 'walk.f'])
  assert.deepEqual([...kitFor(d, null).real].sort(), ['earth.stomp', 'earth.wall', 'sprint', 'walk.f']) // the game's own captains: the packs
  assert.deepEqual([...kitFor(d, null, []).real], [])
  const said = kitNotes(d, v68).join('\n')
  assert.match(said, /in none of the files: Never_Made/)
  assert.ok(!/FireStance/.test(said), said)
  assert.match(said, /No role for Wobble/)
  // the packs a fight shows most of come first
  assert.deepEqual(packOrder(d.packs, v68, ['earth']).map((f) => f.path), ['packs/loco.glb', 'packs/earth.glb'])
  // the wall's timing comes from the manifest
  const clips = planClips(v68)
  assert.deepEqual(clips.find((c) => c.name === 'StoneWall')!.fx.map((x) => x.name), ['stomp', 'wall'])
  const { book, made } = bookFrom(clips)
  assert.ok(made.includes('stone-wall'))
  assert.equal(book['stone-wall'].clip, 'StoneWall')
  assert.equal(book['stone-wall'].frames, 49)
}

// ---- what the setup row says ----
const say = (o: Partial<Parameters<typeof sayForge>[0]>) => sayForge({ body: null, trouble: null, others: [], packs: 0, left: 0, real: 0, ...o })
assert.equal(say({ body: 'V68', packs: 4, real: 96 }), 'V68 and 4 packs: 96 of the 100 moves are real, 4 use stand-ins')
assert.equal(say({ body: 'V68', packs: 5, real: ROLES.length }), 'V68 and 5 packs: all 100 moves are real')
assert.equal(say({ body: 'V68' }), 'V68: all 100 moves use stand-ins')
assert.equal(say({ body: 'V68', others: ['Hale'], packs: 1, real: 40, left: 1 }), 'V68, Hale and 1 pack: 40 of the 100 moves are real, 60 use stand-ins. 1 file was left out.')
assert.equal(say({ packs: 2, real: 30 }), "2 packs on the game's samurai: 30 of the 100 moves are real, 70 use stand-ins")
assert.equal(say({ trouble: 'The skeleton is a different one.' }), 'Not used: The skeleton is a different one.')
assert.equal(say({ body: 'V68', real: 20, extra: 'It is heavy: phones may struggle with it.' }), 'V68: 20 of the 100 moves are real, 80 use stand-ins. It is heavy: phones may struggle with it.')
assert.equal(say({}), '')

// ---- a skeleton with the right names and other axes is told apart ----
{
  // a figure built from its joints' places: each bone's y runs along it, and its x points where the game's skeleton has it
  type V = [number, number, number]
  const at: Record<string, [parent: string, place: V, y: V, x: V]> = { root: ['', [0, 0, 0], [0, 0, -1], [1, 0, 0]] }
  const put = (n: string, parent: string, place: V, y: V, x: V) => void (at[n] = [parent, place, y, x])
  put('pelvis', 'root', [0, 0.95, 0], [0, 1, 0], [1, 0, 0])
  ;['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head'].forEach((n, i, l) => put(n, i ? l[i - 1] : 'pelvis', [0, 1.05 + i * 0.13, 0], [0, 1, 0], [1, 0, 0]))
  for (const [s, k] of [['l', 1], ['r', -1]] as const) {
    put(`clavicle_${s}`, 'spine_03', [0.03 * k, 1.45, 0], [k, 0, 0], [0, 0, k])
    ;['upperarm', 'lowerarm', 'hand'].forEach((n, i, l) => put(`${n}_${s}`, i ? `${l[i - 1]}_${s}` : `clavicle_${s}`, [(0.2 + i * 0.27) * k, 1.45, 0], [k, 0, 0], [0, -k, 0]))
    put(`thigh_${s}`, 'pelvis', [0.1 * k, 0.92, 0], [0, -1, 0], [1, 0, 0])
    put(`calf_${s}`, `thigh_${s}`, [0.1 * k, 0.5, 0], [0, -1, 0], [1, 0, 0])
    put(`foot_${s}`, `calf_${s}`, [0.1 * k, 0.1, 0], [0, 0, 1], [1, 0, 0])
    put(`ball_${s}`, `foot_${s}`, [0.1 * k, 0.1, 0.14], [0, 0, 1], [-1, 0, 0])
  }
  const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  /** the turn whose axes are x, y, z */
  const turn = (x: V, y: V, z: V): number[] => {
    const best = [0, 0, 0, 1]
    const m = [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]]
    const w = Math.sqrt(Math.max(0, 1 + m[0][0] + m[1][1] + m[2][2])) / 2
    if (w > 1e-3) return [(m[2][1] - m[1][2]) / (4 * w), (m[0][2] - m[2][0]) / (4 * w), (m[1][0] - m[0][1]) / (4 * w), w]
    const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2
    const [j, k] = [(i + 1) % 3, (i + 2) % 3]
    best[i] = Math.sqrt(Math.max(0, 1 + m[i][i] - m[j][j] - m[k][k])) / 2
    best[j] = (m[j][i] + m[i][j]) / (4 * best[i])
    best[k] = (m[k][i] + m[i][k]) / (4 * best[i])
    best[3] = 0
    return best
  }
  const rig = (change: (n: string, y: V, x: V) => [V, V] = (_, y, x) => [y, x]) => {
    const axes = (n: string): [V, V, V] => {
      const [y, x] = change(n, at[n][2], at[n][3])
      return [x, y, cross(x, y)]
    }
    return rigFrom(Object.entries(at).map(([name, [parent, place]]) => {
      const up: [V, V, V] = parent ? axes(parent) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
      const from = parent ? at[parent][1] : [0, 0, 0]
      const d: V = [place[0] - from[0], place[1] - from[1], place[2] - from[2]]
      const local = (v: V): V => [dot(v, up[0]), dot(v, up[1]), dot(v, up[2])]
      const [x, y, z] = axes(name).map(local) as [V, V, V]
      return { name, parent, position: local(d), quaternion: turn(x, y, z) }
    })).rest!
  }
  assert.equal(rigProblem(rig()), null)
  // rolled a quarter about its own length: the elbow would bend sideways
  assert.match(rigProblem(rig((n, y, x) => (n === 'lowerarm_l' ? [y, cross(x, y)] : [y, x])))!, /turned another way.*lowerarm_l/)
  // bones that run along their x axis, as some programs make them
  assert.match(rigProblem(rig((n, y, x) => (/calf|thigh/.test(n) ? [cross(y, x), y] : [y, x])))!, /thigh_l/)
}

// ---- character-forge's bending library: a pack and a fighter of the same name, each in its folder ----
{
  const people = { fighters: { stone: { file: 'fighters/stone.glb', element: 'stone' }, fire: { file: 'fighters/fire.glb', element: 'fire', parts: ['Skin', 'Eyes', 'Hair', 'Suit'] } } }
  const book = {
    packs: { fire: { file: 'packs/fire.glb', clips: ['Fire_Jab_Left'] } },
    clips: { Fire_Jab_Left: { pack: 'fire', frames: 31, duration: 1, fx: [{ name: 'fire_jab', frame: 10 }], cancel: [{ start: 16, end: 31, into: 'any' }] } },
  }
  const site = [
    notes('animation-manifest.json', book), notes('fighters/fighters.json', people), file('fighters/fire.glb', info('body')), file('fighters/stone.glb', info('body')),
    file('packs/fire.glb', info('pack', ['Fire_Jab_Left'])),
  ]
  const d = drop(...site)
  assert.deepEqual(who(d), ['stone: fighters/stone.glb (stone)', 'fire: fighters/fire.glb (fire)'])
  assert.deepEqual([d.packs.map((p) => p.path), d.characters.map((c) => !!c.plain)], [['packs/fire.glb'], [false, true]])
  for (const f of [null, ...d.characters.map((c) => c.files[0])]) {
    const c = kitFor(d, f).manifest.clips.find((x) => x.name === 'Fire_Jab_Left')!
    assert.deepEqual([c.role, c.fx.map((x) => [x.name, Math.round(x.t * 30)]), c.cancel?.map((t) => Math.round(t * 30))], ['fire.jab.l', [['fire_jab', 9]], [15, 30]], `on ${f?.path ?? 'the captains'}`)
  }
  // the folders lie somewhere else, and only one of the two came: still the pack's own
  const moved = drop(notes('a.json', book), file('old/export/packs/fire.glb', info('pack', ['Fire_Jab_Left'])), file('fire.glb', info('body')))
  assert.equal(kitFor(moved, null).manifest.clips[0].fx.length, 1)
  // a fighter picked on this device never stands in for the site's pack of the same name
  assert.deepEqual(drop(file('fire.glb', info('body'), 'device'), ...site).packs.map((p) => p.path), ['packs/fire.glb'])
  assert.deepEqual(drop(file('fire.glb', info('pack', ['Fire_Jab_Left']), 'device'), ...site).packs.map((p) => p.path + p.from), ['fire.glbdevice'])
}

// ---- what is kept on a device: an export picked folder by folder ----
{
  const f = (name: string, kind: FileInfo['kind']) => ({ name, info: info(kind) })
  const keep = (had: ReturnType<typeof f>[], files: ReturnType<typeof f>[]) => {
    const { stays, names } = shelve(had, files)
    return [...names, ...stays.map((k) => k.name)]
  }
  const packs = [f('fire.glb', 'pack'), f('air.glb', 'pack')]
  assert.deepEqual(keep([], packs), ['fire.glb', 'air.glb'])
  assert.deepEqual(keep(packs, [f('fire.glb', 'body'), f('stone.glb', 'body')]), ['body/fire.glb', 'stone.glb', 'fire.glb', 'air.glb'])
  assert.deepEqual(keep(packs, [f('manifest.json', 'notes')]), ['manifest.json', 'fire.glb', 'air.glb'])
  // one pack: only the one of its name goes; several: all packs; one body: the body before it
  assert.deepEqual(keep([...packs, f('stone.glb', 'body')], [f('fire.glb', 'pack')]), ['fire.glb', 'air.glb', 'stone.glb'])
  assert.deepEqual(keep([...packs, f('stone.glb', 'body')], [f('water.glb', 'pack'), f('earth.glb', 'pack')]), ['water.glb', 'earth.glb', 'stone.glb'])
  assert.deepEqual(keep([...packs, f('old.glb', 'body')], [f('V68.glb', 'body')]), ['V68.glb', 'fire.glb', 'air.glb'])
  // both of one name in one go
  assert.deepEqual(keep([], [f('fire.glb', 'pack'), f('fire.glb', 'body')]), ['fire.glb', 'body/fire.glb'])
}

console.log('motion-loader: ok')
