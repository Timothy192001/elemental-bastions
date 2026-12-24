// Shared by the phone checks (phone-layout.cjs, phone-perf.cjs, phone-soak.cjs): the built game on a small server, and
// the screens they look at, held sideways, with the notch and home bar each one keeps.
const http = require('http')
const fs = require('fs')
const path = require('path')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }

function serve(port, folder = 'dist') {
  const root = path.resolve(__dirname, '../..', folder)
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)))
}

/** left / right are both the notch's: iOS insets both sides alike when held sideways. */
const inset = (side, bottom = 21) => ({ top: 0, left: side, right: side, bottom })
const SCREENS = [
  { name: 'iphone-se', w: 667, h: 375, inset: inset(0, 0) },
  { name: 'iphone-se-bars', w: 568, h: 320, inset: inset(0, 0) },
  { name: 'iphone-13-mini', w: 812, h: 375, inset: inset(50) },
  { name: 'iphone-14', w: 844, h: 390, inset: inset(47) },
  { name: 'iphone-14-safari', w: 750, h: 340, inset: inset(0) },
  { name: 'iphone-15-pro', w: 852, h: 393, inset: inset(59) },
  { name: 'iphone-16-pro-max', w: 956, h: 440, inset: inset(62) },
  { name: 'pixel', w: 915, h: 412, inset: inset(0, 0) },
  { name: 'small-android', w: 640, h: 360, inset: inset(24, 0) },
  { name: 'ipad', w: 1180, h: 820, inset: inset(0, 20) },
]
module.exports = { serve, SCREENS }
