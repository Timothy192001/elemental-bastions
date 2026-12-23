/**
 * A made-up export to try the drop-in loader with, cut from clips that exist: a character without clips, two packs with
 * split clips under new names, and what a manifest says of them, once in the documented shape and once in a messy one.
 *
 *   node --experimental-strip-types tools/forge/sample.ts <V68-preview.glb> <folder to write to>
 *
 * Writes `documented/` and `messy/` there, each as `public/models/forge/` would look. `--broken` puts mistakes in, for
 * check.ts to find. Never write into public/: a sample is no part of the game.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { sampleRoot, toPoseClip, type TrackClip } from '../../src/game/motion-clip.ts'
import { readMotion, splitGlb, type GlbMotion } from '../../src/game/motion-glb.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const CAPTAINS = join(HERE, '../../public/models/rigged/captain_anims.glb')

// new name, role, old name, frames of it (first, last), effects by the new clip's frame, hit, cancel, stamina, cooldown
type Row = [name: string, role: string, from: string, first?: number, last?: number, fx?: Record<number, string>, hit?: number[] | null, cancel?: number | null, stamina?: number, cooldown?: number]

/** Moves cut from the V68 kit, as the brief wants them: one clip for each part. */
const BENDING: Row[] = [
  ['Bend_E01_Splitstone_v03', 'earth.splitstone', 'Bend_E01_Splitstone_v01', 1, 46, { 20: 'wedge', 24: 'split' }, [24, 32], 36, 18, 2],
  ['Bend_E02_StoneWall_v03', 'earth.wall', 'Bend_E02_StoneWall_v01', 1, 49, { 14: 'stomp', 22: 'wall', 38: 'release' }, [22, 30], 38, 22, 4],
  ['Bend_E03_SlabShot_v03', 'earth.slab', 'Bend_E03_SlabShot_v01', 1, 37, { 6: 'slab', 20: 'launch' }, [20, 28], 28, 14, 1.5],
  ['Bend_E04_RockGauntlets_Equip_v03', 'earth.gauntlets', 'Bend_E04_RockGauntlets_v01', 1, 18, { 13: 'gloves' }, null, 15, 10, 3],
  ['Bend_E04_RockGauntlets_Uppercut_v03', 'earth.gauntlets.uppercut', 'Bend_E04_RockGauntlets_v01', 18, 34, { 8: 'uppercut' }, [8, 12], 13, 6, 0],
  ['Bend_E04_RockGauntlets_Hammer_v03', 'earth.gauntlets.hammer', 'Bend_E04_RockGauntlets_v01', 34, 58, { 8: 'hammer', 16: 'off' }, [8, 13], 18, 6, 0],
  ['Bend_S01_EarthBlock_v03', 'stone.block', 'Bend_S01_EarthBlock_v01', 1, 43, { 12: 'block', 22: 'impact', 30: 'push', 36: 'off' }, [22, 34], 34, 12, 2],
  ['Bend_S02_MountainSpikes_v03', 'stone.spikes', 'Bend_S02_MountainSpikes_v01', 1, 50, { 18: 'spikes', 29: 'wave2', 40: 'off' }, [18, 34], 40, 26, 4],
  ['Bend_S03_StoneRide_Mount_v03', 'stone.ride.mount', 'Bend_S03_StoneRide_v01', 1, 18, { 11: 'ride' }, null, 15, 24, 5],
  ['Bend_S03_StoneRide_Surf_v03', 'stone.ride.surf', 'Bend_S03_StoneRide_v01', 18, 50],
  ['Bend_S03_StoneRide_Dismount_v03', 'stone.ride.dismount', 'Bend_S03_StoneRide_v01', 50, 73, { 14: 'land' }, [14, 18], 18, 0, 0],
  ['Bend_W01_WaterJet_v03', 'water.jet', 'Bend_W01_WaterJet_v01', 1, 43, { 8: 'gather', 21: 'jet', 29: 'off' }, [21, 29], 31, 15, 1.7],
  ['Bend_W02_IceWall_v03', 'ice.wall', 'Bend_W02_IceWall_v01', 1, 49, { 8: 'gather', 18: 'waterWall', 23: 'freeze', 37: 'off' }, [23, 31], 37, 22, 4],
  ['Bend_W03_IceSpikes_v03', 'ice.spikes', 'Bend_W03_IceSpikes_v01', 1, 46, { 6: 'gather', 16: 'right', 22: 'left', 29: 'right' }, [16, 33], 34, 20, 3],
  ['Bend_W04_TidalRush_Sphere_v03', 'water.tide.sphere', 'Bend_W04_TidalRush_v01', 1, 22, { 8: 'sphere' }, null, 18, 32, 6],
  ['Bend_W04_TidalRush_Surge_v03', 'water.tide.surge', 'Bend_W04_TidalRush_v01', 22, 61, { 6: 'rush', 19: 'off' }, [6, 18], 20, 0, 0],
  ['Evade_Dodge_Spin_v03', 'dodge.spin', 'Bend_S04_Dodge_v01', 1, 31, { 4: 'slip', 21: 'recover' }, null, 21, 12, 1.6],
  ['React_BreakFree_v03', 'breakfree', 'Bend_R01_BreakFree_v01', 1, 54, { 1: 'shell', 6: 'crack', 16: 'crack', 26: 'burst' }, null, 34, 0, 0],
]
/** Getting about and getting hit, from the captains' clips. */
const MOVES: Row[] = [
  ['Loco_Idle_Earth_v01', 'idle.earth', 'Idle_Loop'],
  ['Loco_Walk_Fwd_v01', 'walk.f', 'Walk_Loop'],
  ['Loco_Run_Fwd_v01', 'jog.f', 'Jog_Fwd_Loop'],
  ['Loco_Sprint_v01', 'sprint', 'Sprint_Loop'],
  ['Jump_Takeoff_v01', 'jump', 'Jump_Start'],
  ['Jump_Apex_Loop_v01', 'apex', 'Jump_Loop'],
  ['Land_Soft_v01', 'land.soft', 'Jump_Land'],
  ['Land_Roll_v01', 'land.roll', 'Roll'],
  ['React_Hit_Front_v01', 'hit.front', 'Hit_Chest'],
  ['React_Knockback_v01', 'knockback', 'Hit_Knockback'],
  ['React_Knockdown_v01', 'knockdown', 'Death01'],
]
const LOOPS = new Set(['stone.ride.surf', 'idle.earth', 'walk.f', 'jog.f', 'sprint', 'apex'])

