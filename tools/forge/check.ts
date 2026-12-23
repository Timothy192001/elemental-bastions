/**
 * What the game would make of character-forge's export, for the people who make it (docs/forge-drop-in.md):
 *
 *   npm run forge:check                 public/models/forge/ (and public/models/V68.glb)
 *   npm run forge:check -- <folder>     an export that is not dropped in yet
 *   ... -- --for fire                   the table for another character than the first
 *   ... -- --json                       everything as JSON, for a script
 *
 * Ends with 1 only when something would not play at all: a character or a pack the game has to refuse, a manifest it
 * cannot read. Everything else is a thing to look at.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GEAR_ITEMS, pieceOf } from '../../src/game/forge-gear.ts'
import { readGlb, rigProblem } from '../../src/game/bending-glb.ts'
import { clipFeet, cutClip, framePose, sampleRoot, toPoseClip, travels, type PoseClip } from '../../src/game/motion-clip.ts'
import { fitToGame } from '../../src/game/motion-fit.ts'
import { lookInside, manifestOf, sortDrop, type DropFile } from '../../src/game/motion-files.ts'
import { readMotion, splitGlb } from '../../src/game/motion-glb.ts'
import { kitFor, kitNotes } from '../../src/game/motion-kit.ts'
import { mergeManifests, parseManifest, plainName, sayList } from '../../src/game/motion-manifest.ts'
import { quatApart } from '../../src/game/motion-math.ts'
import { makeJoints, makePose, placeJoints } from '../../src/game/motion-pose.ts'
import { BONE, BONE_COUNT, BONES, CLOTH_START, FINGER_START, restPoint, type RigRest } from '../../src/game/motion-rig.ts'
import { EXTRAS, extraFor, ROLES, roleById, type RoleId } from '../../src/game/motion-roles.ts'
import type { ManifestClip } from '../../src/game/motion-types.ts'
import { forgeFiles } from './vite-forge.ts'

const HERE = join(dirname(fileURLToPath(import.meta.url)), '../../public/models/forge')

/** From where on a thing is worth a line. */
const LIMIT = { travel: 0.05, turn: 10, seam: 0.15, under: 0.03, slide: 0.08, triangles: 150_000, megabytes: 45, picture: 2048 }
/** moves whose feet stand on something that travels, or skim along by design */
const GLIDES = /ride|surf|surge|scooter|dash|mist|leap|knockback|kipup|pivot/

export interface ForgeCheck {
  folder: string
  characters: { id: string; name: string; file: string; bends: readonly string[]; megabytes: number; triangles: number; meters: number; bones: number; fingers: number; pictures: number; largestPicture: number; clips: number; real: number; problem: string | null }[]
  packs: { file: string; megabytes: number; clips: number; problem: string | null }[]
  /** gauntlets and accessories for the character designer; missing: what it offers and the file has not got */
  gear: { of: string; file: string; megabytes: number; items: string[]; missing: string[]; problem: string | null }[]
  /** the 100 roles for one character, or for the game's own samurai when there is none */
  for: string | null
  moves: { role: RoleId; title: string; group: string; clip: string | null; file: string | null; seconds: number | null }[]
  real: number
  standIns: number
  /** clips beside the 100 that have a use of their own */
  extras: { clip: string; title: string; use: string }[]
  /** what would not play at all */
  broken: string[]
  /** what plays, but should be looked at */
  look: string[]
}

const mb = (n: number): number => Math.round(n / 1e5) / 10
const cm = (m: number): string => `${Math.round(m * 100)} cm`

function open(file: string, path: string): DropFile {
  const b = readFileSync(file)
  const bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  return { path, from: 'site', bytes: bytes.byteLength, info: lookInside(path, bytes), read: async () => bytes }
}

/** Width of a PNG, JPEG or WebP (0: some other kind). */
function pictureSize(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 30) return 0
  if (v.getUint32(0) === 0x89504e47) return Math.max(v.getUint32(16), v.getUint32(20))
  if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    const kind = String.fromCharCode(...b.subarray(12, 16))
    if (kind === 'VP8X') return 1 + Math.max(b[24] | (b[25] << 8) | (b[26] << 16), b[27] | (b[28] << 8) | (b[29] << 16))
    if (kind === 'VP8L') return 1 + Math.max(((b[22] & 0x3f) << 8) | b[21], ((b[24] & 0x0f) << 10) | (b[23] << 2) | (b[22] >> 6))
    return Math.max(v.getUint16(26, true), v.getUint16(28, true)) & 0x3fff
  }
  if (v.getUint16(0) !== 0xffd8) return 0
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return 0
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return Math.max(v.getUint16(i + 5), v.getUint16(i + 7))
    i += 2 + v.getUint16(i + 2)
  }
  return 0
}

