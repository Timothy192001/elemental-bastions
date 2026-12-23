/**
 * Where character-forge's files come from (docs/forge-drop-in.md) and which of them is what:
 * - the ones in `public/models/forge/`: the build lists them with what is in them in `models/forge/index.json`
 *   (tools/forge/vite-forge.ts), so the game never asks for a file that is not there;
 * - `public/models/V68.glb`, the first place a character could be dropped (docs/v68-drop-in.md);
 * - the ones picked on this device, kept in the browser's Cache store (public/sw.js leaves it alone).
 * `lookInside` and `sortDrop` are pure (the build, tools/forge/check.ts and the tests use them too).
 */
import { glbProblem, isGlb, packProblem, readGlb } from './bending-glb.ts'
import { baseName, fileMeant, idFrom, mergeManifests, parseManifest, parseSidecar, readJson, tidyPath } from './motion-manifest.ts'
import { nameWords, type Bend } from './motion-roles.ts'
import type { Manifest } from './motion-types.ts'

export const FORGE_DIR = './models/forge/'
/** the character file from before the forge folder */
export const V68_URL = './models/V68.glb'

// ---------------------------------------------------------------------------------------------- what a file is

export interface FileInfo {
  /** body: a character; pack: movements; notes: a .json (the manifest, or a sidecar) */
  kind: 'body' | 'pack' | 'notes' | 'bad'
  /** its clips and how long each is (s) */
  clips: readonly (readonly [name: string, seconds: number])[]
  triangles: number
  /** why it cannot be used as what it is, in plain words */
  problem: string | null
  /** what a .json says */
  json?: unknown
}

const round = (x: number, k = 1e4): number => Math.round(x * k) / k

/** What a dropped file is and holds, from its name and bytes. */
export function lookInside(path: string, bytes: ArrayBuffer | Uint8Array): FileInfo {
  if (/\.json$/i.test(path)) {
    const json = readJson(new TextDecoder().decode(bytes))
    return { kind: 'notes', clips: [], triangles: 0, problem: json === undefined ? 'It is no JSON the game can read: a bracket, a quote or a comma is missing.' : null, json }
  }
  const info = readGlb(bytes)
  if (!info) return { kind: 'bad', clips: [], triangles: 0, problem: glbProblem(bytes) }
  const clips = info.clips.map((c) => [c.name, round(c.seconds)] as const)
  const body = info.skinned > 0
  return { kind: body ? 'body' : 'pack', clips, triangles: info.triangles, problem: body ? glbProblem(bytes) : packProblem(bytes) }
}

/** A file that was dropped in, wherever it lies. */
export interface DropFile {
  /** its path under `models/forge/`, or the name it was picked by */
  path: string
  from: 'site' | 'device'
  bytes: number
  info: FileInfo
  /** it may turn out not to be there at all: nothing has listed it */
  unsure?: boolean
  /** its contents, or null when they cannot be had */
  read(): Promise<ArrayBuffer | null>
}

export interface DropCharacter {
  id: string
  name: string
  /** what it bends; empty = whoever wants it */
  bends: readonly Bend[]
  /** only a training suit so far (as its manifest says) */
  plain?: boolean
  /** clothes from the character designer (character-design.ts): worn only when the player has picked them */
  tier?: OutfitFile
  /** its file, and others of the same character to try when that one cannot be used */
  files: DropFile[]
}

/** The outfits a character may come in as a file of its own (`fire_samurai.glb`); the plain name is the robes. */
export type OutfitFile = 'battlegear' | 'samurai'
/** Which outfit a file or an id names, and what is left of the name without it; null for an ordinary character. */
export function outfitIn(name: string): { tier: OutfitFile; base: string } | null {
  const m = /^(.+?)[-_ .]+(battle[-_ ]?gear|samurai)(?:[-_ ]?v?\d+)?$/i.exec(name)
  return m && { tier: /^b/i.test(m[2]) ? 'battlegear' : 'samurai', base: m[1] }
}

/** Whose gauntlets and accessories a file holds (`gear/fire_gear.glb`: fire), or null for any other file. */
export function gearIn(path: string): string | null {
  const name = baseName(path).replace(/\.glb$/i, '')
  return outfitIn(name) ? null : (/^(.+?)[-_ .]+gear$/i.exec(name)?.[1] ?? null)
}