export function openGlb(path: string): ArrayBuffer {
  const b = readFileSync(path)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}

function writeGlb(json: unknown, bin: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const a = text.length + ((4 - (text.length % 4)) % 4)
  const b = bin.length + ((4 - (bin.length % 4)) % 4)
  const out = new Uint8Array(28 + a + b)
  out.fill(0x20, 20, 20 + a)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x46546c67, true)
  v.setUint32(4, 2, true)
  v.setUint32(8, out.length, true)
  v.setUint32(12, a, true)
  v.setUint32(16, 0x4e4f534a, true)
  out.set(text, 20)
  v.setUint32(20 + a, b, true)
  v.setUint32(24 + a, 0x004e4942, true)
  out.set(bin, 28 + a)
  return out
}

/** The same character without its clips. */
function bodyOnly(data: ArrayBuffer): Uint8Array {
  const { json, bin } = splitGlb(data)
  delete (json as { animations?: unknown }).animations
  return writeGlb(json, bin)
}

/** A part of a clip, frame `first` to `last` (1 = the start), as Blender would bake it: a key on every frame. */
function cut(c: TrackClip, name: string, first: number, last: number): TrackClip {
  const n = last - first + 1
  const times = Float32Array.from({ length: n }, (_, i) => i / 30)
  return {
    name, duration: (n - 1) / 30,
    tracks: c.tracks.map((t) => {
      const wide = t.path === 'position' ? 3 : 4
      const values = new Float32Array(n * wide)
      for (let i = 0; i < n; i++) {
        const at = Math.min((first - 1 + i) / 30, t.times[t.times.length - 1])
        let k = 0
        while (k < t.times.length - 2 && t.times[k + 1] <= at) k++
        const k1 = Math.min(k + 1, t.times.length - 1)
        const u = k1 > k ? Math.min(1, Math.max(0, (at - t.times[k]) / (t.times[k1] - t.times[k]))) : 0
        let d = 0
        for (let j = 0; j < wide; j++) d += t.values[k * wide + j] * t.values[k1 * wide + j]
        const s = wide === 4 && d < 0 ? -1 : 1
        for (let j = 0; j < wide; j++) values[i * wide + j] = t.values[k * wide + j] * (1 - u) + t.values[k1 * wide + j] * s * u
        if (wide === 4) {
          const l = Math.hypot(...values.subarray(i * 4, i * 4 + 4)) || 1
          for (let j = 0; j < 4; j++) values[i * 4 + j] /= l
        }
      }
      return { bone: t.bone, path: t.path, times, values }
    }),
  }
}

