/**
 * character-forge's export in the running game (docs/forge-drop-in.md): characters, packs of movements and what the
 * manifest says of them, from wherever they were dropped (motion-files.ts).
 *
 * `loadForge` finds out what is there, makes the character that is worn and goes on fetching the packs behind the scenes.
 * Nothing here ever fails: without files, or with broken ones, the game's own captains and clips play on. What is ready
 * is asked for by the character's id (`null` = the game's own captains, which the packs' clips fit as well):
 * - `forgeBody(id)`: a fresh body; `forgeRest(id)`: its measurements;
 * - `forgeSources(id)` and `forgeManifest(id)`: its clips for `buildLibrary` (motion-library.ts);
 * - `forgeBook(id)`: the timing of the bending moves on them.
 * More comes in while the game runs: `onForge` tells when (then ask again: what has not changed is the same object).
 */
import * as THREE from 'three'
import { againV68, buildBody, buildKit, freshBody, loadBendPack, loadV68, setV68Book, v68Made, type DropBody } from './bending-body.ts'
import { rigProblem } from './bending-glb.ts'
import type { PlanBook } from './bending.ts'
import type { ClipInfo } from './bending-moves.ts'
import { captainClips, type Captain } from './captain.ts'
import type { ElementId } from './elements.ts'
import type { GearKit } from './forge-gear.ts'
import { wornName } from './motion-cast.ts'
import { toPoseClip } from './motion-clip.ts'
import { chooseFiles, dropKept, keepFiles, listLost, openPicked, outfitIn, readDrop, sortDrop, type Drop, type DropCharacter, type DropFile, type OutfitFile } from './motion-files.ts'
import { kitFor, kitNotes, packOrder, planClips, sayForge, type Kit } from './motion-kit.ts'
import type { LibrarySource, SourceClip } from './motion-library.ts'
import { mergeManifests, parseManifest, plainName } from './motion-manifest.ts'
import { bookFrom, pathFrom } from './motion-plans.ts'
import type { RigRest } from './motion-rig.ts'
import { ROLES, roleById, type Bend } from './motion-roles.ts'
import type { Manifest } from './motion-types.ts'
import { unpackMoves } from './motion-unpack.ts'

export type ForgeState = 'none' | 'loading' | 'ready' | 'bad'

export interface ForgeStatus {
  /** none: nothing was dropped in; ready: some of it plays; bad: none of it can be used (`note` says why) */
  state: ForgeState
  /** one plain line for the player */
  note: string
  /** the character that is worn, or null while the game's own captains are */
  body: string | null
  /** some of it was picked on this device, and can be taken away again */
  mine: boolean
  characters: { id: string; name: string; bends: readonly Bend[]; plain: boolean; tier?: OutfitFile; state: 'waiting' | 'loading' | 'ready' | 'bad'; note: string }[]
  packs: { file: string; clips: number; state: 'waiting' | 'loading' | 'ready' | 'bad'; note: string }[]
  /** exported clips the worn body can play, how many of the 100 roles they fill, and how many it has stand-ins for */
  clips: number
  real: number
  standIns: number
  /** plain lines for the people who made the export: what was left out, guessed or does not fit together */
  notes: string[]
}

type State = ForgeStatus['packs'][number]['state']

interface Body {
  who: DropCharacter
  state: State
  note: string
  /** what the player should know about it: too heavy, had to be turned */
  remark: string
  made: DropBody | null
  /** the file it was made from, and the clips in that */
  file: DropFile | null
  source: LibrarySource | null
  work: Promise<boolean> | null
  /** it did not come (no connection): whoever asks for the export next has it asked for again */
  lost: boolean
}
interface Pack {
  file: DropFile
  state: State
  note: string
  source: LibrarySource | null
  lost: boolean
}

/** what a body plays, worked out once for each state of the files */
interface Ready {
  at: number
  kit: Kit
  sources: LibrarySource[]
  book: PlanBook | null | undefined
}

/** the game's own captains, hip to ankle (m) */
const CAPTAIN_LEG = 0.8394
const PICK = 'Pick your V68.glb here, with its packs if there are any'
let drop: Drop = sortDrop([])
let bodies: Body[] = []
let packs: Pack[] = []
let state: ForgeState = 'none'
/** counts up when anything has come in, gone or been refused */
let version = 0
/** counts up with each fresh look at the files: what an older one still brings is dropped */
let turn = 0
let begun: Promise<ForgeStatus> | null = null
/** somebody is going to wear a character (the Trial's people only want the packs) */
let worn = false
let rest: Promise<void> = Promise.resolve()
/** the names and lengths of the game's own clips, for moves the export leaves out */
let stock: ClipInfo[] = []
/** said once, after a pick that could not be used */
let refused = ''
const known = new Map<string | null, Ready>()
const listeners = new Set<() => void>()
/** gauntlets and accessories, by whom they are cut for: null while they are on their way */
const kits = new Map<string, { work: Promise<GearKit | null>; kit: GearKit | null }>()

