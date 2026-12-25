// The army camp in the built game (npm run build first): pictures and PASS / FAIL. Draw calls and compiled programs are
// counted with and without it, victories and soldiers come in while the base's own screens are open, and all of it must be
// gone with the city.
// env: FACTION (stone), GROWTH (start | mid | full), QUALITY (medium; phones are always low), PHONE=1 (844x390) or PORTRAIT=1
// (390x844), VIEWS=arrival,... , ROOT (dist), OUT=<folder> (pictures), CHECK=0 (pictures only)
const { chromium } = require('playwright')
const { execFileSync } = require('child_process')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const repo = path.resolve(__dirname, '../../../..')
const root = path.resolve(repo, env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
const faction = env.FACTION || 'stone'
const name = env.GROWTH || 'full'
const [level, wins, soldiers] = { start: [1, 0, 0], mid: [5, 6, 20], full: [10, 20, 40] }[name]
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction} ${name}: ${what}`, more) }
/** A save slot as the game writes it, with so many victories. */
const slots = (n) => execFileSync('node', ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e',
  `const m = await import('${repo}/src/bases/city-expansion/base-save-slots/baseSlotStore.ts'); const s = m.newBaseSlots('${faction}'); m.activeBase(s).extras['garrison-squad-banner'] = { wins: ${n}, seen: ${n} }; process.stdout.write(JSON.stringify(s))`]).toString()
const VIEWS = {
  arrival: { at: [0, 21, Math.PI] },
  above: { from: [8, 34, -2], to: [16, 0, -20] },
  camp: { from: [23.6, 2.7, -31], to: [31, 0.7, -35.6] },
  tents: { from: [36.2, 3.2, -25.5], to: [28, 0.6, -35] },
  gate: { from: [22, 3, 28], to: [34, 0.8, 37.5] },
  gate2: { from: [-22, 3, 28], to: [-34, 0.8, 37.5] },
  file: { from: [-17, 2.6, 1.5], to: [-27, 0.9, -5] },
  citadel: { from: [2.5, 2.1, -13], to: [6, 2, -28] },
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const phone = !!(env.PHONE || env.PORTRAIT)
  const viewport = env.PORTRAIT ? { width: 390, height: 844 } : phone ? { width: 844, height: 390 } : { width: 1100, height: 620 }
  const page = await (await browser.newContext({ viewport, serviceWorkers: 'block', ...(phone && { isMobile: true, hasTouch: true }) })).newPage()
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|army camp/.test(m.text())) errors.push(m.text().slice(0, 900)) })
  const troops = (n) => Object.fromEntries(['vanguard', 'ranged', 'shieldbearer', 'breacher'].map((r) => [r, { 1: Math.floor(n / 4), 2: 0, 3: 0 }]))
  await page.addInitScript(([who, l, n, saved]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: who, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('elemental-bases-city-slots-v1', saved)
    localStorage.setItem('elemental-bases-progress-v1', JSON.stringify({ version: 1, levels: { 'outer-walls': 9, 'elemental-turrets': 9, blacksmith: 9, 'training-ground': 9, 'citadel-vault': l }, wallet: { gold: 90000, essence: 90000 }, rosters: { [who]: { capacity: 60, troops: n } } }))
    // the city hands out no scene: ours is met as it is hung into it
    const { push } = Array.prototype
    Array.prototype.push = function (...a) {
      if (a.length === 1 && a[0]?.isObject3D && a[0].name === 'base-growth-and-army-camp') window.__camp = a[0]
      return push.apply(this, a)
    }
    window.__programs = 0
    const { linkProgram } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.linkProgram = function (p) { window.__programs++; return linkProgram.call(this, p) }
  }, [faction, level, troops(soldiers), slots(wins)])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate((q) => window.__bastions.openCity(undefined, { quality: q, time: 'goldenHour' }), phone ? 'low' : env.QUALITY || 'medium')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-hint, .ebct-veil, [class*="ebgd"]')) e.style.visibility = 'hidden' })
  const camp = () => page.evaluate(() => {
    const c = window.__camp
    if (!c?.parent) return null
    const [stood, fresh] = c.children
    return { shown: c.visible, solid: stood.geometry.drawRange.count / 3, fresh: fresh.visible ? fresh.geometry.drawRange.count / 3 : 0, y: fresh.position.y }
  })
  const before = await camp()
  say('the camp is laid out, and nothing of it is still coming up', before?.shown && before.solid > 500 && !before.fresh, JSON.stringify(before))
  const calls = []
  let programs = 0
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
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}-${name}${env.PORTRAIT ? '-upright' : phone ? '-phone' : ''}.jpg`), type: 'jpeg', quality: 86 })
    }
    const cost = await page.evaluate(() => {
      const b = window.__bastions
      const count = (on) => { window.__camp.visible = on; b.cityRun(0.001, true); return b.cityInfo().calls }
      const without = count(false)
      const was = window.__programs
      const more = count(true) - without
      return [more, window.__programs - was]
    })
    calls.push(cost[0])
    programs += cost[1]
  }
  const most = phone || env.QUALITY === 'low' ? 3 : 6
  say(`at most ${most} draw calls more`, Math.max(...calls) <= most, calls.join(' '))
  say('no shader more', programs === 0, programs)
  if (env.CHECK !== '0') {
    say('it adds no button', !(await page.locator('[class*="army-camp"], [id*="army-camp"]').count()))
    if (await page.locator('.ebct-root [data-do="city"]').count()) for (const [view, on] of [['city', false], ['outpost', true]]) {
      await page.evaluate((v) => { document.querySelector(`.ebct-root [data-do="${v}"]`).click(); window.__bastions.cityRun(0.1) }, view)
      say(`${view}: ${on ? 'shown' : 'hidden'}`, (await camp()).shown === on)
    }
    // back from the base's screens with more victories: what is new comes up, in buffers that were there already
    if (name !== 'full') {
      await page.evaluate((s) => localStorage.setItem('elemental-bases-city-slots-v1', s), slots(20))
      await page.evaluate(() => { window.__kept = window.__camp.children[0].geometry; window.__bastions.cityView(null); document.querySelector('.ebct-root [data-do="base"]').click() })
      await page.waitForSelector('.ebst-root', { state: 'visible', timeout: 15000 })
      await page.waitForTimeout(300)
      await page.evaluate(() => document.querySelector('.ebst-leave').click())
      await page.waitForFunction(() => window.__camp.children[1].visible, null, { polling: 100, timeout: 15000 }).catch(() => {})
      const links = await page.evaluate(() => window.__programs)
      const up = await camp()
      say('the new banners come up out of the ground', up.fresh > 0 && up.y < 0, JSON.stringify(up))
      await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(3.2) })
      const after = await camp()
      say('and then stand there', !after.fresh && after.solid > before.solid, JSON.stringify(after))
      say('nothing was made for it', await page.evaluate((n) => window.__camp.children[0].geometry === window.__kept && window.__programs === n, links))
    }
    await page.evaluate(() => window.__bastions.closeCity())
    say('gone with the city', await page.evaluate(() => !window.__camp.parent))
  }
  say('no errors', !errors.length, errors.join('\n').slice(0, 2500))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})()
