// The war standards in the built game (npm run build first): pictures and PASS / FAIL. Draw calls are counted with and
// without them, a growth is seen on coming back to the yard, and everything must be gone with the city.
// env: FACTION (tide), LEVEL (8: tier 3; 4: tier 2; 1: tier 1), WINS (20), QUALITY (medium), TIME (goldenHour), PHONE=1 (844x390)
// or PORTRAIT=1 (390x844), VIEWS=gate,... , OUT=<folder> (pictures)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../../../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const faction = env.FACTION || 'tide'
const level = Number(env.LEVEL || 8)
const wins = Number(env.WINS ?? 20)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} level ${level}, ${wins} wins: ${what}`, more) }
const VIEWS = {
  gate: { from: [0, 3.4, 64], to: [0, 3.6, 44] },
  yard: { from: [0, 3, 24], to: [0, 2.6, 0] },
  inside: { from: [0, 3, 19], to: [0, 3.2, 38] },
  close: { from: [4.6, 2.3, 57], to: [9.4, 3.6, 49.5] },
  above: { from: [24, 34, 62], to: [0, 0, 14] },
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!(env.PHONE || env.PORTRAIT)
  const viewport = env.PORTRAIT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1000, height: 560 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|war standards/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([who, l, n]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, levels: { 'outer-walls': 9, 'elemental-turrets': 9, blacksmith: 9, 'training-ground': 9, 'citadel-vault': l }, wallet: { gold: 90000, essence: 90000 } }))
    // (wins over nobody: they count, and raise no rank)
    localStorage.setItem('eb_campaign_rank_v1', JSON.stringify({ version: 1, rank: 1, wins: { duel: n, attack: 0, defend: 0 }, beaten: {} }))
    // the city hands out no scene: ours is met as it is hung into it
    const { push } = Array.prototype
    Array.prototype.push = function (...a) {
      if (a.length === 1 && a[0]?.isObject3D && a[0].name === 'faction-war-banners') window.__standards = a[0]
      return push.apply(this, a)
    }
  }, [faction, level, wins])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'medium', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-hint, .ebct-veil, [class*="ebgd"]')) e.style.visibility = 'hidden' })
  const corners = () => page.evaluate(() => (window.__standards?.parent ? window.__standards.children[0].geometry.attributes.position.count : 0))
  const fires = await page.evaluate(() => !!window.__standards?.children[1].visible)
  say('they stand', (await corners()) > 0 && fires === (faction === 'flame'), await corners())
  const calls = []
  for (const n of (env.VIEWS || Object.keys(VIEWS).join()).split(',')) {
    await page.evaluate((v) => { window.__bastions.cityView(v.from, v.to); window.__bastions.cityRun(0.3, true) }, VIEWS[n])
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))))
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}-l${level}-w${wins}${env.TIME ? `-${env.TIME}` : ''}${env.PORTRAIT ? '-upright' : phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 86 })
    }
    calls.push(await page.evaluate(() => {
      const b = window.__bastions
      const count = (on) => { window.__standards.visible = on; b.cityRun(0.001, true); return b.cityInfo().calls }
      const more = count(false)
      return count(true) - more
    }))
  }
  say('at most three draw calls more', Math.max(...calls) <= 3 && Math.max(...calls) > 0, calls.join(' '))
  say('nothing on the page', !(await page.locator('[class*="war-banner"], [id*="war-banner"], [class*="war-standard"]').count()))
  const click = (what) => page.evaluate((v) => { document.querySelector(`.ebct-root [data-do="${v}"]`).click(); window.__bastions.cityRun(0.1) }, what)
  const before = await corners()
  await click('city')
  say('they stand in the Giant City', (await corners()) > 0)
  if (env.OUT) {
    await page.evaluate((v) => { window.__bastions.cityView(v.from, v.to); window.__bastions.cityRun(0.3, true) }, VIEWS.above)
    await page.screenshot({ path: path.join(env.OUT, `${faction}-giant-l${level}-w${wins}.jpg`), type: 'jpeg', quality: 86 })
  }
  // the campaign is won on meanwhile: seen a moment after coming back to the yard
  if (wins < 20) await page.evaluate(() => localStorage.setItem('eb_campaign_rank_v1', JSON.stringify({ version: 1, rank: 1, wins: { duel: 20, attack: 0, defend: 0 }, beaten: {} })))
  await click('outpost')
  await page.waitForTimeout(3500)
  const after = await corners()
  say(wins < 20 ? 'they have grown' : 'they stand as before', wins < 20 ? after > before : after === before, `${before} ${after}`)
  await page.evaluate(() => window.__bastions.closeCity())
  say('gone with the city', await page.evaluate(() => !window.__standards.parent))
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