function picturesOf(data: ArrayBuffer): { count: number; largest: number } {
  try {
    const { json, bin } = splitGlb(data)
    const js = json as { images?: { bufferView?: number }[]; bufferViews?: { byteOffset?: number; byteLength: number }[] }
    const sizes = (js.images ?? []).map((i) => {
      const v = js.bufferViews?.[i.bufferView ?? -1]
      return v ? pictureSize(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)) : 0
    })
    return { count: sizes.length, largest: Math.max(0, ...sizes) }
  } catch {
    return { count: 0, largest: 0 }
  }
}

/**
 * What the feet of a clip do wrong. `under`: the deepest a sole goes below the floor. `slide`: how far the figure skates,
 * that is, both feet (or the only one that is down) move over the floor at once; a low step beside a standing foot is none.
 */
function feet(c: PoseClip, rest: RigRest, first = 0): { under: number; at: number; slide: number; from: number; to: number } {
  const p = makePose()
  const j = makeJoints()
  const out = { under: 0, at: 0, slide: 0, from: 0, to: 0 }
  const down = clipFeet(c, rest)
  const on = [down.left.down, down.right.down]
  let had: number[] | null = null
  let since = 0
  let far = 0
  for (let f = first; f < c.frames; f++) {
    framePose(p, c, f)
    placeJoints(j, p, rest, FINGER_START)
    const s = Math.sin(c.root[f * 4 + 3])
    const k = Math.cos(c.root[f * 4 + 3])
    const at: number[] = []
    for (const b of [BONE.footL, BONE.ballL, BONE.footR, BONE.ballR]) at.push(j.pos[b * 3] * k + j.pos[b * 3 + 2] * s + c.root[f * 4], -j.pos[b * 3] * s + j.pos[b * 3 + 2] * k + c.root[f * 4 + 2])
    for (const [foot, ball] of [[BONE.footL, BONE.ballL], [BONE.footR, BONE.ballR]]) {
      const low = Math.min(j.pos[foot * 3 + 1] - rest.ankle, j.pos[ball * 3 + 1] - rest.ball) + c.root[f * 4 + 1]
      if (-low > out.under) Object.assign(out, { under: -low, at: f + 1 })
    }
    // a foot that turns on its heel or its toes stands: the stiller end counts
    const went = had ? [0, 1].filter((i) => on[i][f] && on[i][f - 1]).map((i) => Math.min(...[0, 1].map((e) => Math.hypot(at[i * 4 + e * 2] - had![i * 4 + e * 2], at[i * 4 + e * 2 + 1] - had![i * 4 + e * 2 + 1])))) : []
    const d = went.length ? Math.min(...went) : 0
    if (d < 0.006) far = 0
    else {
      if (!far) since = f
      far += d
      if (far > out.slide) Object.assign(out, { slide: far, from: since, to: f + 1 })
    }
    had = at
  }
  return out
}

/** How far the last frame is from the first (radians, the joint furthest off), against its own biggest step. */
function seam(c: PoseClip): { gap: number; step: number; moves: number } {
  const apart = (a: number, b: number): number => {
    let most = 0
    for (let i = 1; i < FINGER_START; i++) most = Math.max(most, quatApart(c.rot, (a * BONE_COUNT + i) * 4, c.rot, (b * BONE_COUNT + i) * 4))
    return most
  }
  let step = 0
  let moves = 0
  for (let f = 1; f < c.frames; f++) {
    step = Math.max(step, apart(f - 1, f))
    moves = Math.max(moves, apart(0, f))
  }
  return { gap: apart(c.frames - 1, 0), step, moves }
}

