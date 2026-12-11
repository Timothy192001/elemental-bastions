// Turn a fetched asset (tools/incoming/) into the small files the game loads, and record them in sources.json.
// Dev only (realism upgrade, Stage 1). Uses ImageMagick (`convert`) for textures and glTF-Transform through npx
// (MIT, https://github.com/donmccurdy/glTF-Transform; never shipped) for models.
//
// usage:
//   node tools/assets/process.mjs texture <polyhaven-id> [name]
//       -> public/textures/real/<name>/<name>_col_<1024|512|256>.webp, _nor_<1024|512>.webp, _rough_1024.webp
//          (High: colour + normal + roughness at 1024; Medium: colour + normal at 512; Low: colour at 256)
//   node tools/assets/process.mjs model <incoming .gltf/.glb> <name> <triangles> [texture px, default 512]
//       -> public/models/japan/<name>.glb: pruned, welded, simplified to about <triangles>, quantized,
//          meshopt-compressed, textures webp at most <texture px>
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { INCOMING, ROOT, glbTriangles, recordAsset, served } from './lib.mjs'

// Texture sizes per map and tier (see the header).
export const TEX_SIZES = { col: [1024, 512, 256], nor: [1024, 512], rough: [1024] }
const WEBP_Q = { col: 80, nor: 88, rough: 70 }
// the file name fetch.mjs gives each map
const FETCHED = { col: 'diff', nor: 'nor', rough: 'rough' }

const [kind, a, b, c, d] = process.argv.slice(2)

function texture(id, name = id) {
  const dir = path.join(INCOMING, 'polyhaven', id)
  if (!fs.existsSync(dir)) throw new Error(`fetch it first: node tools/assets/fetch.mjs polyhaven-texture ${id}`)
  const out = path.join(ROOT, 'public/textures/real', name)
  fs.mkdirSync(out, { recursive: true })
  const made = []
  for (const [map, sizes] of Object.entries(TEX_SIZES)) {
    const src = fs.readdirSync(dir).find((f) => f.startsWith(`${id}_${FETCHED[map]}.`))
    if (!src) continue
    for (const px of sizes) {
      const file = path.join(out, `${name}_${map}_${px}.webp`)
      // -define webp:lossless=false; normals keep more quality (they band badly); strip metadata
      execFileSync('convert', [path.join(dir, src), '-resize', `${px}x${px}`, '-strip', '-quality', String(WEBP_Q[map]), file])
      made.push(file)
    }
  }
  recordAsset({ id: `polyhaven:${id}`, files: made.map(served) })
  return made
}

function model(input, name, tris, texPx = 512) {
  if (!input || !name || !tris) throw new Error('usage: process.mjs model <input> <name> <triangles> [texture px]')
  const src = path.isAbsolute(input) ? input : path.resolve(input)
  const tmp = path.join(INCOMING, '_tmp', `${name}.glb`)
  fs.mkdirSync(path.dirname(tmp), { recursive: true })
  const gt = (...args) => execFileSync('npx', ['-y', '@gltf-transform/cli@4', ...args], { stdio: 'inherit' })
  gt('copy', src, tmp)
  const before = glbTriangles(tmp)
  const ratio = Math.min(1, Number(tris) / Math.max(1, before))
  const out = path.join(ROOT, 'public/models/japan', `${name}.glb`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  gt('optimize', tmp, out,
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', String(texPx),
    '--simplify', ratio < 0.98 ? 'true' : 'false',
    '--simplify-ratio', ratio.toFixed(3),
    '--simplify-error', '0.01',
    '--instance', 'false',
    '--flatten', 'true',
    '--join', 'true',
    '--palette', 'false')
  const after = glbTriangles(out)
  console.log(`  ${name}: ${before} -> ${after} triangles, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`)
  // a model fetched by fetch.mjs sits in tools/incoming/<source>/<id>/: record the game file under that asset
  const rel = path.relative(INCOMING, src).split(path.sep)
  if (rel[0] === 'polyhaven') recordAsset({ id: `polyhaven:${rel[1]}`, files: [served(out)] })
  else if (rel[0] === '3dassets') recordAsset({ id: `3dassets:${rel[1]}/${path.basename(src, path.extname(src))}`, files: [served(out)] })
  else console.log('  (not from tools/incoming/<source>/: add its record to sources.json by hand)')
  return [out]
}

const run = { texture: () => texture(a, b), model: () => model(a, b, c, d ? Number(d) : undefined) }[kind]
if (!run) {
  console.log('usage: node tools/assets/process.mjs texture <id> [name] | model <input> <name> <triangles> [texture px]')
  process.exit(1)
}
for (const f of run()) console.log(`  ${path.relative(ROOT, f)}  ${(fs.statSync(f).size / 1024).toFixed(0)} KB`)
console.log('Then: node tools/assets/build-credits.mjs (and set usedFor / stage in sources.json).')
