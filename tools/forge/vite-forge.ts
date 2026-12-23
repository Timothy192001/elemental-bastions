/**
 * Lists what was dropped into `public/models/forge/` (docs/forge-drop-in.md) in `models/forge/index.json`: each file's
 * size, a hash that changes with it, and what is in it (its clips, its triangles, what a manifest says). The game reads
 * that list first, so it asks for no file that is not there, knows what it has before anything is downloaded, and a
 * phone fetches again only what has changed. Part of the build and, always up to date, of the dev server.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { lookInside, type ForgeList, type ListedFile } from '../../src/game/motion-files.ts'

const LIST = 'models/forge/index.json'

const seen = new Map<string, { stamp: string; listed: ListedFile }>()

/** One file as the list has it; read again only when it has changed. */
function listed(file: string, path: string): ListedFile {
  const at = statSync(file)
  const stamp = `${path} ${at.size} ${at.mtimeMs}`
  const had = seen.get(file)
  if (had?.stamp === stamp) return had.listed
  const bytes = readFileSync(file)
  const { problem, clips, triangles, kind, json } = lookInside(path, bytes)
  const out: ListedFile = {
    path, bytes: bytes.length, hash: createHash('sha256').update(bytes).digest('hex').slice(0, 12), kind,
    ...(clips.length ? { clips } : {}), ...(triangles ? { triangles } : {}), ...(problem ? { problem } : {}), ...(json === undefined ? {} : { json }),
  }
  seen.set(file, { stamp, listed: out })
  return out
}

/** Every .glb and .json below a folder, by their paths in it (nothing hidden, and not the list itself). */
export function forgeFiles(dir: string, sub = ''): string[] {
  if (!existsSync(join(dir, sub))) return []
  return readdirSync(join(dir, sub), { withFileTypes: true })
    .flatMap((e) => {
      const path = sub ? `${sub}/${e.name}` : e.name
      if (e.name.startsWith('.')) return []
      if (e.isDirectory() || (e.isSymbolicLink() && statSync(join(dir, path)).isDirectory())) return forgeFiles(dir, path)
      return /\.(glb|json)$/i.test(e.name) && path !== 'index.json' ? [path] : []
    })
    .sort()
}

/** The list for a site's `public` folder. */
export function forgeList(pub: string): ForgeList {
  const dir = join(pub, 'models/forge')
  const v68 = join(pub, 'models/V68.glb')
  return { files: forgeFiles(dir).map((p) => listed(join(dir, p), p)), v68: existsSync(v68) ? listed(v68, 'V68.glb') : null }
}

export function forgePlugin(): Plugin {
  let pub = ''
  return {
    name: 'eb-forge',
    configResolved(config) {
      pub = config.publicDir
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!(req.url ?? '').split('?')[0].endsWith(`/${LIST}`)) return next()
        res.setHeader('content-type', 'application/json')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify(forgeList(pub)))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: LIST, source: JSON.stringify(forgeList(pub)) })
    },
  }
}