/** All that was dropped in, sorted out. */
export interface Drop {
  /** the first one is the one to wear */
  characters: DropCharacter[]
  /** gauntlets and accessories for the character designer (forge-gear.ts), by the character they are cut for */
  gear: { of: string; file: DropFile }[]
  /** this device's first */
  packs: DropFile[]
  /** every manifest and sidecar in one (as written: not yet held against the clips that are really there) */
  manifest: Manifest
  /** there is a manifest or a sidecar */
  told: boolean
  /** plain lines about what was left out */
  notes: string[]
}

const PACK_PLACE = /(^|\/)(packs?|anims?|animations?|clips|motions?|moves?)\//i
const BODY_PLACE = /(^|\/)(characters?|bodies|fighters|models)\//i
const PACK_NAME = /anim|pack|clips|motion|moves|locomotion/i

/** What a character bends, by the elements in its name. */
export function bendsFrom(name: string): Bend[] {
  const w = new Set(nameWords(name))
  const out: Bend[] = []
  const add = (...b: Bend[]) => out.push(...b)
  if (w.has('earth')) add('earth', 'stone')
  else if (w.has('stone') || w.has('rock')) add('stone')
  if (w.has('water')) add('water', 'ice')
  else if (w.has('ice') || w.has('frost')) add('ice')
  if (w.has('fire') || w.has('flame')) add('fire')
  if (w.has('air') || w.has('wind')) add('air')
  return out
}

/** Which file is a character, which a pack, and who is who. `files`: the ones that count first come first. */
export function sortDrop(files: readonly DropFile[], manifest: Manifest = mergeManifests([])): Drop {
  const notes: string[] = []
  const packs: DropFile[] = []
  const bodies: DropFile[] = []
  const gear: Drop['gear'] = []
  const named = (f: DropFile) => fileMeant(f.path, manifest.characters, (c) => c.file)
  // some packs bring the mannequin they were made on: a body, but not one to wear
  const mannequin = (f: DropFile) => f.info.kind === 'body' && f.info.clips.length > 0 && !named(f) && !BODY_PLACE.test(f.path) && (PACK_PLACE.test(f.path) || PACK_NAME.test(baseName(f.path)))
  const people = files.some((f) => f.info.kind === 'body' && !mannequin(f) && !gearIn(f.path))
  // a pack picked on this device stands in for the site's of the same name
  const newer = new Set(files.filter((f) => f.from === 'device' && !f.info.problem && (f.info.kind === 'pack' || mannequin(f))).map((f) => baseName(f.path).toLowerCase()))
  for (const f of files) {
    const { kind, problem } = f.info
    if (f.from === 'site' && (kind === 'pack' || mannequin(f)) && newer.has(baseName(f.path).toLowerCase())) continue
    if (kind === 'notes') {
      if (problem) notes.push(`${f.path} was left out. ${problem}`)
      continue
    }
    const wears = kind === 'body' ? gearIn(f.path) : null
    if (wears) {
      if (problem) notes.push(`${f.path} was left out. ${problem}`)
      else gear.push({ of: idFrom(wears), file: f })
      continue
    }
    if (kind === 'pack' && problem) notes.push(`${f.path} was left out. ${problem}`)
    else if (kind === 'pack' || (mannequin(f) && (people || PACK_PLACE.test(f.path)))) packs.push(f)
    else if (kind === 'body') bodies.push(f)
    else notes.push(`${f.path} was left out. ${problem ?? 'It holds no body and no movement.'}`)
  }

  const characters: DropCharacter[] = []
  const put = (id: string, name: string, bends: readonly Bend[], f: DropFile, plain = false, tier?: OutfitFile) => {
    const c = characters.find((x) => x.id === id)
    if (!c) characters.push({ id, name, bends, files: [f], ...(plain ? { plain } : {}), ...(tier ? { tier } : {}) })
    else {
      c.files.push(f)
      if (!c.bends.length) c.bends = bends
    }
  }
  // clothes for the character designer: nobody by themselves
  const dress = (f: DropFile) => outfitIn(named(f)?.id ?? '') ?? outfitIn(baseName(f.path).replace(/\.glb$/i, ''))
  const mine = bodies.filter((f) => f.from === 'device' && !dress(f))
  const isV68 = (id: string) => /(?:^|[-_ ])v[-_ ]?68/i.test(id)
  // somebody is V68 by name: the others keep their own names then
  const v68 = [...manifest.characters.map((c) => c.id), ...bodies.map((f) => named(f)?.id ?? idFrom(f.path))].some((id) => id === 'v68')
  for (const f of bodies) {
    const who = named(f)
    const plain = baseName(f.path)
    const id = who?.id ?? idFrom(f.path)
    const worn = dress(f)
    if (worn) {
      const of = manifest.characters.find((c) => c.id === idFrom(worn.base))
      const does = who?.bends.length ? who.bends : of?.bends.length ? of.bends : bendsFrom(worn.base)
      put(`${idFrom(worn.base)}-${worn.tier}`, who?.name ?? plain, isV68(worn.base) && !does.length ? ['stone'] : does, f, false, worn.tier)
      continue
    }
    // one body picked on this device is the character, whatever its file is called
    const one = f.from === 'device' && mine.length === 1
    if (one || id === 'v68' || (!v68 && isV68(id))) put('v68', one && !isV68(id) ? plain : 'V68', who?.bends ?? [], f)
    else put(id, who?.name ?? plain, who?.bends.length ? who.bends : bendsFrom(plain), f, who?.plain)
  }
  // V68 first, then in the manifest's order, then as they lie
  const rank = (c: DropCharacter): number => {
    if (c.id === 'v68') return -1
    if (c.tier) return 1e6 // (never the one that is simply worn)
    const i = manifest.characters.findIndex((m) => m.id === c.id)
    return i < 0 ? manifest.characters.length : i
  }
  characters.sort((a, b) => rank(a) - rank(b))
  const gone = manifest.characters.filter((c) => !bodies.some((f) => named(f) === c))
  if (gone.length) notes.push(`The manifest names ${gone.length > 1 ? 'characters whose files are' : 'a character whose file is'} not there: ${gone.map((c) => `${c.name} (${c.file})`).join(', ')}.`)
  return { characters, gear, packs, manifest, told: files.some((f) => f.info.kind === 'notes' && !f.info.problem), notes }
}

