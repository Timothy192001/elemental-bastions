// Shared helpers for the asset pipeline (realism upgrade, Stage 1). Dev only: nothing here ships in the game.
// sources.json is the one record of where every file under public/models and public/textures came from;
// src/game/credits.test.ts checks it covers every file, build-credits.mjs turns it into public/credits.json.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const INCOMING = path.join(ROOT, 'tools/incoming')
export const SOURCES = path.join(ROOT, 'tools/assets/sources.json')

export function today() {
  return new Date().toISOString().slice(0, 10)
}

export function readSources() {
  return JSON.parse(fs.readFileSync(SOURCES, 'utf8'))
}

export function writeSources(s) {
  s.assets.sort((a, b) => a.id.localeCompare(b.id))
  fs.writeFileSync(SOURCES, JSON.stringify(s, null, 2) + '\n')
}

/** Adds or updates one asset record (merged by id; files are unioned). */
export function recordAsset(rec) {
  const s = readSources()
  const old = s.assets.find((a) => a.id === rec.id)
  if (old) {
    const files = [...new Set([...(old.files || []), ...(rec.files || [])])].sort()
    Object.assign(old, rec, { files })
  } else {
    s.assets.push({ files: [], ...rec })
  }
  writeSources(s)
}

/** Fetch with a polite pause between calls (the sources ask scripts to stay under their rate limits). */
let last = 0
export async function politeFetch(url) {
  const wait = Math.max(0, last + 400 - Date.now())
  if (wait) await new Promise((r) => setTimeout(r, wait))
  last = Date.now()
  const res = await fetch(url, { headers: { 'User-Agent': 'asset-pipeline (game dev tool)' } })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  return res
}

export async function download(url, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (fs.existsSync(file)) return file
  const res = await politeFetch(url)
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  return file
}

/** Triangle count of a .glb (indexed or not, triangle lists only). */
export function glbTriangles(file) {
  const buf = fs.readFileSync(file)
  const len = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'))
  let tris = 0
  for (const mesh of json.meshes || []) {
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4) continue
      const acc = p.indices !== undefined ? json.accessors[p.indices] : json.accessors[p.attributes.POSITION]
      tris += acc.count / 3
    }
  }
  return Math.round(tris)
}

/** Served path (relative to public/) of a file in public/. */
export function served(file) {
  return path.relative(path.join(ROOT, 'public'), file).split(path.sep).join('/')
}
