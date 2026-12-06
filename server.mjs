import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./dist/', import.meta.url))
const rootWithSep = root.endsWith(sep) ? root : root + sep
const port = Number(process.env.PORT || 47321)

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    let pathname = decodeURIComponent(url.pathname)
    if (pathname.endsWith('/')) pathname += 'index.html'
    const path = normalize(join(root, pathname))
    if (path !== root.replace(/[/\\]$/, '') && !path.startsWith(rootWithSep)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return
    }
    const data = await readFile(path)
    res.writeHead(200, {
      'content-type': types[extname(path)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    })
    res.end(data)
  } catch (err) {
    const missing = err && err.code === 'ENOENT'
    res.writeHead(missing ? 404 : 500, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(missing ? 'Not found' : 'Server error')
  }
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Elemental Bastions at http://127.0.0.1:${port}`)
})