/** A file of clips and their skeleton, without a body. */
function packOf(from: GlbMotion, clips: readonly TrackClip[], marks: ReadonlyMap<string, Record<number, string>>): Uint8Array {
  const nodes = from.json.nodes!.map(({ name, translation, rotation, scale, children, matrix }) => ({ name, translation, rotation, scale, children, matrix }))
  const chunks: Uint8Array[] = []
  const views: unknown[] = []
  const accessors: unknown[] = []
  let at = 0
  const put = (a: Float32Array, type: string, wide: number): number => {
    const min = wide === 1 ? [Math.min(...a)] : undefined
    const max = wide === 1 ? [Math.max(...a)] : undefined
    views.push({ buffer: 0, byteOffset: at, byteLength: a.byteLength })
    chunks.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    at += a.byteLength
    return accessors.push({ bufferView: views.length - 1, componentType: 5126, count: a.length / wide, type, min, max }) - 1
  }
  const animations = clips.map((c) => {
    const times = put(c.tracks[0].times as Float32Array, 'SCALAR', 1)
    const samplers = c.tracks.map((t) => ({ input: times, output: put(t.values as Float32Array, t.path === 'position' ? 'VEC3' : 'VEC4', t.path === 'position' ? 3 : 4), interpolation: 'LINEAR' }))
    const events = marks.get(c.name)
    return {
      name: c.name, samplers,
      channels: c.tracks.map((t, i) => ({ sampler: i, target: { node: nodes.findIndex((n) => n.name === t.bone), path: t.path === 'position' ? 'translation' : 'rotation' } })),
      ...(events ? { extras: { fps: 30, frames: Math.round(c.duration * 30) + 1, events } } : {}),
    }
  })
  const bin = new Uint8Array(at)
  let o = 0
  for (const c of chunks) {
    bin.set(c, o)
    o += c.length
  }
  return writeGlb({ asset: { version: '2.0', generator: 'elemental-bastions tools/forge/sample.ts' }, scene: 0, scenes: from.json.scenes, nodes, animations, accessors, bufferViews: views, buffers: [{ byteLength: at }] }, bin)
}

/** Where a clip carries the figure: forward, left, up (m), yaw (degrees). */
export function travelOf(c: TrackClip, from: Pick<GlbMotion, 'rest' | 'scale'>): { forward: number; left: number; up: number; yaw: number } {
  const p = toPoseClip(c, { rest: from.rest!, scale: from.scale, loop: false, name: c.name })
  const r = [0, 0, 0, 0]
  sampleRoot(r, p, p.duration)
  const cm = (x: number) => Math.round(x * 100) / 100 + 0
  return { forward: cm(r[2]), left: cm(r[0]), up: cm(r[1]), yaw: cm((r[3] * 180) / Math.PI) }
}