/** Every .json among the files as one manifest: this device's before the site's, manifests before sidecars. */
export function manifestOf(files: readonly DropFile[]): Manifest {
  const sheets = files.filter((f) => f.info.kind === 'notes' && !f.info.problem)
  const side = (f: DropFile) => /\.clips\.json$/i.test(f.path)
  const parts = [...sheets.filter((f) => !side(f)), ...sheets.filter(side)]
  return mergeManifests(parts.map((f) => (side(f) ? parseSidecar(f.info.json, f.path) : parseManifest(f.info.json))))
}

// ---------------------------------------------------------------------------------------------- the site's files

/** One file as the build lists it (tools/forge/vite-forge.ts). */
export interface ListedFile extends Partial<FileInfo> {
  path: string
  bytes: number
  /** changes with the file: a phone fetches it again only then */
  hash: string
}
export interface ForgeList {
  files: ListedFile[]
  /** `public/models/V68.glb`, when there is one */
  v68: ListedFile | null
}

const infoOf = (f: ListedFile): FileInfo => ({
  kind: f.kind ?? (/\.json$/i.test(f.path) ? 'notes' : 'pack'), clips: f.clips ?? [], triangles: f.triangles ?? 0, problem: f.problem ?? null, json: f.json,
})

/** The bytes of a .glb, or null when the server has none there (a 404, or its start page sent in the file's place). */
export async function fetchGlb(url: string, init?: RequestInit): Promise<ArrayBuffer | null> {
  const res = await fetch(url, init)
  if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null
  const bytes = await res.arrayBuffer()
  return isGlb(bytes) ? bytes : null
}

let list: Promise<ForgeList | null> | null = null
let unheard = false

/** The build's list did not come at the last look, for want of a connection: there may be more than what was found. */
export const listLost = (): boolean => unheard

