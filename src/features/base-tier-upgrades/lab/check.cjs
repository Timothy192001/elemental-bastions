// The yard at a tier in the built game (npm run build first): pictures and PASS / FAIL. Draw calls are counted with and
// without the upgrades, the Citadel is raised while the base is open, and everything must be gone with the city.
// env: FACTION (stone), LEVEL (8: tier 3; 4: tier 2; 1: tier 1), QUALITY (medium; low = a phone's), TIME (goldenHour),
// PHONE=1 (844x390) or PORTRAIT=1 (390x844), VIEWS=arrival,... , ROOT (dist), OUT=<folder> (pictures), CHECK=0 (pictures only)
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
const faction = env.FACTION || 'stone'
const level = Number(env.LEVEL || 8)
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} level ${level}: ${what}`, more) }
const VIEWS = {
  arrival: { at: [0, 21, Math.PI] },
  above: { from: [22, 26, 46], to: [0, 0, 0] },
  walk: { from: [3.2, 2.2, 25], to: [-0.6, 0, 14] },
  market: { from: [9.5, 2.6, 9.5], to: [3, 2, 0] },
  citadel: { from: [2.5, 2.1, -11], to: [-1.5, 1.6, -24] },
  corner: { from: [12, 1.9, 20], to: [17.5, 1.3, 26.5] },
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!(env.PHONE || env.PORTRAIT)
  const viewport = env.PORTRAIT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1100, height: 620 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|base tier/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  await page.addInitScript(([who, l]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
    if (l > 1) localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, levels: { 'outer-walls': 9, 'elemental-turrets': 9, blacksmith: 9, 'training-ground': 9, 'citadel-vault': l }, wallet: { gold: 90000, essence: 90000 } }))
    // the city hands out no scene: ours is met as it is hung into it
    const { push } = Array.prototype
    Array.prototype.push = function (...a) {
      if (a.length === 1 && a[0]?.isObject3D && a[0].name === 'base-tier-upgrades') window.__yard = a[0]
      return push.apply(this, a)
    }
  }, [faction, level])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate(([q, t]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [env.QUALITY || 'medium', env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-hint, .ebct-veil, [class*="ebgd"]')) e.style.visibility = 'hidden' })
  const tier = level >= 8 ? 3 : level >= 4 ? 2 : 1
  const shown = () => page.evaluate(() => window.__yard?.parent ? window.__yard.children.filter((m) => m.visible).length : -1)
  say(`tier ${tier} is laid out`, (await shown()) === (tier === 1 ? 0 : 3), await shown())
  const calls = []
  for (const n of (env.VIEWS || Object.keys(VIEWS).join()).split(',')) {
    await page.evaluate((v) => {
      const b = window.__bastions
      b.cityView(v.from ?? null, v.to)
      if (v.at) b.cityWarp(...v.at)
      b.cityRun(0.3, true)
    }, VIEWS[n])
    if (env.OUT) {
      fs.mkdirSync(env.OUT, { recursive: true })
      await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))))
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}-l${level}${env.TIME ? `-${env.TIME}` : ''}${env.PORTRAIT ? '-upright' : phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 86 })
    }
    calls.push(await page.evaluate(() => {
      const b = window.__bastions
      const count = (on) => { window.__yard.visible = on; b.cityRun(0.001, true); return b.cityInfo().calls }
      return count(true) - count(false) + 0 * (window.__yard.visible = true)
    }))
  }
  say('at most six draw calls more', Math.max(...calls) <= 6 && (tier > 1 || calls.every((c) => !c)), calls.join(' '))
  if (env.CHECK !== '0') {
    say('it adds no button', !(await page.locator('[class*="base-tier"], [id*="base-tier"]').count()))
    for (const [view, most] of [['city', 0], ['outpost', 3]]) {
      await page.evaluate((v) => { document.querySelector(`.ebct-root [data-do="${v}"]`).click(); window.__bastions.cityRun(0.1) }, view)
      say(`${view}: ${tier === 1 ? 0 : most} meshes shown`, (await shown()) === (tier === 1 ? 0 : most), await shown())
    }
    // the avenue is walked from the plaza's front to the Citadel's street
    const at = await page.evaluate(() => { window.__bastions.cityView(null); window.__bastions.cityWarp(0, 27, Math.PI); return null })
    if (!phone) {
      await page.keyboard.down('KeyW')
      await page.evaluate(() => window.__bastions.cityRun(4))
      await page.keyboard.up('KeyW')
      const p = await page.evaluate(() => window.__bastions.cityInfo().at)
      say('the walkway is open', at === null && p.z < 14 && Math.abs(p.x) < 1.5, JSON.stringify(p))
    }
    // the Citadel is raised in the base's own screen while the city is open: the yard has grown on coming back
    if (level === 3 || level === 7) {
      const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel)
      await press('.ebct-root [data-do="base"]')
      await page.waitForSelector('.ebst-root', { state: 'visible', timeout: 15000 })
      const done = await page.evaluate(() => {
        ;[...document.querySelectorAll('.ebst-tabs button')].find((e) => e.textContent === 'Upgrades').click()
        const b = [...document.querySelectorAll('.ebst-root [data-act*="citadel-vault"]')].find((e) => e.textContent === 'Upgrade')
        b?.click()
        return b ? window.__bastions.baseInfo().profile.levels['citadel-vault'] : 'no button'
      })
      say('the Citadel is raised', done === level + 1, done)
      await press('.ebst-leave')
      await page.waitForTimeout(3000)
      const names = await page.evaluate(() => { window.__bastions.cityRun(0.1); return window.__yard.children.map((m) => m.geometry.attributes.position?.count ?? 0) })
      say('the yard has grown', (await shown()) === 3 && names.every(Boolean), names.join(' '))
    }
    await page.evaluate(() => window.__bastions.closeCity())
    say('gone with the city', await page.evaluate(() => !window.__yard.parent))
  }
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