/** Told whenever a body or a pack has come in. Returns the way to stop listening. */
export function onForge(f: () => void): () => void {
  listeners.add(f)
  return () => void listeners.delete(f)
}

function changed(): void {
  version++
  for (const f of [...listeners]) f()
}

// ---------------------------------------------------------------------------------------------- finding and loading

/**
 * Look at what was dropped in and make the body that is worn (`body` false: nobody will wear one, so it is not fetched);
 * the packs follow in the background (`forgeReady`). Once, but for what did not come the last time; never rejects.
 */
export function loadForge(body = true): Promise<ForgeStatus> {
  const late = body && !worn
  worn ||= body
  if (begun && state !== 'loading' && listLost()) begun = begin(true)
  else if (begun && (late || [...bodies, ...packs].some((x) => x.lost))) begun = begun.then(askAgain)
  return (begun ??= begin())
}

async function askAgain(): Promise<ForgeStatus> {
  const mine = turn
  for (const x of [...bodies, ...packs].filter((x) => x.lost)) {
    x.lost = false
    x.state = 'waiting'
    x.note = ''
    if ('work' in x) x.work = null
  }
  const main = worn ? await firstBody(mine) : null
  if (mine === turn && packs.some((p) => p.state === 'waiting')) rest = rest.then(() => fetchPacks(mine, main))
  if (mine === turn) settle()
  return forgeStatus()
}

/** Make the body that is worn. (A file nothing has listed may not be there at all: then it is the next one's turn.) */
async function firstBody(mine: number): Promise<Body | null> {
  const next = (): Body | null => bodies.find((b) => b.state !== 'bad' && !b.who.tier) ?? null
  let main = next()
  while (main && !(await bodyReady(main, mine)) && mine === turn && !bodies.includes(main)) main = next()
  return main
}

async function begin(again = false): Promise<ForgeStatus> {
  const mine = ++turn
  state = 'loading'
  known.clear()
  kits.clear()
  setV68Book(() => forgeBook('v68'))
  const found = await readDrop()
  if (mine !== turn) return forgeStatus()
  drop = found
  bodies = drop.characters.map((who) => {
    const why = who.files.every((f) => f.info.problem) ? who.files[0].info.problem! : ''
    return { who, state: why ? 'bad' : 'waiting', note: why, remark: '', made: null, file: who.files[0], source: null, work: null, lost: false }
  })
  packs = drop.packs.map((file) => ({ file, state: 'waiting', note: '', source: null, lost: false }))
  if (again) void againV68(bodies.find((b) => b.who.id === 'v68')?.who.files ?? []) // (bending-body.ts forgets the old one)
  changed()
  const main = worn ? await firstBody(mine) : null
  if (mine !== turn) return forgeStatus()
  if (packs.length) {
    await loadBendPack().catch(() => undefined)
    stock = (await captainClips().catch(() => [])).map((c) => ({ name: c.name, seconds: c.duration }))
  }
  settle()
  rest = fetchPacks(mine, main)
  return forgeStatus()
}

/** The state as a whole, from what has become of its parts. */
function settle(): void {
  // (a file nothing has listed counts once it has turned out to be there)
  const good = packs.some((p) => p.state !== 'bad') || bodies.some((b) => b.state === 'ready' || (b.state !== 'bad' && !b.who.files.every((f) => f.unsure)))
  state = !bodies.length && !packs.length ? (drop.notes.length ? 'bad' : 'none') : good ? 'ready' : 'bad'
  changed()
}

async function fetchPacks(mine: number, main: Body | null): Promise<void> {
  const order = packOrder(packs.map((p) => p.file), kitOf(main?.state === 'ready' ? main.who.id : null).kit, main?.who.bends ?? [])
  for (const file of order) {
    const p = packs.find((x) => x.file === file)
    if (!p || p.state !== 'waiting') continue
    p.state = 'loading'
    const why = await packReady(p)
    if (mine !== turn) return
    p.state = why === '' ? 'ready' : 'bad'
    p.lost = why === null
    p.note = why ?? LOST
    if (why) drop.notes.push(`${p.file.path} was left out. ${why}`)
    settle()
  }
}