export async function checkForge(folder: string, who?: string): Promise<ForgeCheck> {
  await MeshoptDecoder.ready
  const broken: string[] = []
  const look: string[] = []
  const files = forgeFiles(folder).map((p) => open(join(folder, p), p))
  const v68 = join(folder, '../V68.glb')
  if (resolve(folder) === resolve(HERE) && existsSync(v68)) files.push(open(v68, 'V68.glb'))
  const drop = sortDrop(files, manifestOf(files))
  for (const n of drop.notes) if (/ was left out\./.test(n)) broken.push(n)

  // every file with movements, read as the game reads it
  const odd = new Map<string, string[]>()
  const note = (what: string, clip: string) => void (odd.get(what)?.push(clip) ?? odd.set(what, [clip]))
  const made = new Map<string, { clip: PoseClip; rest: RigRest }>()
  const trouble = new Map<DropFile, string | null>()
  for (const f of [...drop.packs, ...drop.characters.flatMap((c) => c.files)]) {
    const pack = drop.packs.includes(f)
    let why = pack ? null : f.info.problem
    try {
      const m = why ? null : readMotion((await f.read())!, { meshopt: MeshoptDecoder })
      if (m && !m.rest) why = `Its movements are made on another skeleton: ${m.missing.length} of the game's bones are missing (${sayList(m.missing)}).`
      else if (m) why = rigProblem(m.rest!)
      if (m && !why) {
        f.info = { ...f.info, clips: m.clips.map((c) => [c.name, c.duration]) }
        const written = m.clips.filter((c) => Object.keys(c.extras).length)
        if (written.length) drop.manifest = mergeManifests([drop.manifest, { ...parseManifest({ clips: written.map((c) => ({ ...c.extras, name: c.name, file: f.path })) }), notes: [] }])
        for (const c of m.clips) if (!made.has(plainName(c.name))) made.set(plainName(c.name), { clip: toPoseClip(c, { rest: m.rest!, scale: m.scale, loop: false, name: c.name }), rest: m.rest! })
      }
    } catch (e) {
      why = `It could not be read (${e instanceof Error ? e.message : e}).`
    }
    trouble.set(f, why)
    if (why) broken.push(`${f.path}: ${why}`)
  }
  const packs = drop.packs.filter((f) => !trouble.get(f))
  const gear = await Promise.all(drop.gear.map(async ({ of, file }) => {
    const nodes = (splitGlb((await file.read())!).json as { nodes?: { name?: string; mesh?: number; extras?: Record<string, unknown> }[] }).nodes ?? []
    const has = nodes.flatMap((n) => (n.mesh === undefined ? [] : (pieceOf(n.name ?? '', n.extras ?? {}) ?? [])))
    const items = GEAR_ITEMS.filter((i) => has.some((p) => p.item === i))
    const missing = GEAR_ITEMS.flatMap((i) => (['robes', 'battlegear', 'samurai'] as const).filter((o) => !has.some((p) => p.item === i && p.outfit === o)).map((o) => `${i} for ${o}`))
    const problem = items.length ? null : 'Nothing in it is named after a gauntlet or an accessory (see docs/forge-drop-in.md).'
    if (problem) broken.push(`${file.path}: ${problem}`)
    else if (missing.length) look.push(`${file.path} has no ${sayList(missing)}: the game builds those itself.`)
    return { of, file: file.path, megabytes: mb(file.bytes), items, missing, problem }
  }))

  const characters = await Promise.all(drop.characters.flatMap((c) => c.files.map(async (f) => {
    const data = (await f.read())!
    const info = readGlb(data)
    const pictures = picturesOf(data)
    let meters = 0
    try {
      const { rest } = readMotion(data, { meshopt: MeshoptDecoder, want: () => false })
      if (rest) meters = (restPoint(rest, BONE.head)[1] - restPoint(rest, BONE.ballL)[1]) * 1.13
    } catch {
      // the file's trouble has been told above
    }
    const problem = trouble.get(f) ?? null
    if (!problem) {
      if (f.info.triangles > LIMIT.triangles || mb(f.bytes) > LIMIT.megabytes) look.push(`${f.path} is heavy (${mb(f.bytes)} MB, ${f.info.triangles.toLocaleString('en')} triangles): phones may struggle. Aim for under 20 MB and 80,000 triangles.`)
      if (f.bytes > 95e6) look.push(`${f.path} is ${mb(f.bytes)} MB: GitHub takes no file over 100 MB, so it could not be published.`)
      if (pictures.largest > LIMIT.picture) look.push(`${f.path} has pictures of ${pictures.largest} pixels: 2048 is as sharp as the game can show, and a quarter of the memory.`)
      if (meters < 1.6 || meters > 2.1) look.push(`${f.path} is ${meters.toFixed(2)} m tall, so the game scales it to 1.90 m.`)
      if (BONES.slice(FINGER_START, CLOTH_START).some((b) => !info!.joints.includes(b))) look.push(`${f.path} has no bones for some of its fingers, so its hands stay stiff.`)
    }
    return {
      id: c.id, name: c.name, file: f.path, bends: c.bends, megabytes: mb(f.bytes), triangles: f.info.triangles, meters: Math.round(meters * 100) / 100,
      bones: info?.joints.length ?? 0, fingers: info?.joints.filter((n) => BONES.indexOf(n) >= FINGER_START && BONES.indexOf(n) < CLOTH_START).length ?? 0,
      pictures: pictures.count, largestPicture: pictures.largest, clips: f.info.clips.length, real: kitFor(drop, problem ? null : f, packs).real.size, problem,
    }
  })))

  // the table: for the character asked for, else the first one that can be worn
  const good = characters.filter((c) => !c.problem)
  const one = good.find((c) => c.id === who) ?? good[0] ?? null
  if (who && one?.id !== who) look.push(`There is no character "${who}" to show${good.length ? `: there is ${sayList(good.map((c) => c.id))}` : ''}.`)
  const kit = kitFor(drop, one ? drop.characters.flatMap((c) => c.files).find((f) => f.path === one.file)! : null, packs)
  const by = new Map(kit.manifest.clips.map((c) => [c.name, c]))
  const whole = new Map<RoleId, ManifestClip>()
  for (const r of kit.real) if (!kit.picks.roles.has(r)) whole.set(r, kit.manifest.clips.find((c) => c.role && r.startsWith(c.role.split('.').slice(0, 2).join('.'))) ?? kit.manifest.clips[0])

  // every clip the game plays, measured
  for (const c of kit.manifest.clips) {
    const m = made.get(plainName(c.name))
    const role = c.role ? roleById(c.role) : null
    if (!m || !role) continue
    const loops = c.loop ?? role.loop
    if (m.clip.frames < 2) {
      note('Hold a single frame', c.name)
      continue
    }
    const s = seam(m.clip)
    if (s.moves < 0.01 && !/^(guard|apex)/.test(role.id)) note('Do not move at all', c.name)
    if (loops && s.gap > Math.max(LIMIT.seam, s.step * 3)) note('Do not end where they begin, though they loop (the game blends the end over)', `${c.name} (${Math.round((s.gap * 180) / Math.PI)} degrees off)`)
    if (!role.loop && !c.fx.length && role.group !== 'move' && role.group !== 'defend') note('Have no effect frame, so the game guesses the moment of the strike', c.name)
    if (c.travel) {
      const r = [0, 0, 0, 0]
      sampleRoot(r, m.clip, m.clip.duration)
      const off = Math.hypot(r[0] - c.travel[0], r[1] - c.travel[1], r[2] - c.travel[2])
      const turn = (Math.abs(r[3] - c.travel[3]) * 180) / Math.PI
      if (off > LIMIT.travel || turn > LIMIT.turn) {
        const say = (t: ArrayLike<number>) => `forward ${t[2].toFixed(2)}, left ${t[0].toFixed(2)}, up ${t[1].toFixed(2)}${turn > LIMIT.turn ? `, ${Math.round((t[3] * 180) / Math.PI)} degrees` : ''}`
        note('Travel otherwise than the manifest says (the game goes by the clip)', `${c.name} (${say(r)} in the clip; ${say(c.travel)} in the manifest)`)
      }
    }
    // (a landing's fall is not measured: the game cuts in where the feet are down, and stands them on the floor there)
    const from = fitToGame(role.id, m.clip, c.fx, c.cancel, c.hold).from
    const f = feet(from ? cutClip(m.clip, c.name, from, m.clip.duration) : m.clip, m.rest)
    if (f.under > LIMIT.under && !GLIDES.test(role.id)) note('Put a foot under the floor', `${c.name} (${cm(f.under)}, frame ${f.at})`)
    if (f.slide > LIMIT.slide && !GLIDES.test(role.id) && (travels(m.clip) || !loops)) note('Skate over the floor', `${c.name} (${cm(f.slide)}, frames ${f.from} to ${f.to})`)
  }
  look.push(...kitNotes({ ...drop, packs, notes: drop.notes.filter((n) => !/ was left out\./.test(n)) }, kit), ...[...odd].map(([what, clips]) => `${what}: ${clips.join('; ')}.`))
  return {
    gear, folder, characters, packs: drop.packs.map((f) => ({ file: f.path, megabytes: mb(f.bytes), clips: f.info.clips.length, problem: trouble.get(f) ?? null })),
    for: one?.name ?? null,
    moves: ROLES.map((r) => {
      const c = by.get(kit.picks.roles.get(r.id) ?? '') ?? whole.get(r.id) ?? null
      return { role: r.id, title: r.title, group: r.group, clip: c?.name ?? null, file: c?.file ?? null, seconds: c?.seconds ?? null }
    }),
    real: kit.real.size, standIns: ROLES.length - kit.real.size,
    extras: kit.manifest.clips.flatMap((c) => {
      const x = extraFor(c.name)
      return x ? [{ clip: c.name, title: EXTRAS[x].title, use: EXTRAS[x].use }] : []
    }),
    broken, look,
  }
}

