// A new build behind an open page, and the match field's picture taken, in the built game (`npm run build` first) with its
// real service worker, PASS / FAIL. What it holds the game to: README.md.
//
//   node src/features/loop-qa-polish/lab/live.cjs     PART=menu,match,chunk,picture   SIZE=390x844|844x390   ROOT=dist   OUT=<folder>
const { chromium } = require('playwright')
const fs = require('fs')
const http = require('http')
const path = require('path')
const { SIZE = '390x844', PART = 'menu,match,chunk,picture', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', process.env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }
let bad = 0
const t0 = Date.now()

async function play(part) {
  /** the build on the server, and the parts it no longer has */
  const site = { build: 1, gone: null }
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (f.endsWith('/')) f += 'index.html'
    if (!f.startsWith(root) || !fs.existsSync(f) || site.gone?.test(f)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    if (f.endsWith('sw.js')) return res.end(`${fs.readFileSync(f, 'utf8').replace(/(const VERSION = ')/, `$1lab${site.build}-`)}`)
    fs.createReadStream(f).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(90000)
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s ${part}: ${what}`, ok ? '' : more) }
  const shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `live-${part}-${n}-${SIZE}.png`) }) } }
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let opened = 0
  page.on('domcontentloaded', () => opened++)
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      const gl = getContext.call(this, kind, ...a)
      if (gl && this.id === 'view' && /webgl/.test(kind)) window.__lose = gl.getExtension('WEBGL_lose_context')
      return gl
    }
    // (a loop older than the game's: what it does comes before the game draws in the same frame)
    const first = () => { requestAnimationFrame(first); window.__first?.(); window.__first = null }
    requestAnimationFrame(first)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
  })
  const up = () => page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden && navigator.serviceWorker.controller, null, { polling: 200 })
  const nap = (ms) => page.waitForTimeout(ms)
  const ship = async () => { site.build++; await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())) }
  const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (f()) return true; return false }
  const match = async () => {
    await page.evaluate(() => void window.__bastions.startMode('earth', { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }))
    await page.waitForFunction(() => ['intro', 'play'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.skipIntro())
  }
  const state = () => page.evaluate(() => window.__bastions.state)
  const parts = {
    async menu() {
      say('a first visit, whose worker takes the page over, is not loaded twice', opened === 1, String(opened))
      await ship()
      say('a new build on the main menu: loaded anew', await until(() => opened === 2, 15000))
      await up()
      await ship()
      await nap(5000)
      say('and another one at once: not again', opened === 2, String(opened))
    },
    async match() {
      await match()
      await ship()
      await nap(5000)
      say('a new build in a duel: the duel goes on', opened === 1 && (await state()) === 'play', `${opened} ${await state()}`)
      await page.evaluate(() => window.__bastions.pauseAction('quit'))
      say('back at the main menu: loaded anew, once', await until(() => opened === 2, 15000))
      await nap(3000)
      say('and only once', opened === 2, String(opened))
    },
    async chunk() {
      // the server and the worker have only the next build's parts
      site.gone = /assets\/(?!index-).*\.js$/
      await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k) })
      await page.evaluate(() => window.__bastions.openCity('flame'))
      await nap(4000)
      say('a part is missing in the base: nothing is thrown away', opened === 1)
      await page.evaluate(() => window.__bastions.closeCity())
      say('at the main menu: loaded anew', await until(() => opened === 2, 15000))
      await nap(15000)
      say('still missing after that: not again', opened === 2, String(opened))
    },
    async picture() {
      await match()
      await page.evaluate(() => { const g = window.__bastions, s = g.snapshot().player; g.freezeSim(true); g.pinCamera([s.x + 1.6, 1.5, s.z + 2.4], [s.x, 1.1, s.z]) })
      await nap(2500)
      await shot('before')
      await page.evaluate(async () => { window.__lose.loseContext(); await new Promise((r) => setTimeout(r, 400)); window.__lose.restoreContext() })
      await nap(5000)
      say('taken and given back in a duel: held meanwhile', (await page.evaluate(() => window.__bastions.flow())).paused)
      await page.evaluate(() => window.__bastions.pause(false))
      await nap(1500)
      await shot('after')
      say('no reload', opened === 1)
      // the worst moment: every shader has yet to be drawn with, and the game draws before it is told
      await page.evaluate(() => {
        document.getElementById('view').addEventListener('webglcontextrestored', () => (window.__first = () => window.__lose.loseContext()), { once: true })
        window.__first = () => { window.__lose.loseContext(); setTimeout(() => window.__lose.restoreContext(), 300) }
      })
      await nap(1500)
      say('taken again as it is given back: no error', !errors.length, errors.splice(0).slice(0, 3).join(' | '))
      say('never given back: the pause menu says so', await page.waitForFunction(() => /taken the picture/.test(document.getElementById('ebf-pause-line').textContent) && !document.getElementById('ebf-pause').hidden, null, { polling: 200, timeout: 30000 }).then(() => true, () => false))
      await shot('gone')
      await page.locator('[data-pause="resume"]').tap()
      await nap(1000)
      say('Resume: held again, and told again', await page.evaluate(() => window.__bastions.flow().paused && /taken the picture/.test(document.getElementById('ebf-pause-line').textContent)))
      say('and the duel is not thrown away', opened === 1)
      await page.evaluate(() => window.__bastions.pauseAction('quit'))
      say('left: the game starts afresh', await until(() => opened === 2, 15000))
    },
  }
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await up()
    await parts[part]()
    say('no error', !errors.length, errors.slice(0, 3).join(' | '))
  } catch (e) {
    say('it can be played to the end', false, `${e.message.split('\n')[0]} ${errors.join(' | ')}`)
  }
  await browser.close()
  server.close()
}

;(async () => {
  const todo = PART.split(',')
  const worker = async () => { for (let p = todo.shift(); p; p = todo.shift()) await play(p) }
  await Promise.all([worker(), worker()])
  console.log(bad ? `${bad} FAILED` : 'it holds', `${((Date.now() - t0) / 1000).toFixed(0)} s`)
  process.exit(bad ? 1 : 0)
})()