/** what is said of a pack that did not come */
const LOST = 'It could not be loaded. Is there a connection?'

/** Fetch and unpack one pack; says why it cannot be used, or null when the file did not come. */
async function packReady(p: Pack): Promise<string | null> {
  const bytes = await p.file.read()
  if (!bytes) return null
  try {
    const m = await unpackMoves(bytes)
    if (!m.rest) return `Its movements are made on another skeleton: ${m.missing.length} of the game's bones are missing (${m.missing.slice(0, 4).join(', ')}${m.missing.length > 4 ? ', ...' : ''}).`
    if (!m.clips.length) return 'There are no movements in it.'
    const askew = rigProblem(m.rest)
    if (askew) return askew
    p.source = { from: 'pack', rest: m.rest, scale: m.scale, clips: m.clips }
    learn(p.file, m.clips)
    return ''
  } catch (e) {
    return `It could not be read${e instanceof Error && e.message ? ` (${e.message})` : ''}. Export it again.`
  }
}

/** What a file has turned out to hold: its real clips, and the effect frames written on them. */
function learn(file: DropFile, clips: readonly SourceClip[]): void {
  file.info = { ...file.info, clips: clips.map((c) => [c.name, c.duration]) }
  const written = clips.filter((c) => c.extras && Object.keys(c.extras).length)
  if (written.length) drop.manifest = mergeManifests([drop.manifest, { ...parseManifest({ clips: written.map((c) => ({ ...c.extras, name: c.name, file: file.path })) }), notes: [] }])
}

/** Make a character's body, once. False when it cannot be worn. */
function bodyReady(b: Body, mine = turn): Promise<boolean> {
  return (b.work ??= (async () => {
    if (b.state === 'bad') return false
    b.state = 'loading'
    let why = ''
    if (b.who.id === 'v68') {
      // (its own place, from before there were other characters: bending-body.ts keeps it)
      const s = await loadV68(b.who.files)
      b.made = v68Made()
      b.file = b.made?.file ?? b.who.files[0]
      b.remark = s.remark
      b.lost = !!s.lost
      why = s.note
      // nothing had listed it, and it was not there after all
      if (s.state === 'none') {
        bodies = bodies.filter((x) => x !== b)
        drop.characters = drop.characters.filter((c) => c !== b.who)
        return false
      }
    } else
      for (const f of b.who.files) {
        const bytes = f.info.problem ? null : await f.read()
        const [s, made] = bytes ? await buildBody(bytes, f.from) : [null, null]
        why ||= f.info.problem ?? s?.note ?? `${f.path} could not be loaded. Is there a connection?`
        b.lost ||= !bytes && !f.info.problem
        if (!made) continue
        b.lost = false
        why = s!.note
        b.remark = s!.remark
        b.made = made
        b.file = f
        break
      }
    if (mine !== turn) return false
    b.state = b.made ? 'ready' : 'bad'
    b.note = why
    // its own clips once more, as they were made: a worn body keeps only what three.js plays, without where they travel
    const m = b.made?.moves
    if (m?.rest) {
      b.source = { from: 'character', rest: m.rest, scale: m.scale, clips: m.clips }
      learn(b.file!, m.clips)
    }
    changed()
    return b.state === 'ready'
  })())
}

/** The body alone, however far the packs are (their clips flow in by themselves). False when it cannot be worn. */
export async function forgeWorn(id: string): Promise<boolean> {
  await (begun ?? loadForge(false))
  const b = bodies.find((x) => x.who.id === id)
  return !!b && (await bodyReady(b))
}

/** Everything a fight with this body needs is in: the body itself and the packs. False when it cannot be worn. */
export async function forgeReady(id: string | null): Promise<boolean> {
  await (begun ?? loadForge(false))
  const b = bodies.find((x) => x.who.id === id)
  const ok = id === null || (!!b && (await bodyReady(b)))
  await rest
  return ok
}

/** Whose body this is, whatever it wears ("fire-samurai": fire). */
const wearerOf = (id: string): string => outfitIn(id)?.base ?? id

/** This character's gauntlets and accessories, fetched the first time they are asked for; null when there are none, or
 *  they did not come (then the next one to ask has them asked for again). */
export async function forgeGear(id: string): Promise<GearKit | null> {
  await (begun ?? loadForge(false))
  const of = wearerOf(id)
  const file = drop.gear.find((g) => g.of === of)?.file
  if (!file) return null
  let k = kits.get(of)
  if (!k) {
    const mine: { work: Promise<GearKit | null>; kit: GearKit | null } = { kit: null, work: file.read().then((b) => b && buildKit(b)).catch(() => null) }
    kits.set(of, (k = mine))
    void mine.work.then((kit) => {
      mine.kit = kit
      if (!kit && kits.get(of) === mine) kits.delete(of)
    })
  }
  return k.work
}