/** What the build has listed, read once. Null: no list (offline for the first time, or an older copy of the site). */
export function siteList(): Promise<ForgeList | null> {
  list ??= (async () => {
    unheard = true
    try {
      const res = await fetch(`${FORGE_DIR}index.json`, { cache: 'no-cache' })
      unheard = res.status >= 500
      const js = res.ok ? ((await res.json()) as Partial<ForgeList> | null) : null
      if (js && Array.isArray(js.files)) return { files: js.files.filter((f) => typeof f?.path === 'string'), v68: js.v68 ?? null }
    } catch {
      // no list, or a web page in its place
    }
    list = null // look again next time
    return null
  })()
  return list
}

function listedFile(f: ListedFile): DropFile {
  const url = `${FORGE_DIR}${f.path.split('/').map(encodeURIComponent).join('/')}?v=${f.hash}`
  return {
    path: f.path, from: 'site', bytes: f.bytes, info: infoOf(f),
    async read() {
      try {
        const got = await fetchGlb(url)
        // a copy from before the last upload may still be on the way somewhere
        return got && got.byteLength !== f.bytes ? ((await fetchGlb(url, { cache: 'reload' })) ?? got) : got
      } catch {
        return null
      }
    },
  }
}

function v68File(f: ListedFile | null): DropFile {
  return {
    path: 'V68.glb', from: 'site', bytes: f?.bytes ?? 0, info: f ? infoOf(f) : { kind: 'body', clips: [], triangles: 0, problem: null }, unsure: !f,
    async read() {
      try {
        return await fetchGlb(V68_URL, { cache: 'no-cache' })
      } catch {
        return null // offline, or nothing there
      }
    },
  }
}

/** Everything that was dropped in, on this device and on the site, this device's first. Never rejects. */
export async function readDrop(): Promise<Drop> {
  const [kept, site] = await Promise.all([keptFiles(), siteList()])
  const files = [...kept, ...(site?.files ?? []).map(listedFile)]
  // (a server without the list has to be asked; so has the dev server, where test scripts put a file in its way)
  if (site?.v68 || !site || import.meta.env?.DEV) files.push(v68File(site?.v68 ?? null))
  return sortDrop(files, manifestOf(files))
}

// ---------------------------------------------------------------------------------------------- this device's files

const SHELF = 'bastions-dropin'
const SHELF_DIR = './models/on-this-device/'
const SHELF_LIST = `${SHELF_DIR}index.json`
/** where one picked character was kept before packs could be picked too */
const SHELF_V68 = './models/V68-on-this-device.glb'

/** A file the player has picked, looked into. */
export interface PickedFile {
  name: string
  bytes: ArrayBuffer
  info: FileInfo
}
type Kept = { name: string; bytes: number; info: FileInfo }

const shelfUrl = (name: string): string => (name === SHELF_V68 ? name : SHELF_DIR + encodeURIComponent(name))

async function shelfList(shelf: Cache): Promise<Kept[]> {
  const js = (await (await shelf.match(SHELF_LIST))?.json().catch(() => null)) as Kept[] | null | undefined
  return Array.isArray(js) ? js : []
}

/** The files kept on this device. */
async function keptFiles(): Promise<DropFile[]> {
  try {
    const shelf = await caches.open(SHELF)
    const out = (await shelfList(shelf)).map((k) => dropped(k, shelfUrl(k.name)))
    const old = await shelf.match(SHELF_V68)
    if (old) {
      const bytes = await old.arrayBuffer()
      const name = decodeURIComponent(old.headers.get('x-eb-name') ?? 'V68.glb')
      out.unshift(dropped({ name, bytes: bytes.byteLength, info: lookInside(name, bytes) }, SHELF_V68))
    }
    return out
  } catch {
    return [] // a browser without the store
  }
}

function dropped(k: Kept, url: string): DropFile {
  return {
    path: k.name, from: 'device', bytes: k.bytes, info: k.info,
    async read() {
      try {
        return (await (await (await caches.open(SHELF)).match(url))?.arrayBuffer()) ?? null
      } catch {
        return null
      }
    },
  }
}

/**
 * What stays of the files kept on this device when new ones are picked, and the names the new ones are kept under. They
 * take the place of what was kept of their own kind, so an export that lies in folders can be picked folder by folder
 * (the packs, then the fighters, then the manifest); a single pack only takes the place of the one with its name.
 */