const GROUPS: Record<string, string> = { move: 'Getting about', defend: 'Dodging, guarding, getting hit', earth: 'Earth and stone', water: 'Water and ice', fire: 'Fire and air' }

export function sayCheck(r: ForgeCheck): string {
  const out: string[] = []
  if (!r.characters.length && !r.packs.length && !r.gear.length && !r.broken.length) return `There is nothing in ${r.folder} yet, so the game plays its own characters and clips.\nWhat to put there: docs/forge-drop-in.md`
  const wide = Math.max(12, ...r.characters.map((c) => c.file.length), ...r.packs.map((p) => p.file.length), ...r.gear.map((g) => g.file.length))
  for (const c of r.characters) {
    out.push(`${c.problem ? 'x' : ' '} character  ${c.file.padEnd(wide)}  ${c.name}${c.bends.length ? ` (${c.bends.join(', ')})` : ''}: ${c.megabytes} MB, ${c.triangles.toLocaleString('en')} triangles, ${c.meters.toFixed(2)} m tall, ${c.bones} bones${c.fingers ? '' : ' and no fingers'}, ${c.pictures} pictures${c.largestPicture ? ` up to ${c.largestPicture} px` : ''}${c.clips ? `, ${c.clips} clips of its own` : ''}`)
  }
  for (const p of r.packs) out.push(`${p.problem ? 'x' : ' '} pack       ${p.file.padEnd(wide)}  ${p.clips} clips, ${p.megabytes} MB`)
  for (const g of r.gear) out.push(`${g.problem ? 'x' : ' '} gear       ${g.file.padEnd(wide)}  for ${g.of}: ${g.items.join(', ')}, ${g.megabytes} MB`)
  out.push('', `The 100 moves${r.for ? ` of ${r.for}` : " of the game's own samurai"}: ${r.real} real, ${r.standIns} use stand-ins`)
  for (const [g, title] of Object.entries(GROUPS)) {
    const rows = r.moves.filter((m) => m.group === g)
    out.push('', `  ${title} (${rows.filter((m) => m.clip).length} of ${rows.length})`)
    for (const m of rows) out.push(`    ${m.role.padEnd(26)}${m.title.padEnd(28)}${m.clip ? `${m.clip}  ${m.seconds!.toFixed(2)} s` : '- stand-in'}`)
  }
  if (r.extras.length) out.push('', '  Beside the 100', ...r.extras.map((x) => `    ${''.padEnd(26)}${x.title.padEnd(28)}${x.clip}: ${x.use}`))
  if (r.look.length) out.push('', 'To look at:', ...r.look.map((l) => `  - ${l}`))
  if (r.broken.length) out.push('', 'These would not play:', ...r.broken.map((l) => `  x ${l}`))
  else out.push('', r.look.length ? 'Nothing here stops the game from using it.' : 'All good.')
  const others = r.characters.filter((c) => !c.problem && c.name !== r.for)
  if (others.length) out.push('', `Other characters: ${others.map((c) => `${c.name} ${c.real} of 100 real (--for ${c.id})`).join(', ')}`)
  return out.join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--for')
  const who = at >= 0 ? args.splice(at, 2)[1] : undefined
  const folder = args.find((a) => !a.startsWith('--')) ?? HERE
  if (!existsSync(folder)) {
    console.error(`There is no folder ${folder}`)
    process.exit(2)
  }
  const r = await checkForge(resolve(folder), who)
  console.log(args.includes('--json') ? JSON.stringify(r, null, 2) : sayCheck(r))
  process.exitCode = r.broken.length ? 1 : 0
}