/** The same when it is already here. */
export const forgeGearNow = (id: string): GearKit | null => kits.get(wearerOf(id))?.kit ?? null

/** Let go of the outfits and gear that were only looked at (each is some 40 MB of pictures on a phone, far more on a
 *  computer): all but those of these characters. They are fetched again, from the device's own cache, if asked for. */
export function forgeTidy(keep: ReadonlySet<string>): void {
  const pictures = (m: THREE.Material): void => {
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
    m.dispose()
  }
  for (const b of bodies) {
    if (!b.who.tier || b.state !== 'ready' || keep.has(b.who.id)) continue
    b.made?.proto.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) [m.material].flat().forEach(pictures)
    })
    Object.assign(b, { state: 'waiting', made: null, source: null, work: null, note: '', remark: '' } satisfies Partial<Body>)
    known.delete(b.who.id)
  }
  const of = new Set([...keep].map(wearerOf))
  for (const [id, k] of kits) {
    if (of.has(id) || !k.kit) continue
    for (const p of k.kit.pieces) pictures(p.mat)
    kits.delete(id)
  }
}

// ---------------------------------------------------------------------------------------------- what is ready

/** The character for somebody who bends this, or null for the game's own captain. Its body may still have to be made (`forgeReady`). */
export function forgeCharacter(bend: Bend): string | null {
  const can = bodies.filter((b) => b.state !== 'bad' && !b.who.tier)
  return (can.find((b) => b.who.bends.includes(bend)) ?? can.find((b) => !b.who.bends.length))?.who.id ?? null
}

const madeOf = (id: string): DropBody | null => bodies.find((b) => b.who.id === id)?.made ?? null

const CAPTAIN: Record<Bend, ElementId> = { earth: 'earth', stone: 'earth', water: 'water', ice: 'water', fire: 'fire', air: 'air' }

/** A fresh body of this character (each fighter wears their own), or null while it is not there. */
export function forgeBody(id: string, as?: ElementId): Captain | null {
  const v = madeOf(id)
  const bends = bodies.find((b) => b.who.id === id)?.who.bends[0]
  return v && freshBody(v, as ?? (id !== 'v68' && bends ? CAPTAIN[bends] : 'earth'))
}

/** This character's measurements at rest, for `buildLibrary`. */
export function forgeRest(id: string): RigRest | null {
  return madeOf(id)?.rest ?? null
}

function kitOf(id: string | null): Ready {
  let k = known.get(id)
  if (k?.at === version) return k
  const b = bodies.find((x) => x.who.id === id)
  const good = packs.filter((p) => p.state !== 'bad')
  const sources = good.flatMap((p) => (p.source ? [p.source] : []))
  if (b?.source) sources.push(b.source)
  const same = k && k.sources.length === sources.length && k.sources.every((s, i) => s === sources[i])
  k = { at: version, kit: kitFor(drop, b && b.state !== 'bad' ? b.file : null, good.map((p) => p.file)), sources: same ? k!.sources : sources, book: undefined }
  known.set(id, k)
  return k
}

/**
 * The export's clips for this body, the ones that count first in front: this device's packs, the site's, its own. Every
 * call hands over the same clip objects, so what a library works out from them is worked out once.
 */
export function forgeSources(id: string | null): LibrarySource[] {
  return kitOf(id).sources
}

/** What the manifest says of these clips, by their exact names and with a role for each; null when nothing was dropped in. */
export function forgeManifest(id: string | null): Manifest | null {
  const { manifest } = kitOf(id).kit
  return manifest.clips.length ? manifest : null
}

/** Counts up when more has come in. */
export const forgeVersion = (): number => version

/**
 * The timing of the bending moves for this body: from the manifest and the clips of its packs, where there are any. Null
 * for the game's own captains without packs (they have a book of their own: `loadBendPack`).
 */