export async function writeSample(preview: string, out: string, broken = false): Promise<void> {
  await MeshoptDecoder.ready
  const body = openGlb(preview)
  const packs = [
    { file: 'packs/earth_water.glb', rows: BENDING, from: readMotion(body, { meshopt: MeshoptDecoder }) },
    { file: 'packs/locomotion.glb', rows: MOVES, from: readMotion(openGlb(CAPTAINS), { meshopt: MeshoptDecoder }) },
  ].map((p) => {
    const clips = p.rows.map(([name, , old, first = 1, last]) => {
      const src = p.from.clips.find((c) => c.name === old)
      if (!src) throw new Error(`${old} is not in the file`)
      return cut(src, name, first, last ?? Math.round(src.duration * 30) + 1)
    })
    return { ...p, clips }
  })
  const frames = (c: TrackClip) => Math.round(c.duration * 30) + 1
  const rows = packs.flatMap((p) => p.rows.map((row, i) => ({ row, clip: p.clips[i], file: p.file, travel: travelOf(p.clips[i], p.from) })))
  if (broken) {
    rows.find((r) => r.row[1] === 'stone.block')!.travel.forward += 0.3 // not what the clip does
    rows.find((r) => r.row[1] === 'water.jet')!.row = ['Bend_W01_WaterJet_v03', 'water.jet', '', 1, 43, undefined, [21, 60], 31, 15, 1.7] // no effects, and a window past the end
  }

  // as docs/forge-drop-in.md asks for it
  const documented = {
    version: 1, fps: 30, frame_base: 1,
    characters: [{ id: 'v68', name: 'V68', file: 'characters/V68.glb', bends: ['earth', 'stone', 'water', 'ice'] }],
    clips: [
      ...rows.map(({ row: [name, role, , , , fx, hit, cancel, stamina, cooldown], clip, file, travel }) => ({
        name, role, file, seconds: Math.round(clip.duration * 1000) / 1000, loop: LOOPS.has(role),
        root_motion: { forward: travel.forward, left: travel.left, up: travel.up, yaw_deg: travel.yaw },
        fx: Object.entries(fx ?? {}).map(([frame, n]) => ({ frame: Number(frame), name: n })),
        ...(hit ? { hit } : {}), ...(cancel ? { cancel: [cancel, frames(clip)] } : {}),
        ...(stamina === undefined ? {} : { stamina, cooldown }),
      })),
      ...(broken ? [{ name: 'Bend_Never_Made_v01', role: 'earth.boulder' }] : []),
    ],
  }

  // the same said in another way: groups, other keys, Blender's axes, no roles, one of the packs only through its file
  const group = (p: (typeof packs)[number]) => ({
    glb: `./${p.file}`,
    animations: Object.fromEntries(rows.filter((r) => r.file === p.file).map(({ row: [name, , , , , fx, hit, cancel, stamina, cooldown], clip, travel }) => [`Armature|${name}`, {
      durationFrames: frames(clip),
      loopFlag: /Loop|Idle|Walk|Run|Sprint|Surf/.test(name) ? 'yes' : 'no',
      rootMotionDelta: [travel.left, -travel.forward, travel.up],
      ...(fx ? { fxSpawnFrame: Number(Object.keys(fx)[0]), fx_events: Object.entries(fx).map(([f, n]) => `${f}:${n}`) } : {}),
      hitboxWindow: hit ? { startFrame: hit[0], endFrame: hit[1] } : null,
      ...(cancel ? { cancel_combo_window: `${cancel}-${frames(clip)}` } : {}),
      staminaCost: stamina ?? 'none', cooldownSec: cooldown ?? 0,
    }])),
  })
  const messy = {
    schema: 'character-forge/animations', exportedBy: 'Blender', rig: { up: '+Z', forward: '-Y', joints: 65 }, frameRate: '30',
    fighters: { v68: { displayName: 'V68', glb: 'characters\\V68.glb', elements: 'Earth / Stone / Water / Ice' } },
    animation_packs: packs.map(group),
  }

  for (const [name, sheet] of [['documented', documented], ['messy', messy]] as const) {
    const dir = resolve(out, name)
    mkdirSync(join(dir, 'characters'), { recursive: true })
    mkdirSync(join(dir, 'packs'), { recursive: true })
    writeFileSync(join(dir, 'characters/V68.glb'), bodyOnly(body))
    for (const p of packs) writeFileSync(join(dir, p.file), packOf(p.from, p.clips, name === 'messy' ? new Map(p.rows.flatMap((r) => (r[5] ? [[r[0], r[5]] as const] : []))) : new Map()))
    writeFileSync(join(dir, 'animation-manifest.json'), JSON.stringify(sheet, null, 2))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [preview, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  if (!preview || !out) {
    console.error('sample.ts <V68-preview.glb> <folder to write to> [--broken]')
    process.exit(2)
  }
  await writeSample(preview, out, process.argv.includes('--broken'))
  console.log(`A sample export is in ${resolve(out)}: documented/ and messy/.`)
}
