// The wall-archers in the built game (`npm run build` first): PASS / FAIL.
// env: ROOT (dist), SIZE (844x390; 390x844; 1280x800), EL (flame), QUALITY (medium), OUT=<folder for pictures>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(process.cwd(), env.ROOT || 'dist')
const [width, height] = (env.SIZE || '844x390').split('x').map(Number)
const phone = Math.min(width, height) < 500
const el = env.EL || 'flame'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${el} ${width}x${height}: ${what}`, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true } : {}), deviceScaleFactor: 1 })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (/defend-wall-archers/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [el, env.QUALITY || 'medium'])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 300 })
  const frames = (n) => page.evaluate((k) => new Promise((done) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : done()); f() }), n)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${el}-${n}-${width}x${height}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(() => void window.__bastions.openCity())
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready, null, { polling: 300 })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await page.waitForFunction(() => window.__bastions.cityRaid()?.group.getObjectByName('defend-wall-archers') && !document.querySelector('.ebct-manning'), null, { polling: 200 })
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => /^To the walls/.test(b.textContent.trim())), null, { timeout: 6000, polling: 100 }).catch(() => {})
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^To the walls/.test(b.textContent.trim()))?.click())
  await frames(3)
  const bodies = await page.evaluate(() => {
    const g = window.__bastions.cityRaid().group.getObjectByName('defend-wall-archers')
    const m = g.getObjectByName('realistic-ai-characters')
    return { drawn: m.children.reduce((n, o) => n + (o.visible ? o.count : 0), 0), calls: m.children.filter((o) => o.visible && o.count).length, plain: g.children.filter((o) => o.isInstancedMesh && o.visible).length }
  })
  say('they have the hero\'s body, in three draw calls at most', !bodies.plain && bodies.calls <= 3, JSON.stringify(bodies))
  await page.evaluate(() => { window.__bastions.cityView([1, 8.6, 38.6], [6.6, 6.9, 42.4]) })
  await frames(3)
  await shot('posts')
  await page.evaluate(() => window.__bastions.cityView(null))

  // by themselves: raiders come up the road and the raid's own shots carry the volley
  await page.evaluate(() => {
    const r = window.__bastions.cityRaid(), { shots } = r.walls, { fire } = shots
    window.volley = 0
    shots.fire = function (spec, ...a) { if (spec.source === 'troop' && spec.damage === 12) window.volley++; return fire.call(this, spec, ...a) }
    r.raid.sound()
    window.__bastions.cityView([14, 13, 30], [-2, 3, 66])
  })
  const flown = await page.evaluate(async () => {
    const b = window.__bastions
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    for (let i = 0; i < 500 && window.volley < 6; i++) { b.cityRun(0.08, false); await frame() }
    return window.volley
  })
  say('they shoot by themselves', flown >= 6, `${flown} arrows`)
  await shot('volley')
  await page.evaluate(() => window.__bastions.cityView(null))
  await frames(2)

  // the toggle: only in the open drawer, as large as a thumb, over nothing, and it does not go away
  const box = () => page.evaluate(() => {
    const b = document.querySelector('.ebwa-focus')
    if (!b?.checkVisibility({ visibilityProperty: true })) return null
    const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    const d = b.closest('.ebod-drawer').getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, fits: d.top >= 0 && d.left >= 0 && d.bottom <= innerHeight && d.right <= innerWidth, top: hit === b, wrap: b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight + 1, on: b.getAttribute('aria-pressed'), rows: b.parentElement.children.length, bottom: d.bottom }
  })
  say('nothing on the screen while the drawer is shut', (await box()) === null)
  const open = async () => { if (!(await box())) await page.keyboard.press('q'); await page.waitForFunction(() => document.querySelector('.ebwa-focus')?.checkVisibility(), null, { polling: 50, timeout: 10000 }).catch(() => {}); await frames(2) }
  const press = (b) => (phone ? page.touchscreen.tap(b.x, b.y) : page.mouse.click(b.x, b.y))
  await open()
  let b = await box()
  await shot('drawer')
  say('in the drawer: 44 px, on the page, on top', !!b && b.h >= 44 && b.w >= 44 && b.fits && b.top && b.wrap && b.on === 'false', JSON.stringify(b))
  if (b) {
    await press(b)
    await frames(3)
    say('a tap turns it on and the drawer shuts', (await box()) === null && (await page.evaluate(() => document.querySelector('.ebwa-focus').getAttribute('aria-pressed'))) === 'true')
    await open()
    b = await box()
    await shot('drawer-on')
    // the drawer lays its rows anew: ours is there again before the next picture
    const kept = await page.evaluate(async () => {
      const rows = document.querySelector('.ebod-raid .ebod-more')
      rows.replaceChildren(...[...rows.children].filter((c) => !c.classList.contains('ebwa-focus')))
      await Promise.resolve()
      return !!rows.querySelector('.ebwa-focus')
    })
    say('it stays when the drawer changes', kept)
    await press(b)
    await frames(3)
    say('and off again', (await page.evaluate(() => document.querySelector('.ebwa-focus').getAttribute('aria-pressed'))) === 'false')
  }
  await page.evaluate(() => window.__bastions.cityDefend(false))
  await frames(4)
  say('gone with the raid', await page.evaluate(() => !document.querySelector('.ebwa-focus')))
  say('no errors', !errors.length, errors.join('\n'))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message); process.exit(1) })