export function forgeBook(id: string | null): PlanBook | null {
  const own = id === null ? null : madeOf(id)
  if (id !== null && !own) return null
  const k = kitOf(id)
  if (k.book !== undefined) return k.book
  const packed = packs.some((p) => p.source)
  if (!packed && !(own && drop.told)) return (k.book = own?.book ?? null)
  const at = new Map<string, { clip: SourceClip; from: LibrarySource }>()
  for (const s of k.sources) for (const c of s.clips) if (!at.has(plainName(c.name))) at.set(plainName(c.name), { clip: c, from: s })
  const clips = planClips(k.kit, (name, role) => {
    const c = at.get(plainName(name))
    const r = roleById(role)
    if (!c || r?.loop || r?.group === 'move') return undefined
    return pathFrom(toPoseClip(c.clip, { rest: c.from.rest, scale: c.from.scale, loop: false, name }), (own ? own.rest.leg : CAPTAIN_LEG) / c.from.rest.leg)
  }).filter((c) => at.has(plainName(c.name)))
  const others = own ? own.clips.map((c) => ({ name: c.name, seconds: c.duration })) : stock
  return (k.book = bookFrom(clips, others.filter((c) => !at.has(plainName(c.name)))).book)
}

export function forgeStatus(): ForgeStatus {
  const main = bodies.find((b) => b.state === 'ready') ?? null
  const k = kitOf(main?.who.id ?? null)
  const good = packs.filter((p) => p.state !== 'bad')
  const lost = packs.filter((p) => p.lost).map((p) => `${p.file.path} was left out. ${LOST}`)
  const real = k.kit.real.size
  const bad = bodies.find((b) => b.state === 'bad')
  const said = sayForge({
    // (their bodies are fetched only when somebody wears them)
    body: main ? main.who.name : null,
    waiting: !main && bodies.some((b) => b.state !== 'bad'),
    trouble: bad && !main ? bad.note : null,
    others: bodies.filter((b) => b !== main && b.state !== 'bad' && b.state !== 'loading').map((b) => b.who.name),
    packs: good.length, left: drop.notes.filter((n) => / was left out\./.test(n)).length + lost.length, real, extra: main?.remark,
  })
  return {
    state,
    note: refused || (state === 'loading' ? 'Looking for your character and its packs' : state === 'none' ? PICK : said || lost[0] || drop.notes[0] || PICK),
    body: main?.who.id ?? null,
    mine: [...drop.packs, ...drop.characters.flatMap((c) => c.files)].some((f) => f.from === 'device'),
    characters: bodies.map((b) => ({ id: b.who.id, name: b.who.name, bends: b.who.bends, plain: !!b.who.plain, ...(b.who.tier ? { tier: b.who.tier } : {}), state: b.state, note: b.note })),
    packs: packs.map((p) => ({ file: p.file.path, clips: p.file.info.clips.length, state: p.state, note: p.note })),
    clips: k.kit.manifest.clips.length, real, standIns: ROLES.length - real,
    notes: [...lost, ...kitNotes(drop, k.kit)],
  }
}

// ---------------------------------------------------------------------------------------------- picking files here

/**
 * Files picked or dropped by the player: a character, packs, the manifest, all at once or one by one. They are looked
 * into, kept on this device and used from now on. When none of them can be used nothing changes, and the answer says why.
 */
export async function dropForge(files: readonly File[]): Promise<ForgeStatus> {
  const got = await openPicked(files.map((f) => [f.name, f] as const))
  const good = got.filter((f) => !f.info.problem && f.info.kind !== 'bad')
  const bad = got.filter((f) => !good.includes(f))
  refused = ''
  if (!good.length) {
    if (bad.length) refused = `Not used: ${bad[0].info.problem ?? 'The file could not be read.'}`
    return forgeStatus()
  }
  const kept = await keepFiles(good)
  await againForge()
  if (!kept) refused = 'This browser would not keep the files, so they cannot be used here.'
  else if (bad.length) refused = `Not used: ${bad.map((f) => f.name).join(', ')}. ${bad[0].info.problem ?? ''}`.trim()
  return forgeStatus()
}

/** Look at everything afresh: files have come or gone. */
function againForge(): Promise<ForgeStatus> {
  return (begun = begin(true))
}

/** Let the player choose files. Null when they close the chooser. Call it straight from a tap or click. */
export async function pickForge(): Promise<ForgeStatus | null> {
  const files = await chooseFiles('.glb,.json,model/gltf-binary,application/json', true)
  return files.length ? dropForge(files) : null
}

/** Take everything away that was picked on this device: back to the site's files, or the game's own. */
export async function forgetForge(): Promise<ForgeStatus> {
  await dropKept()
  refused = ''
  return againForge()
}

/** For the match setup's character row (`CharacterChoice` in setup-panel.ts): who a player of this element will be. */
export function forgeChoice(el: ElementId): { name: string | null; busy: boolean; mine: boolean; note: string } {
  const s = forgeStatus()
  return { name: wornName(s.characters, el), busy: s.state === 'loading', mine: s.mine, note: s.note }
}
