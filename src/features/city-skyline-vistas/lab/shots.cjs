// Pictures of the horizon in the built game (npm run build first), with the frame's draw calls with and without it;
// fails on any page error.
// env: FACTION (flame), OUT=<folder>, ROOT (dist), QUALITY (medium), TIME (goldenHour), W, H, WHAT (city,defend,arena),
//      VIEWS (all), MODES (siege,duel,trial2)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { FACTION: faction = 'flame', OUT: out = 'vistas', ROOT, QUALITY: quality = 'medium', TIME: time = 'goldenHour', W = 960, H = 540, WHAT = 'city,defend,arena', VIEWS = '', MODES = 'siege,duel,trial2' } = process.env
const root = path.resolve(ROOT || path.join(__dirname, '../../../../dist'))
const element = { flame: 'fire', tide: 'water', stone: 'earth', gale: 'air' }[faction]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, serviceWorkers: 'block' })
  page.setDefaultTimeout(200000)
  const errors = new Set()
  page.on('pageerror', (e) => errors.add(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.add(m.text().slice(0, 900)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // every draw call of the page
    window.calls = 0
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const was = WebGL2RenderingContext.prototype[n]
      WebGL2RenderingContext.prototype[n] = function (...a) { window.calls++; return was.apply(this, a) }
    }
  }, faction)
  const load = async () => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  }
  fs.mkdirSync(out, { recursive: true })
  const shot = (name) => page.screenshot({ path: path.join(out, `${faction}-${name}.jpg`), type: 'jpeg', quality: 88 })
  if (/city|defend/.test(WHAT)) {
    await load()
    await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [quality, time])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.cityHold(true))
    await page.addStyleTag({ content: '.ebct-root > *:not(canvas), body > div:not(.ebct-root) { opacity: 0 !important }' })
    const take = async (views) => {
      for (const [name, [from, to]] of Object.entries(views)) {
        if (VIEWS && !VIEWS.split(',').includes(name)) continue
        const calls = await page.evaluate(([f, t]) => {
          window.__bastions.cityView(f, t)
          window.__bastions.cityRun(0.1, true)
          window.calls = 0
          window.__bastions.cityRun(0.02, true)
          return window.calls
        }, [from, to])
        console.log(faction, name, 'calls', calls)
        await shot(name)
      }
    }
    if (/city/.test(WHAT)) await take({
      yard: [[0, 3.2, 26], [0, 6.5, -20]],
      wall: [[14, 9.5, 36], [60, 16, 90]],
      high: [[0, 24, 30], [-60, 34, -60]],
      gate: [[0, 3, 70], [-40, 12, 130]],
      walk: [[4, 2.6, 20], [40, 9, -8]],
    })
    if (/defend/.test(WHAT)) {
      await page.evaluate(() => { window.__bastions.cityView(null); document.querySelector('.ebct-views [data-do="defend"]').click() })
      await page.waitForFunction(() => { const r = document.querySelector('.ebct-root'); return r.classList.contains('ebct-defend') && !r.classList.contains('ebct-manning') }, null, { polling: 200 })
      await take({ defend: [[8, 9.5, 36], [2, 8, 80]] })
    }
  }
  if (/arena/.test(WHAT)) for (const mode of MODES.split(',')) {
    await load()
    const map = { stand: 'ruined-plain', duel: 'ruined-plain', assault: 'hollow-citadel', trial: 'drowned-field', trial2: 'tide-meadow' }[mode]
    await page.evaluate(([m, el]) => { window.__bastions.menuMode(m); document.querySelector(`[data-key="side:${el}"]`).click() }, [mode, element])
    if (!(await page.isVisible('.ebq-start'))) throw new Error(`no setup for ${mode}`)
    await page.waitForTimeout(500)
    await page.evaluate(() => document.querySelector('.ebq-start').click())
    await page.waitForFunction(() => window.__bastions.state !== 'menu' && !window.__bastions.loadInfo().up, null, { polling: 300 })
    await page.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.advanceSim(0.5) })
    await page.addStyleTag({ content: 'body > *:not(canvas):not(#app):not(#game), #hud, #touch { opacity: 0 !important }' })
    // from the middle of the big maps, for a siege begins inside a city
    const p = map ? await page.evaluate(() => window.__bastions.snapshot().player) : { x: 34, z: -30 }
    for (const [i, [dx, dz]] of [[0, 1], [1, 0.3], [-0.6, -1]].entries()) {
      await page.evaluate(([x, z, a, b]) => window.__bastions.pinCamera([x, 9, z], [x + a * 40, 15, z + b * 40]), [p.x, p.z, dx, dz])
      await page.waitForTimeout(2500)
      await shot(`${mode}-${i}`)
    }
    console.log(faction, mode, map ?? 'bastions', JSON.stringify(await page.evaluate(() => window.__bastions.mapInfo())))
  }
  console.log(errors.size ? `FAIL ${[...errors].join('\n')}` : `PASS ${faction}`)
  await browser.close()
  server.close()
  process.exit(errors.size ? 1 : 0)
})()
