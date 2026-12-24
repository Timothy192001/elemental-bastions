// Combat depth Step 2: shared start-up for combat-lab.cjs and duel.cjs. Serves the built game (dist/, or ROOT)
// on PORT, opens it (PHONE=1: 844x390 touch phone), starts a match (map, mode, element) and skips the intro.
// Pumps nothing itself: the scripts step the game with advanceSim.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg' }

function serve(port, rootDir) {
  const root = path.join(__dirname, '../..', rootDir || process.env.ROOT || 'dist')
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error(`no build in ${root}: run npm run build first`)
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    const body = fs.readFileSync(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Content-Length': body.length })
    res.end(body)
  })
  return new Promise((r) => server.listen(port, '127.0.0.1', () => r(server)))
}

/** Start a match and return { browser, page, B (evaluate), errors, close }. */
async function startMatch({ map = 'bastions', mode = 'siege', element = 'earth', quality = 'medium', port = 47430, skill, duel } = {}) {
  const server = await serve(Number(process.env.PORT || port))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!process.env.PHONE
  // VIEW=WxH sets the viewport (with PHONE=1 too: a touch screen of that size, e.g. for pictures without the bars)
  const [vw, vh] = (process.env.VIEW || (phone ? '844x390' : '1280x720')).split('x').map(Number)
  const ctx = await browser.newContext(phone ? { viewport: { width: vw, height: vh }, isMobile: true, hasTouch: true } : { viewport: { width: vw, height: vh } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  await page.addInitScript(([q, m, mo, sk, du]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
      const setup = { map: m, mode: mo, teams: 'ffa' }
      if (sk) setup.difficulty = sk
      if (du) setup.duel = du
      localStorage.setItem('eb_match', JSON.stringify(setup))
    } catch {}
  }, [quality, map, mode, skill || null, duel || null])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await page.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), `${element}`, { timeout: 300000, polling: 200 })
  await page.click('.ebq-start', { timeout: 300000 })
  await page.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  // let the countdown pass in sim time
  await B(() => window.__bastions.advanceSim(0.1))
  await B(() => window.__bastions.skipIntro())
  return {
    browser,
    page,
    B,
    errors,
    async close() {
      await browser.close()
      server.close()
    },
  }
}

module.exports = { serve, startMatch }
