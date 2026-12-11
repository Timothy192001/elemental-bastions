// Fetch one asset into tools/incoming/ (git ignores it) and record where it came from in tools/assets/sources.json.
// Dev only (realism upgrade, Stage 1). No runtime dependency: Node's own fetch.
//
// Behind a proxy (a cloud session) run it as NODE_USE_ENV_PROXY=1 node tools/assets/fetch.mjs ... (Node 22.21+).
//
// usage:
//   node tools/assets/fetch.mjs polyhaven-texture <id> [res]    res 1k (default) | 2k: colour, GL normal, roughness
//   node tools/assets/fetch.mjs polyhaven-model <id> [res]      the glTF and its textures (1k default)
//   node tools/assets/fetch.mjs ambientcg <id> [res]            a material zip (1K-JPG default)
//   node tools/assets/fetch.mjs 3dassets <pack-slug> <piece>    one piece of a 3dassets.dev pack (by name or id)
//
// Every source here is CC0. The licence is read from the source's own API where it gives one; the script refuses a
// piece whose API record does not say CC0. Then: node tools/assets/process.mjs ... makes the small game files.
import path from 'node:path'
import fs from 'node:fs'
import { INCOMING, download, politeFetch, recordAsset, today } from './lib.mjs'

const [kind, id, arg] = process.argv.slice(2)
if (!kind || !id) {
  console.log('usage: node tools/assets/fetch.mjs <polyhaven-texture|polyhaven-model|ambientcg|3dassets> <id> [res|piece]')
  process.exit(1)
}

async function polyhaven(model) {
  const res = arg || '1k'
  const info = await (await politeFetch(`https://api.polyhaven.com/info/${id}`)).json()
  const files = await (await politeFetch(`https://api.polyhaven.com/files/${id}`)).json()
  const dir = path.join(INCOMING, 'polyhaven', id)
  const got = []
  if (model) {
    const g = files.gltf?.[res]?.gltf
    if (!g) throw new Error(`no ${res} glTF for ${id}`)
    got.push(await download(g.url, path.join(dir, path.basename(new URL(g.url).pathname))))
    for (const [rel, f] of Object.entries(g.include || {})) got.push(await download(f.url, path.join(dir, rel)))
  } else {
    const pick = { Diffuse: 'diff', nor_gl: 'nor', Rough: 'rough' }
    for (const [map, short] of Object.entries(pick)) {
      const f = files[map]?.[res]?.jpg || files[map]?.[res]?.png
      if (!f) { console.warn(`  (no ${map} at ${res})`); continue }
      got.push(await download(f.url, path.join(dir, `${id}_${short}${path.extname(new URL(f.url).pathname)}`)))
    }
  }
  recordAsset({
    id: `polyhaven:${id}`,
    name: info.name,
    author: Object.keys(info.authors || {}).join(', ') || 'Poly Haven',
    source: 'Poly Haven',
    url: `https://polyhaven.com/a/${id}`,
    license: 'CC0-1.0',
    licenseUrl: 'https://polyhaven.com/license',
    fetched: today(),
    aiAssisted: false,
  })
  return got
}

async function ambientcg() {
  const res = arg || '1K-JPG'
  const j = await (await politeFetch(`https://ambientcg.com/api/v2/full_json?id=${encodeURIComponent(id)}&include=downloadData`)).json()
  const a = j.foundAssets?.[0]
  if (!a) throw new Error(`ambientCG has no asset ${id}`)
  const dl = a.downloadFolders?.default?.downloadFiletypeCategories?.zip?.downloads?.find((d) => d.attribute === res)
  if (!dl) throw new Error(`no ${res} zip for ${id}`)
  const file = await download(dl.downloadLink ?? dl.fullDownloadPath, path.join(INCOMING, 'ambientcg', `${id}_${res}.zip`))
  recordAsset({
    id: `ambientcg:${id}`,
    name: a.displayName || id,
    author: 'ambientCG (Lennart Demes)',
    source: 'ambientCG',
    url: `https://ambientcg.com/view?id=${id}`,
    license: 'CC0-1.0',
    licenseUrl: 'https://docs.ambientcg.com/license/',
    fetched: today(),
    aiAssisted: false,
  })
  return [file]
}

async function threeDAssets() {
  // GET /api/v1/packs/<slug> -> { data: { title, licenseLabel, aiModels, assets: [{ slug, title, cdnUrl, license, contributor }] } }
  const pack = (await (await politeFetch(`https://3dassets.dev/api/v1/packs/${id}`)).json()).data
  const pieces = pack.assets || []
  const p = pieces.find((x) => x.id === arg || x.slug === arg || x.slug.startsWith(`${id}-${arg}`) || x.title === arg)
  if (!p) throw new Error(`no piece ${arg} in ${id}; pieces: ${pieces.map((x) => x.slug.replace(`${id}-`, '')).join(', ')}`)
  const label = String(p.license?.name || p.license?.slug || pack.licenseLabel || '')
  if (!/CC0/i.test(label)) throw new Error(`piece ${arg} is not marked CC0 (${label || 'no licence'}): refused`)
  const name = p.slug.replace(`${id}-`, '')
  const file = await download(p.cdnUrl, path.join(INCOMING, '3dassets', id, `${name}.glb`))
  recordAsset({
    id: `3dassets:${id}/${name}`,
    name: p.title,
    author: p.contributor?.displayName || p.contributor?.username || '3D Assets (3dassets.dev)',
    source: '3D Assets',
    url: p.url || `https://3dassets.dev/packs/${id}`,
    license: 'CC0-1.0',
    licenseUrl: p.license?.url || 'https://creativecommons.org/publicdomain/zero/1.0/',
    fetched: today(),
    aiAssisted: !!pack.aiGenerated,
    aiModels: pack.aiModels || [],
  })
  return [file]
}

const run = { 'polyhaven-texture': () => polyhaven(false), 'polyhaven-model': () => polyhaven(true), ambientcg, '3dassets': threeDAssets }[kind]
if (!run) {
  console.error(`unknown kind ${kind}`)
  process.exit(1)
}
run()
  .then((files) => {
    for (const f of files) console.log(`  ${path.relative(process.cwd(), f)}  ${(fs.statSync(f).size / 1024).toFixed(0)} KB`)
  })
  .catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