export function shelve<K extends { name: string; info: FileInfo }>(had: readonly K[], files: readonly { name: string; info: FileInfo }[]): { stays: K[]; names: string[] } {
  const kinds = new Set(files.map((f) => f.info.kind))
  const one = files.length === 1 && files[0].info.kind === 'pack' ? baseName(files[0].name).toLowerCase() : null
  const stays = had.filter((k) => !kinds.has(k.info.kind) || (one !== null && baseName(k.name).toLowerCase() !== one))
  const taken = new Set(stays.map((k) => k.name))
  const names = files.map((f) => {
    // (`fire.glb` the pack and `fire.glb` the fighter: the second one gets its kind in front)
    let name = f.name
    for (let i = 1; taken.has(name); i++) name = `${f.info.kind}${i > 1 ? i : ''}/${f.name}`
    taken.add(name)
    return name
  })
  return { stays, names }
}

/** Keep these files on this device (`shelve`). False when this browser would not keep them. */
export async function keepFiles(files: readonly PickedFile[]): Promise<boolean> {
  try {
    const shelf = await caches.open(SHELF)
    const had = await shelfList(shelf)
    const { stays, names } = shelve(had, files)
    const write = (list: readonly Kept[]): Promise<void> => shelf.put(SHELF_LIST, new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json' } }))
    // the list never names a file that is not there: what goes leaves it first, what comes gets on it last
    if (stays.length < had.length) await write(stays)
    if (files.some((f) => f.info.kind === 'body')) await shelf.delete(SHELF_V68)
    for (const k of had) if (!stays.includes(k)) await shelf.delete(shelfUrl(k.name))
    try {
      for (const [i, f] of files.entries()) await shelf.put(shelfUrl(names[i]), new Response(f.bytes, { headers: { 'content-type': f.info.kind === 'notes' ? 'application/json' : 'model/gltf-binary' } }))
      await write([...files.map((f, i) => ({ name: names[i], bytes: f.bytes.byteLength, info: f.info })), ...stays])
      return true
    } catch {
      for (const n of names) await shelf.delete(shelfUrl(n)) // the store is full: no halves are left in it
    }
  } catch {
    // a browser without the store
  }
  return false
}

/** Take away everything kept on this device. */
export async function dropKept(): Promise<void> {
  try {
    await caches.delete(SHELF)
  } catch {
    // nothing was kept
  }
}

/** Let the player choose files (`accept` as in <input>). Empty when they close the chooser. Call it straight from a tap. */
export function chooseFiles(accept: string, many: boolean): Promise<File[]> {
  return new Promise((done) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = many
    // (iPhones grey out a file whose kind they do not know, so there every file may be picked; it is checked anyway)
    if (!matchMedia('(pointer: coarse)').matches) input.accept = accept
    input.style.display = 'none'
    let over = false
    const end = (files: File[]) => {
      if (over) return
      over = true
      input.remove()
      done(files)
    }
    input.addEventListener('change', () => end([...(input.files ?? [])]))
    input.addEventListener('cancel', () => end([]))
    // browsers that do not say "cancel": the page has the focus back and still no file has come
    const quiet = !('oncancel' in HTMLInputElement.prototype)
    if (quiet) addEventListener('focus', () => setTimeout(() => !input.files?.length && end([]), 1500), { once: true })
    document.body.append(input)
    input.click()
  })
}

/** Read the files a player has picked. One that cannot be read says so in its `info`. */
export async function openPicked(files: readonly (readonly [name: string, file: Blob])[]): Promise<PickedFile[]> {
  const out: PickedFile[] = []
  for (const [called, f] of files) {
    const name = tidyPath(called).split('/').pop() || 'V68.glb'
    try {
      const bytes = await f.arrayBuffer()
      out.push({ name, bytes, info: lookInside(name, bytes) })
    } catch {
      out.push({ name, bytes: new ArrayBuffer(0), info: { kind: 'bad', clips: [], triangles: 0, problem: 'The file could not be read. Copy it to this device first, then pick it again.' } })
    }
  }
  return out
}
